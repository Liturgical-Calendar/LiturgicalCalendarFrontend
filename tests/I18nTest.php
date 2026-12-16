<?php

declare(strict_types=1);

namespace LiturgicalCalendar\Frontend\Tests;

use LiturgicalCalendar\Frontend\I18n;
use PHPUnit\Framework\Attributes\BackupGlobals;
use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

// The locale, the environment and the text domain belong to the process: every test puts them back.
#[BackupGlobals(true)]
#[CoversClass(I18n::class)]
final class I18nTest extends TestCase
{
    private string $cwd;
    /** @var array<int, string> */
    private array $locales = [];
    private string|false $language;
    private string $textDomain;

    protected function setUp(): void
    {
        $this->cwd        = (string) getcwd();
        $this->language   = getenv('LANGUAGE');
        $this->textDomain = (string) textdomain(null);
        // One by one: setlocale() rejects the long name that LC_ALL has when the categories differ.
        foreach ([LC_CTYPE, LC_NUMERIC, LC_TIME, LC_COLLATE, LC_MONETARY, LC_MESSAGES] as $category) {
            $this->locales[$category] = (string) setlocale($category, '0');
        }
        unset($_COOKIE['currentLocale'], $_SERVER['HTTP_ACCEPT_LANGUAGE']);
        chdir(dirname(__DIR__));
        if (setlocale(LC_ALL, ['en_US.utf8', 'en_US.UTF-8']) === false) {
            $this->markTestSkipped('The en_US locale is not installed.');
        }
        setlocale(LC_ALL, 'C');
    }

    protected function tearDown(): void
    {
        putenv($this->language === false ? 'LANGUAGE' : "LANGUAGE={$this->language}");
        foreach ($this->locales as $category => $locale) {
            setlocale($category, $locale);
        }
        textdomain($this->textDomain);
        chdir($this->cwd);
    }

    public function testLatinIsTranslatedWithoutASystemLocale(): void
    {
        $_COOKIE['currentLocale'] = 'la';
        new I18n();
        $this->assertSame('Optiones Calendarii', _('Calendar Options'));
    }

    public function testLatinKeepsLettersOutsideAscii(): void
    {
        $_COOKIE['currentLocale'] = 'la';
        new I18n();
        $this->assertSame('Elige ex notis editionibus linguæ Missalis Romani', _('Choose from known Roman Missal language editions'));
    }

    public function testAnInstalledLocaleReplacesAnEarlierLatinSelection(): void
    {
        I18n::activate(['la_VA.utf8'], 'la');
        $this->assertSame('Optiones Calendarii', _('Calendar Options'));
        I18n::activate(['en_US.utf8', 'en_US.UTF-8'], 'en');
        $this->assertSame('Calendar Options', _('Calendar Options'));
    }

    public function testAMalformedLanguageIsNeitherLoggedNorUsed(): void
    {
        $log      = (string) tempnam(sys_get_temp_dir(), 'i18n');
        $errorLog = (string) ini_set('error_log', $log);
        try {
            I18n::activate(['xx_XX.utf8'], "la\nFORGED");
            $this->assertSame('en', getenv('LANGUAGE'));
            $this->assertStringNotContainsString('FORGED', (string) file_get_contents($log));
        } finally {
            ini_set('error_log', $errorLog);
            unlink($log);
        }
    }

    /**
     * @return array<string, array{mixed}>
     */
    public static function malformedCookies(): array
    {
        return [
            'too long'          => [str_repeat('a', 200)],
            'region too long'   => ['en_' . str_repeat('b', 200)],
            'too many subtags'  => ['en' . str_repeat('_US', 100)],
            'array'             => [['la']],
            'line break'        => ["la\nFORGED"],
            'trailing newline'  => ["la\n"],
            'markup'            => ['la"><script>'],
            'path'              => ['../la'],
            'separator only'    => ['_'],
            'invalid UTF-8'     => ["\xff\xfe"],
        ];
    }

    #[DataProvider('malformedCookies')]
    public function testAMalformedCookieIsIgnored(mixed $cookie): void
    {
        $_COOKIE['currentLocale'] = $cookie;
        $i18n                     = new I18n();
        $this->assertSame('en', $i18n->LOCALE);
        $this->assertSame('en_US', $i18n->LOCALE_WITH_REGION);
    }

    #[DataProvider('validCookies')]
    public function testAValidCookieIsKept(string $cookie, string $withRegion): void
    {
        $_COOKIE['currentLocale'] = $cookie;
        $i18n                     = new I18n();
        $this->assertSame($cookie, $i18n->LOCALE);
        $this->assertSame($withRegion, $i18n->LOCALE_WITH_REGION);
    }

    /**
     * @return array<string, array{string, string}>
     */
    public static function validCookies(): array
    {
        return [
            'language'              => ['it', 'it_IT'],
            'Latin'                 => ['la', 'la_VA'],
            'uppercase Latin'       => ['LA', 'la_VA'],
            'region, underscore'    => ['pt_BR', 'pt_BR'],
            'region, hyphen'        => ['en-US', 'en_US'],
            'script and region'     => ['zh_Hant_TW', 'zh_TW'],
            'three letter language' => ['fil_PH', 'fil_PH'],
        ];
    }
}
