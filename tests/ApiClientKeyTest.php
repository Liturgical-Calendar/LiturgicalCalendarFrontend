<?php

declare(strict_types=1);

namespace LiturgicalCalendar\Frontend\Tests;

use GuzzleHttp\Handler\MockHandler;
use GuzzleHttp\HandlerStack;
use GuzzleHttp\Middleware;
use GuzzleHttp\Psr7\Response;
use LiturgicalCalendar\Frontend\ApiClient;
use LiturgicalCalendar\Frontend\ApiConfig;
use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

#[CoversClass(ApiClient::class)]
final class ApiClientKeyTest extends TestCase
{
    private const KEY = 'litcal_test_00112233445566778899aabbccddeeff';

    /** @var list<array{request: \Psr\Http\Message\RequestInterface}> */
    private array $history = [];

    protected function setUp(): void
    {
        ApiConfig::reset();
        ApiConfig::getInstance('http://localhost:8000', 'http://litcal-api:8000');
        $this->history = [];
    }

    protected function tearDown(): void
    {
        ApiConfig::reset();
        putenv('LITCAL_API_KEY');
        unset($_ENV['LITCAL_API_KEY']);
        foreach (['LITCAL_CLIENT_KEY', 'LITCAL_EXAMPLES_CLIENT_KEY'] as $name) {
            putenv($name);
            unset($_ENV[$name]);
        }
    }

    /**
     * @return array<string, array{string, string}> [method, variable]
     */
    public static function clientKeyReaders(): array
    {
        return [
            'client'   => ['defaultClientKey', 'LITCAL_CLIENT_KEY'],
            'examples' => ['defaultExamplesClientKey', 'LITCAL_EXAMPLES_CLIENT_KEY'],
        ];
    }

    #[DataProvider('clientKeyReaders')]
    public function testWellFormedClientKeyIsReturned(string $method, string $name): void
    {
        $key = 'litclient_live_' . str_repeat('0a1b', 16);
        putenv("{$name}= {$key} ");
        $this->assertSame($key, ApiClient::$method());
        $test = 'litclient_test_' . str_repeat('f', 64);
        putenv("{$name}={$test}");
        $this->assertSame($test, ApiClient::$method());
    }

    #[DataProvider('clientKeyReaders')]
    public function testMalformedClientKeyIsNullAndLoggedWithoutTheValue(string $method, string $name): void
    {
        $bad  = 'litclient_live_nothex';
        putenv($name);
        unset($_ENV[$name], $_SERVER[$name]);
        $log  = tempnam(sys_get_temp_dir(), 'ckl');
        $prev = ini_set('error_log', (string) $log);
        try {
            foreach ([$bad, 'litclient_prod_' . str_repeat('a', 64), 'litclient_live_' . str_repeat('A', 64), 'litclient_live_' . str_repeat('a', 63)] as $value) {
                putenv("{$name}={$value}");
                $this->assertNull(ApiClient::$method());
            }
        } finally {
            ini_set('error_log', (string) $prev);
        }
        $logged = (string) file_get_contents((string) $log);
        unlink((string) $log);
        $this->assertStringContainsString($name, $logged);
        $this->assertStringNotContainsString($bad, $logged);
    }

    #[DataProvider('clientKeyReaders')]
    public function testUnsetClientKeyIsNullWithoutWarning(string $method, string $name): void
    {
        putenv($name);
        unset($_ENV[$name], $_SERVER[$name]);
        $log  = tempnam(sys_get_temp_dir(), 'ckl');
        $prev = ini_set('error_log', (string) $log);
        try {
            $this->assertNull(ApiClient::$method());
        } finally {
            ini_set('error_log', (string) $prev);
        }
        $this->assertSame('', (string) file_get_contents((string) $log));
        unlink((string) $log);
    }

    private function client(?string $key): ApiClient
    {
        $mock  = new MockHandler([new Response(200, [], '{"ok":true}'), new Response(200, [], '{"ok":true}')]);
        $stack = HandlerStack::create($mock);
        $stack->push(Middleware::history($this->history));
        return new ApiClient(null, 10, 5, $key, $stack);
    }

    private function sentKey(): ?string
    {
        $h = $this->history[0]['request']->getHeaderLine('X-Api-Key');
        return $h === '' ? null : $h;
    }

    public function testPublicApiUrlGetsTheKey(): void
    {
        $this->client(self::KEY)->fetchJson('http://localhost:8000/calendars');
        $this->assertSame(self::KEY, $this->sentKey());
    }

    public function testInternalApiUrlGetsTheKey(): void
    {
        $this->client(self::KEY)->fetchJson('http://litcal-api:8000/calendars');
        $this->assertSame(self::KEY, $this->sentKey());
    }

    public function testForeignHostNeverGetsTheKey(): void
    {
        $this->client(self::KEY)->fetchJson('https://api.github.com/repos/x/y');
        $this->assertNull($this->sentKey());
    }

    public function testLookalikeHostNeverGetsTheKey(): void
    {
        $this->client(self::KEY)->fetchJson('http://localhost:8000@evil.example/calendars');
        $this->assertNull($this->sentKey());
    }

    public function testNoKeyConfiguredSendsNoHeader(): void
    {
        $this->client(null)->fetchJson('http://localhost:8000/calendars');
        $this->assertNull($this->sentKey());
    }

    public function testCallerSuppliedKeyIsNotOverridden(): void
    {
        $this->client(self::KEY)->fetchJson('http://localhost:8000/calendars', ['X-Api-Key' => 'other']);
        $this->assertSame('other', $this->sentKey());
    }

    public function testDefaultApiKeyReadsEnvAndTrims(): void
    {
        putenv('LITCAL_API_KEY=  ' . self::KEY . ' ');
        $this->assertSame(self::KEY, ApiClient::defaultApiKey());
        putenv('LITCAL_API_KEY=');
        // An exported LITCAL_API_KEY can also sit in $_ENV, which readEnv() falls back to.
        unset($_ENV['LITCAL_API_KEY']);
        $this->assertNull(ApiClient::defaultApiKey());
        putenv('LITCAL_API_KEY');
        $_ENV['LITCAL_API_KEY'] = self::KEY;
        $this->assertSame(self::KEY, ApiClient::defaultApiKey());
    }

    public function testCallerKeyMatchedCaseInsensitivelySendsOneKey(): void
    {
        $this->client(self::KEY)->fetchJson('http://localhost:8000/calendars', ['x-api-key' => 'other']);
        $this->assertSame(['other'], $this->history[0]['request']->getHeader('X-Api-Key'));
    }

    public function testRedirectOffSiteDoesNotCarryTheKey(): void
    {
        $mock  = new MockHandler([
            new Response(302, ['Location' => 'https://evil.example/x']),
            new Response(200, [], '{"ok":true}'),
        ]);
        $stack = HandlerStack::create($mock);
        $stack->push(Middleware::history($this->history));
        (new ApiClient(null, 10, 5, self::KEY, $stack))->fetchJson('http://localhost:8000/calendars');
        $this->assertCount(2, $this->history);
        $this->assertSame(self::KEY, $this->history[0]['request']->getHeaderLine('X-Api-Key'));
        $this->assertSame('evil.example', $this->history[1]['request']->getUri()->getHost());
        $this->assertFalse($this->history[1]['request']->hasHeader('X-Api-Key'));
    }

    public function testSameOriginRedirectKeepsTheKey(): void
    {
        $mock  = new MockHandler([
            new Response(301, ['Location' => '/calendars/']),
            new Response(200, [], '{"ok":true}'),
        ]);
        $stack = HandlerStack::create($mock);
        $stack->push(Middleware::history($this->history));
        (new ApiClient(null, 10, 5, self::KEY, $stack))->fetchJson('http://localhost:8000/calendars');
        $this->assertSame(self::KEY, $this->history[1]['request']->getHeaderLine('X-Api-Key'));
    }

    public function testDefaultPortInTheBaseDoesNotLoseTheKeyOnARelativeRedirect(): void
    {
        ApiConfig::reset();
        ApiConfig::getInstance('https://API.Example.org:443', 'https://API.Example.org:443');
        $mock  = new MockHandler([
            new Response(301, ['Location' => '/calendars/']),
            new Response(200, [], '{"ok":true}'),
        ]);
        $stack = HandlerStack::create($mock);
        $stack->push(Middleware::history($this->history));
        (new ApiClient(null, 10, 5, self::KEY, $stack))->fetchJson('https://api.example.org:443/calendars');
        $this->assertSame(self::KEY, $this->history[1]['request']->getHeaderLine('X-Api-Key'));
    }

    public function testADifferentPortDoesNotCarryTheKey(): void
    {
        ApiConfig::reset();
        ApiConfig::getInstance('https://api.example.org:443', 'https://api.example.org:443');
        $mock  = new MockHandler([
            new Response(301, ['Location' => 'https://api.example.org:8443/calendars']),
            new Response(200, [], '{"ok":true}'),
        ]);
        $stack = HandlerStack::create($mock);
        $stack->push(Middleware::history($this->history));
        (new ApiClient(null, 10, 5, self::KEY, $stack))->fetchJson('https://api.example.org/calendars');
        $this->assertSame(self::KEY, $this->history[0]['request']->getHeaderLine('X-Api-Key'));
        $this->assertFalse($this->history[1]['request']->hasHeader('X-Api-Key'));
    }

    private function keyedClientAnswering(Response ...$responses): ApiClient
    {
        $stack = HandlerStack::create(new MockHandler($responses));
        $stack->push(Middleware::history($this->history));
        return new ApiClient(null, 10, 5, self::KEY, $stack);
    }

    public function testEndlessRedirectsStopAfterSixHops(): void
    {
        $client = $this->keyedClientAnswering(...array_fill(0, 7, new Response(302, ['Location' => '/calendars'])));
        try {
            $client->fetchJson('http://localhost:8000/calendars');
            $this->fail('Expected a RuntimeException');
        } catch (\RuntimeException $e) {
            $this->assertStringStartsWith('Too many redirects or missing Location for ', $e->getMessage());
        }
        $this->assertCount(6, $this->history);
    }

    public function testRedirectWithoutLocationIsAnError(): void
    {
        $this->expectException(\RuntimeException::class);
        $this->expectExceptionMessage('Too many redirects or missing Location for http://localhost:8000/calendars');
        $this->keyedClientAnswering(new Response(302))->fetchJson('http://localhost:8000/calendars');
    }

    public function testErrorAfterARedirectNamesTheLastHopAndHidesMarkup(): void
    {
        $client = $this->keyedClientAnswering(
            new Response(301, ['Location' => '/calendars/']),
            new Response(404, [], "<h1>Not\n  found</h1>")
        );
        $prev = ini_set('error_log', '/dev/null');
        try {
            $client->fetchJson('http://localhost:8000/calendars');
            $this->fail('Expected a RuntimeException');
        } catch (\RuntimeException $e) {
            $this->assertSame('HTTP request failed for http://localhost:8000/calendars/ (status 404): Not found', $e->getMessage());
            $this->assertSame(404, $e->getCode());
        } finally {
            ini_set('error_log', (string) $prev);
        }
    }

    public function testNonArrayJsonIsAnError(): void
    {
        $this->expectException(\RuntimeException::class);
        $this->expectExceptionMessage('Invalid JSON response from http://localhost:8000/calendars: expected array');
        $this->keyedClientAnswering(new Response(200, [], '"text"'))->fetchJson('http://localhost:8000/calendars');
    }
}
