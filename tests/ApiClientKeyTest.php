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
}
