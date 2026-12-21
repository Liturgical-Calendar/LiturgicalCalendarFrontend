<?php

declare(strict_types=1);

namespace LiturgicalCalendar\Frontend\Tests;

use LiturgicalCalendar\Frontend\I18n;
use LiturgicalCalendar\Frontend\LitCommon;
use PHPUnit\Framework\Attributes\BackupGlobals;
use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * "From the Common of …" is translated as a whole phrase, with the API's wording, so no language needs glue words
 * between "From the Common" and the name of the Common, and none needs a string left untranslated.
 */
// The locale, the environment and the text domain belong to the process: every test puts them back.
#[BackupGlobals(true)]
#[CoversClass(LitCommon::class)]
final class LitCommonPhrasesTest extends TestCase
{
    /** The fourteen whole phrases, the same msgids as the API's LitCommon. */
    private const array PHRASES = [
        'From the Common of the Dedication of a Church',
        'From the Common of the Blessed Virgin Mary',
        'From the Common of Martyrs',
        'From the Common of Pastors',
        'From the Common of Doctors of the Church',
        'From the Common of Virgins',
        'From the Common of Holy Men and Women',
        'or from the Common of the Dedication of a Church',
        'or from the Common of the Blessed Virgin Mary',
        'or from the Common of Martyrs',
        'or from the Common of Pastors',
        'or from the Common of Doctors of the Church',
        'or from the Common of Virgins',
        'or from the Common of Holy Men and Women',
    ];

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
        chdir(dirname(__DIR__));
        if (setlocale(LC_ALL, ['en_US.utf8', 'en_US.UTF-8']) === false) {
            $this->markTestSkipped('The en_US locale is not installed.');
        }
        I18n::activate(['en_US.utf8', 'en_US.UTF-8'], 'en');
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

    /**
     * @return array<string, array{string, string}>
     */
    public static function englishProvider(): array
    {
        return [
            'proper'                  => ['Proper', 'Proper'],
            'a general Common'        => ['Blessed Virgin Mary', 'From the Common of the Blessed Virgin Mary'],
            'a specific Common'       => ['Martyrs:For One Martyr', 'From the Common of Martyrs: For One Martyr'],
            'the Doctors'             => ['Doctors', 'From the Common of Doctors of the Church'],
            'two alternative Commons' => ['Martyrs,Pastors:For a Bishop', 'From the Common of Martyrs, or from the Common of Pastors: For a Bishop'],
        ];
    }

    #[DataProvider('englishProvider')]
    public function testEnglishReadsTheWholePhrase(string $common, string $expected): void
    {
        $this->assertSame($expected, new LitCommon()->fullTranslate($common));
    }

    /**
     * The Latin is the Missale Romanum's, as in the API: "De Communi martyrum", not the glued "De Commune Martyrum".
     */
    public function testLatinFollowsTheMissal(): void
    {
        I18n::activate(['la_VA.utf8'], 'la');
        $litCommon = new LitCommon();
        $this->assertSame('De Communi martyrum: pro uno martyre', $litCommon->fullTranslate('Martyrs:For One Martyr'));
        $this->assertSame(
            'De Communi martyrum, vel de Communi pastorum: pro episcopo',
            $litCommon->fullTranslate('Martyrs,Pastors:For a Bishop')
        );
    }

    /**
     * @return array<string, array{string}>
     */
    public static function languageProvider(): array
    {
        $languages = [];
        foreach (glob(dirname(__DIR__) . '/i18n/*', GLOB_ONLYDIR) ?: [] as $folder) {
            $languages[basename($folder)] = [basename($folder)];
        }
        return $languages;
    }

    /**
     * Every catalogue translates every phrase, so no language falls back to the English.
     */
    #[DataProvider('languageProvider')]
    public function testEveryCatalogueTranslatesEveryPhrase(string $language): void
    {
        // No such system locale: activate() falls back to an installed one and reads the catalogue by LANGUAGE.
        I18n::activate(["{$language}_XX.utf8"], $language);
        foreach (self::PHRASES as $phrase) {
            $this->assertNotSame($phrase, _($phrase), "{$language} does not translate \"{$phrase}\"");
        }
    }
}
