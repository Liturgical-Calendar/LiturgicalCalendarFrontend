<?php

/**
 * Common bootstrap file for LiturgicalCalendarFrontend
 *
 * This file intentionally both declares symbols and causes side effects
 * (loads environment, sets headers, initializes configuration).
 * This is a standard pattern for application bootstrap files.
 *
 * phpcs:disable PSR1.Files.SideEffects
 */

include_once(dirname(__DIR__) . '/vendor/autoload.php');

use Dotenv\Dotenv;
use LiturgicalCalendar\Components\ApiClient;
use LiturgicalCalendar\Components\Http\HttpClientFactory;
use LiturgicalCalendar\Frontend\I18n;
use LiturgicalCalendar\Frontend\ApiClient as FrontendHttpClient;
use Monolog\Logger;
use Monolog\Level;
use Monolog\Handler\StreamHandler;
use Symfony\Component\Cache\Adapter\FilesystemAdapter;
use Symfony\Component\Cache\Psr16Cache;

// ============================================================================
$ghReleaseCacheFolder = 'assets' . DIRECTORY_SEPARATOR . 'json' . DIRECTORY_SEPARATOR;
$ghReleaseCacheFile   = $ghReleaseCacheFolder . 'github-latest-release.json';
if (false === file_exists($ghReleaseCacheFolder)) {
    if (!mkdir($ghReleaseCacheFolder, 0755, true)) {
        die('Could not create cache folder for github latest release info at ' . $ghReleaseCacheFolder);
    }
}
if (false === file_exists($ghReleaseCacheFile) || ( time() - filemtime($ghReleaseCacheFile) ) > 86400) {
    $GithubReleasesAPI = 'https://api.github.com/repos/Liturgical-Calendar/LiturgicalCalendarAPI/releases/latest';

    try {
        $ghHttpClient       = new FrontendHttpClient();
        $GitHubReleasesData = $ghHttpClient->fetchJson($GithubReleasesAPI, ['User-Agent' => 'LiturgicalCalendar']);
        file_put_contents($ghReleaseCacheFile, json_encode($GitHubReleasesData, JSON_PRETTY_PRINT));
    } catch (\RuntimeException $e) {
        // Silently fail - cache will be used if available, or this will retry on next request
        error_log('Failed to fetch GitHub release info: ' . $e->getMessage());
    }
}

$dotenv = Dotenv::createImmutable(dirname(__DIR__), ['.env', '.env.local', '.env.development', '.env.test', '.env.staging', '.env.production'], false);
$dotenv->safeLoad();
$dotenv->ifPresent(['API_PROTOCOL', 'API_HOST'])->notEmpty();
// API_BASE_PATH can be empty for local development
$dotenv->ifPresent(['API_PORT'])->isInteger();
$dotenv->ifPresent(['APP_ENV'])->notEmpty()->allowedValues(['development', 'test', 'staging', 'production']);

// Set default environment variables if not already set
$debugMode                  = filter_var($_ENV['DEBUG_MODE'] ?? 'false', FILTER_VALIDATE_BOOLEAN);
$_ENV['API_PROTOCOL']       = $_ENV['API_PROTOCOL'] ?? 'https';
$_ENV['API_HOST']           = $_ENV['API_HOST'] ?? 'litcal.johnromanodorazio.com';
$_ENV['API_PORT']           = $_ENV['API_PORT'] ?? '';
$_ENV['API_BASE_PATH']      = $_ENV['API_BASE_PATH'] ?? '/api/dev';
$_ENV['ACCURACY_TESTS_URL'] = $_ENV['ACCURACY_TESTS_URL'] ?? 'https://litcal-tests.johnromanodorazio.com';

// Build Base API URL
$apiPort    = !empty($_ENV['API_PORT']) ? ":{$_ENV['API_PORT']}" : '';
$apiBaseUrl = rtrim("{$_ENV['API_PROTOCOL']}://{$_ENV['API_HOST']}{$apiPort}{$_ENV['API_BASE_PATH']}", '/');

// ============================================================================
// Transport policy for the browser-facing API URL (issue #495)
// ============================================================================
// Pages issue credentialed requests against $apiBaseUrl — admin-users.php,
// admin-locales.php and user-profile.php all use `credentials: 'include'` — so a
// deployment configured with API_PROTOCOL=http against a non-local host would put
// session cookies on the wire in plaintext.
//
// The API already refuses such requests: HttpsEnforcementMiddleware guards /auth,
// /admin, /applications and /_ops. That server-side refusal remains the control
// that actually holds; a client cannot protect a request it is itself making, and
// the browser has sent the cookie before any script could intervene. What was
// missing is a DEPLOYMENT-time guard, so an operator error surfaces here rather
// than as an opaque 4xx on someone's first admin action.
//
// Checked once, centrally, so every page is covered and no future page has to
// remember. Deliberately NOT applied to $apiInternalBaseUrl below: that address is
// container-to-container on a private network (http://litcal-api:8000), where
// plaintext is correct and TLS would be a misconfiguration.
$httpsEnforced = filter_var($_ENV['API_HTTPS_ENFORCEMENT'] ?? 'true', FILTER_VALIDATE_BOOLEAN);
$apiHostLower  = strtolower(trim($_ENV['API_HOST']));
$apiIsLoopback = in_array($apiHostLower, ['localhost', '127.0.0.1', '::1', '[::1]'], true)
    || str_ends_with($apiHostLower, '.localhost');
$appEnv        = $_ENV['APP_ENV'] ?? 'production';
$appIsLocal    = in_array($appEnv, ['development', 'test'], true);

if (
    $httpsEnforced
    && !$apiIsLoopback
    && !$appIsLocal
    && strtolower(trim($_ENV['API_PROTOCOL'])) !== 'https'
) {
    throw new RuntimeException(sprintf(
        'Refusing to start: API_PROTOCOL is "%s" for API_HOST "%s", so credentialed requests would '
        . 'send session cookies in plaintext. Set API_PROTOCOL=https. '
        . 'If TLS terminates in front of this deployment (a load balancer or reverse proxy), set '
        . 'API_HTTPS_ENFORCEMENT=false to opt out, mirroring the API\'s own HTTPS_ENFORCEMENT. '
        . 'Loopback hosts and APP_ENV=development|test are exempt automatically; APP_ENV is "%s".',
        $_ENV['API_PROTOCOL'],
        $_ENV['API_HOST'],
        $appEnv
    ));
}

// Server-side (PHP) base API URL. The browser-facing $apiBaseUrl above uses
// API_HOST (typically 'localhost'), which is not reachable from inside a
// container; when API_INTERNAL_URL is set (e.g. http://litcal-api:8000 in the
// Docker network) it must win for server-side requests. A no-op otherwise, so
// standalone/production behaviour is unchanged. Mirrors AuthHelper's use of
// API_INTERNAL_URL for its own server-side calls.
$apiInternalUrl     = $_ENV['API_INTERNAL_URL'] ?? getenv('API_INTERNAL_URL');
$apiInternalBaseUrl = ( is_string($apiInternalUrl) && $apiInternalUrl !== '' )
    ? rtrim($apiInternalUrl . $_ENV['API_BASE_PATH'], '/')
    : $apiBaseUrl;

// ============================================================================
// Security Headers - Hybrid Approach (nginx + PHP)
// ============================================================================
// Static security headers (X-Frame-Options, etc.) should be configured in nginx
// See: nginx/security-headers.conf for nginx configuration
//
// PHP sets only dynamic headers that require environment variables:
// - Content-Security-Policy (includes dynamic API URL)
// - Strict-Transport-Security (requires HTTPS detection)
// ============================================================================

// Build CSP-compliant API URL for connect-src
$apiCspUrl = "{$_ENV['API_PROTOCOL']}://{$_ENV['API_HOST']}" . $apiPort;

// Content Security Policy - Phase 2 Enhanced Security
// This MUST be set in PHP because it includes the dynamic API URL from .env
// TODO: Phase 3 - Remove 'unsafe-inline' from script-src and style-src for stronger CSP
//       Move inline scripts to external .js files or use nonces/hashes
header('Content-Security-Policy: ' .
    "default-src 'self'; " .
    "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://unpkg.com https://cdn.skypack.dev; " .
    "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://fonts.googleapis.com; " .
    "font-src 'self' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://fonts.gstatic.com data:; " .
    "img-src 'self' data: https:; " .
    "connect-src 'self' {$apiCspUrl} https://api.github.com https://raw.githubusercontent.com https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://cdn.skypack.dev; " .
    "frame-ancestors 'none'; " .
    "base-uri 'self'; " .
    "form-action 'self';");

// HSTS - Set in PHP for HTTPS detection
// Note: If nginx always proxies HTTPS, this can be moved to nginx config
if (isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] === 'on') {
    header('Strict-Transport-Security: max-age=31536000; includeSubDomains; preload');
}

// ============================================================================
// Cookie Security - SameSite Protection (Phase 2.2)
// ============================================================================
// Configure secure cookie defaults for any future cookie usage
// This protects against CSRF attacks by preventing cross-site cookie sending
// ============================================================================

$isHttps = isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] === 'on';

// Configure PHP session cookie settings if sessions are ever used
// Note: Currently the app uses localStorage for JWT, not session cookies
ini_set('session.cookie_httponly', '1');  // Prevent JavaScript access
ini_set('session.cookie_samesite', 'Strict');  // CSRF protection
if ($isHttps) {
    ini_set('session.cookie_secure', '1');  // HTTPS only
}

/**
 * Helper function to set secure cookies with SameSite protection
 *
 * @param string $name Cookie name
 * @param string $value Cookie value
 * @param int $expire Expiration timestamp (0 for session cookie)
 * @param string $path Cookie path (default: '/')
 * @param string $domain Cookie domain (default: '')
 * @param string $sameSite SameSite policy: 'Strict', 'Lax', or 'None' (default: 'Strict')
 * @param bool|null $secure Whether to set secure flag (default: auto-detect from HTTPS)
 * @return bool True on success
 */
function setSecureCookie(
    string $name,
    string $value,
    int $expire = 0,
    string $path = '/',
    string $domain = '',
    string $sameSite = 'Strict',
    ?bool $secure = null
): bool {
    $isHttps = $secure ?? ( isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] === 'on' );

    // Validate SameSite value
    $validSameSite = ['Strict', 'Lax', 'None'];
    if (!in_array($sameSite, $validSameSite, true)) {
        throw new InvalidArgumentException(
            'Invalid SameSite value. Must be one of: ' . implode(', ', $validSameSite)
        );
    }

    // SameSite=None requires Secure flag (HTTPS)
    // Browsers will silently reject cookies with SameSite=None without Secure
    if ($sameSite === 'None' && !$isHttps) {
        throw new InvalidArgumentException(
            'SameSite=None requires HTTPS. Cookie would be rejected by browsers.'
        );
    }

    $options = [
        'expires'  => $expire,
        'path'     => $path,
        'domain'   => $domain,
        'secure'   => $isHttps,  // Only send over HTTPS
        'httponly' => true,    // Not accessible via JavaScript
        'samesite' => $sameSite  // CSRF protection
    ];

    return setcookie($name, $value, $options);
}

if (file_exists($ghReleaseCacheFile)) {
    $GitHubReleasesRaw = @file_get_contents($ghReleaseCacheFile);
    if ($GitHubReleasesRaw === false) {
        $lastError = error_get_last();
        die('Could not read GitHub latest release cache file: ' . $lastError['message']);
    }
    $GitHubLatestReleaseInfo = json_decode($GitHubReleasesRaw);
    $tagName                 = is_object($GitHubLatestReleaseInfo) && isset($GitHubLatestReleaseInfo->tag_name)
        ? $GitHubLatestReleaseInfo->tag_name
        : 'dev';
    $GitHubLatestRelease     = explode('.', $tagName)[0] ?: 'dev';
} else {
    $GitHubLatestRelease = 'dev';
}

// Initialize API configuration (singleton)
$apiConfig = \LiturgicalCalendar\Frontend\ApiConfig::getInstance($apiBaseUrl, $apiInternalBaseUrl);

// Initialize Auth helper (singleton) - validates JWT from HttpOnly cookie
// This enables server-side auth detection, avoiding UI flash on page load
try {
    $authHelper = \LiturgicalCalendar\Frontend\AuthHelper::getInstance();
} catch (\Exception $e) {
    error_log('Failed to initialize AuthHelper: ' . $e->getMessage());
    // Create a fallback unauthenticated state matching AuthHelper's interface
    $authHelper = new class {
        public readonly bool $isAuthenticated;
        public readonly ?string $username;
        public readonly ?string $email;
        public readonly ?string $name;
        public readonly ?string $givenName;
        public readonly ?string $familyName;
        public readonly ?string $sub;
        public readonly bool $emailVerified;
        public readonly ?int $exp;
        /** @var array<string>|null */
        public readonly ?array $roles;
        /** @var array<string>|null */
        public readonly ?array $permissions;

        public function __construct()
        {
            $this->isAuthenticated = false;
            $this->username        = null;
            $this->email           = null;
            $this->name            = null;
            $this->givenName       = null;
            $this->familyName      = null;
            $this->sub             = null;
            $this->emailVerified   = false;
            $this->exp             = null;
            $this->roles           = null;
            $this->permissions     = null;
        }

        public function hasRole(string $role): bool
        {
            return false;
        }

        public function hasPermission(string $permission): bool
        {
            return false;
        }
    };
}

$i18n = new I18n();

// ============================================================================
// Admin Pages Configuration
// ============================================================================
// Centralized list of admin pages for auth checks and conditional UI rendering.
// Exposed to JavaScript as AdminPages global via layout/footer.php.
// ============================================================================

$adminPages = [
    'admin-dashboard',
    'sanctorale',
    'extending',
    'temporale',
    'admin-decrees',
    'admin-users',
    'admin-applications',
    'admin-permissions',
    'admin-tests',
    'admin-changes',
    'admin-statistics',
    'developer-dashboard',
];

// ============================================================================
// Setup PSR-Compliant HTTP Client with Production Features
// ============================================================================

// 1. Setup Logger (Monolog)

$logger  = null;
$logsDir = dirname(__DIR__) . '/logs';

if (!is_dir($logsDir)) {
    if ($debugMode) {
        error_log('Creating logs directory: ' . $logsDir);
    }
    $result = mkdir($logsDir, 0755, true);
    if (!$result) {
        $lastError = error_get_last();
        $errorMsg  = $lastError['message'] ?? 'unknown';
        error_log('Failed to create logs directory: ' . $errorMsg);
    }
}

// The PHP components library is configured only for the embedded PHP example
// (examples.php?example=PHP). That example detects it is being included rather
// than requested directly, skips its own autoloader and its own
// ApiClient::getInstance(), and resolves both from this host — see
// examples/php/index.php. No other page consumes $logger, $cache or
// $httpClient, and every page that declares $apiClient immediately reassigns
// it with LiturgicalCalendar\Frontend\ApiClient, a different class.
if ('examples' === basename($_SERVER['SCRIPT_FILENAME'], '.php')) {
    try {
        $logger = new Logger('liturgical-calendar');
        $logger->pushHandler(new StreamHandler(
            $logsDir . '/litcal.log',
            $debugMode ? Level::Debug : Level::Warning
        ));
        if ($debugMode) {
            error_log('Logger initialized successfully');
        }
        $logger->info('Logger initialized successfully');
    } catch (Exception $e) {
        error_log('Error creating logger: ' . $e->getMessage());
        $logger = null;
    }

    if ($debugMode && $logger !== null) {
        $logger->debug('Debug mode enabled');
    }

    // 2. Setup Cache - Filesystem cache (if available) or ArrayCache fallback
    $cacheDir = dirname(__DIR__) . '/cache';
    if (!is_dir($cacheDir)) {
        if (!mkdir($cacheDir, 0755, true)) {
            error_log('Failed to create cache directory: ' . $cacheDir);
        }
    }

    $filesystemAdapter = new FilesystemAdapter(
        'litcal',
        3600 * 24,
        $cacheDir
    );

    $cache = new Psr16Cache($filesystemAdapter);

    // 3. Create Production-Ready HTTP Client
    $httpClient = HttpClientFactory::createProductionClient(
        cache: $cache,
        logger: $logger,
        cacheTtl: 3600 * 24,
        maxRetries: 3,
        failureThreshold: 5
    );

    // 4. Initialize ApiClient Singleton
    $apiClient = ApiClient::getInstance([
        'apiUrl'     => $apiConfig->internalBaseUrl,
        'httpClient' => $httpClient,
        'apiKey'     => FrontendHttpClient::defaultApiKey()
    ]);
}
