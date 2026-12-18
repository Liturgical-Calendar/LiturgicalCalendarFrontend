<?php

namespace LiturgicalCalendar\Frontend;

use GuzzleHttp\Client;
use GuzzleHttp\Exception\BadResponseException;
use GuzzleHttp\Exception\GuzzleException;
use GuzzleHttp\Exception\RequestException;

/**
 * HTTP client wrapper for API requests
 *
 * Provides a reusable, consistent interface for making HTTP requests
 * to the Liturgical Calendar API with proper error handling.
 */
class ApiClient
{
    private Client $client;
    private ?string $locale;
    private ?string $apiKey;

    /**
     * Create a new API client instance
     *
     * @param string|null $locale Locale for Accept-Language header
     * @param int $timeout Request timeout in seconds
     * @param int $connectTimeout Connection timeout in seconds
     * @param string|null $apiKey System key sent as X-Api-Key, and only to the API's own base URLs
     * @param callable|null $handler Guzzle handler (for tests)
     */
    public function __construct(
        ?string $locale = null,
        int $timeout = 10,
        int $connectTimeout = 5,
        ?string $apiKey = null,
        ?callable $handler = null
    ) {
        $this->locale = $locale;
        $this->apiKey = $apiKey;
        $config       = [
            'timeout'         => $timeout,
            'connect_timeout' => $connectTimeout,
            'http_errors'     => true,
        ];
        if ($handler !== null) {
            $config['handler'] = $handler;
        }
        $this->client = new Client($config);
    }

    /**
     * Read the system key (LITCAL_API_KEY) from the environment: getenv first,
     * then $_ENV. Trimmed; empty means no key.
     */
    public static function defaultApiKey(): ?string
    {
        return self::readEnv('LITCAL_API_KEY');
    }

    /**
     * Read the public client key (LITCAL_CLIENT_KEY) from the environment: getenv first,
     * then $_ENV. Trimmed; empty means no key. Safe to print in a page.
     */
    public static function defaultClientKey(): ?string
    {
        return self::readClientKeyEnv('LITCAL_CLIENT_KEY');
    }

    /**
     * Read the examples' public client key (LITCAL_EXAMPLES_CLIENT_KEY) from the environment:
     * getenv first, then $_ENV. Trimmed; empty means no key. Safe to print in a page.
     */
    public static function defaultExamplesClientKey(): ?string
    {
        return self::readClientKeyEnv('LITCAL_EXAMPLES_CLIENT_KEY');
    }

    /**
     * A public client key from the environment, or null (with a logged warning naming the
     * variable, never the value) when it does not have the shape of a client key.
     */
    private static function readClientKeyEnv(string $name): ?string
    {
        $value = self::readEnv($name);
        if ($value === null) {
            return null;
        }
        if (preg_match('/^litclient_(live|test)_[0-9a-f]{64}$/', $value) !== 1) {
            error_log("{$name} is set but is not a valid client key (expected litclient_(live|test)_ plus 64 hex characters); ignoring it.");
            return null;
        }
        return $value;
    }

    /**
     * An environment value: getenv first, then $_ENV. Trimmed; empty means null.
     */
    private static function readEnv(string $name): ?string
    {
        $value = getenv($name);
        if (!is_string($value) || trim($value) === '') {
            $value = $_ENV[$name] ?? null;
        }
        if (!is_string($value)) {
            return null;
        }
        $value = trim($value);
        return $value === '' ? null : $value;
    }

    /**
     * A client for the Liturgical Calendar API itself: carries the system key.
     * Never use it for third-party hosts (the key is only attached to API URLs anyway).
     */
    public static function forApi(?string $locale = null): self
    {
        return new self($locale, 10, 5, self::defaultApiKey());
    }

    /**
     * True when $url lies under the API's public or internal base URL.
     *
     * Both sides are normalised first (lowercase scheme and host, default port
     * dropped), because Guzzle's Uri drops `:443`/`:80` when it resolves a redirect
     * while a configured base may still carry it.
     */
    private function isApiUrl(string $url): bool
    {
        $config = ApiConfig::getInstance();
        $url    = self::normalizeUrl($url);
        foreach ([$config->apiBaseUrl, $config->internalBaseUrl] as $base) {
            $base = self::normalizeUrl($base);
            if ($base === '' || !str_starts_with($url, $base)) {
                continue;
            }
            $next = substr($url, strlen($base), 1);
            if ($next === '' || $next === '/' || $next === '?' || $next === '#') {
                return true;
            }
        }
        return false;
    }

    /**
     * Lowercase the scheme and host and drop the scheme's default port, so two
     * spellings of one origin compare equal. Returns the input unchanged when it
     * has no scheme and host, and '' for ''.
     */
    private static function normalizeUrl(string $url): string
    {
        $parts = parse_url($url);
        if ($parts === false || !isset($parts['scheme'], $parts['host'])) {
            return $url;
        }
        $scheme = strtolower($parts['scheme']);
        $port   = $parts['port'] ?? null;
        if (( $scheme === 'https' && $port === 443 ) || ( $scheme === 'http' && $port === 80 )) {
            $port = null;
        }
        $out  = $scheme . '://' . strtolower($parts['host']) . ( $port !== null ? ':' . $port : '' );
        $out .= $parts['path'] ?? '';
        if (isset($parts['query'])) {
            $out .= '?' . $parts['query'];
        }
        if (isset($parts['fragment'])) {
            $out .= '#' . $parts['fragment'];
        }
        return $out;
    }

    /**
     * Fetch JSON data from an API endpoint
     *
     * @param string $url The URL to fetch
     * @param array<string, string> $headers Additional headers to send
     * @return array<string, mixed> Decoded JSON response
     * @throws \RuntimeException If the request fails or response is invalid
     */
    public function fetchJson(string $url, array $headers = []): array
    {
        $requestHeaders = ['Accept' => 'application/json'];

        if ($this->locale !== null) {
            $requestHeaders['Accept-Language'] = $this->locale;
        }

        $requestHeaders = array_merge($requestHeaders, $headers);

        // Header names are case-insensitive: pull any caller-supplied key out so
        // we never send two, and so it is re-applied per hop like our own.
        $callerKey = null;
        foreach (array_keys($requestHeaders) as $name) {
            if (strtolower((string) $name) === 'x-api-key') {
                $callerKey = (string) $requestHeaders[$name];
                unset($requestHeaders[$name]);
            }
        }
        $key = $callerKey ?? $this->apiKey;

        try {
            if ($key === null || $key === '') {
                $response = $this->client->get($url, ['headers' => $requestHeaders]);
            } else {
                // Redirects are followed by hand so the key is attached to a hop
                // only when that hop is under the API base: Guzzle would carry a
                // custom header to any host an API URL redirected to.
                $response = null;
                for ($hop = 0; $hop <= 5; $hop++) {
                    $hopHeaders = $requestHeaders;
                    if ($this->isApiUrl($url)) {
                        $hopHeaders['X-Api-Key'] = $key;
                    }
                    $response = $this->client->get($url, ['headers' => $hopHeaders, 'allow_redirects' => false]);
                    $status   = $response->getStatusCode();
                    $location = $response->getHeaderLine('Location');
                    if ($status < 300 || $status >= 400 || $location === '') {
                        break;
                    }
                    $url = (string) \GuzzleHttp\Psr7\UriResolver::resolve(new \GuzzleHttp\Psr7\Uri($url), new \GuzzleHttp\Psr7\Uri($location));
                }
                if ($response->getStatusCode() >= 300 && $response->getStatusCode() < 400) {
                    throw new \RuntimeException('Too many redirects or missing Location for ' . $url);
                }
            }

            $body = (string) $response->getBody();

            $data = json_decode($body, true);

            if (json_last_error() !== JSON_ERROR_NONE) {
                throw new \RuntimeException(
                    'Error decoding JSON from ' . $url . ': ' . json_last_error_msg()
                );
            }

            if (!is_array($data)) {
                throw new \RuntimeException(
                    'Invalid JSON response from ' . $url . ': expected array'
                );
            }

            return $data;
        // BadResponseException covers the "server answered, but with 4xx/5xx" case and
        // is the only RequestException subclass that carries a response. Guzzle 8
        // removed hasResponse()/getResponse() from RequestException itself, so the two
        // cases are split rather than branched on. BadResponseException extends
        // RequestException, so it must be caught first. This shape works on Guzzle 7
        // and 8 alike.
        } catch (BadResponseException $e) {
            $response   = $e->getResponse();
            $statusCode = $response->getStatusCode();

            // Build a safe, sanitized error message without leaking sensitive response data
            $safeMessage = 'HTTP request failed for ' . $url . ' (status ' . $statusCode . ')';

            $responseBody = (string) $response->getBody();

            // Log full response body for debugging (capped at 2KB to prevent log flooding)
            $logBody = strlen($responseBody) > 2048
                ? substr($responseBody, 0, 2048) . '... [truncated]'
                : $responseBody;
            error_log('ApiClient error response from ' . $url . ': ' . $logBody);

            // Create sanitized preview for exception message
            // Strip HTML tags and collapse whitespace
            $preview = strip_tags($responseBody);
            $preview = preg_replace('/\s+/', ' ', $preview);
            $preview = trim($preview ?? '');

            // Truncate to ~200 chars
            if (strlen($preview) > 200) {
                $preview = substr($preview, 0, 197) . '...';
            }

            if ($preview !== '') {
                $safeMessage .= ': ' . $preview;
            }

            throw new \RuntimeException($safeMessage, $statusCode, $e);
        } catch (RequestException $e) {
            // No response was ever received (DNS, connect, TLS, timeout). Status 0
            // preserves what hasResponse() === false previously reported.
            throw new \RuntimeException(
                'HTTP request failed for ' . $url . ' (status 0): ' . $e->getMessage(),
                0,
                $e
            );
        } catch (GuzzleException $e) {
            throw new \RuntimeException(
                'HTTP request failed for ' . $url . ': ' . $e->getMessage(),
                0,
                $e
            );
        }
    }

    /**
     * Fetch JSON data and validate a required key exists
     *
     * @param string $url The URL to fetch
     * @param string $requiredKey The key that must exist in the response
     * @param array<string, string> $headers Additional headers to send
     * @return array<string, mixed> Decoded JSON response
     * @throws \RuntimeException If the request fails, response is invalid, or key is missing
     */
    public function fetchJsonWithKey(string $url, string $requiredKey, array $headers = []): array
    {
        $data = $this->fetchJson($url, $headers);

        if (!array_key_exists($requiredKey, $data)) {
            throw new \RuntimeException(
                'Missing required key "' . $requiredKey . '" in response from ' . $url
            );
        }

        return $data;
    }

    /**
     * Set the locale for Accept-Language header
     *
     * @param string|null $locale The locale to use
     * @return self
     */
    public function setLocale(?string $locale): self
    {
        $this->locale = $locale;
        return $this;
    }
}
