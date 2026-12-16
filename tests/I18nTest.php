<?php

declare(strict_types=1);

namespace LiturgicalCalendar\Frontend\Tests;

use LiturgicalCalendar\Frontend\I18n;
use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\TestCase;

#[CoversClass(I18n::class)]
final class I18nTest extends TestCase
{
    private string $cwd;

    protected function setUp(): void
    {
        $this->cwd = (string) getcwd();
        chdir(dirname(__DIR__));
        if (setlocale(LC_ALL, ['en_US.utf8', 'en_US.UTF-8']) === false) {
            $this->markTestSkipped('The en_US locale is not installed.');
        }
        setlocale(LC_ALL, 'C');
    }

    protected function tearDown(): void
    {
        unset($_COOKIE['currentLocale']);
        putenv('LANGUAGE');
        setlocale(LC_ALL, 'C');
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
        $_COOKIE['currentLocale'] = "la\nFORGED";
        $log                      = (string) tempnam(sys_get_temp_dir(), 'i18n');
        $errorLog                 = (string) ini_set('error_log', $log);
        try {
            new I18n();
            I18n::activate(['xx_XX.utf8'], "la\nFORGED");
            $this->assertSame('en', getenv('LANGUAGE'));
            $this->assertStringNotContainsString('FORGED', (string) file_get_contents($log));
        } finally {
            ini_set('error_log', $errorLog);
            unlink($log);
        }
    }
}
