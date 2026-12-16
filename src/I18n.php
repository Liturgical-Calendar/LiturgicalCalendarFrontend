<?php

namespace LiturgicalCalendar\Frontend;

class I18n
{
    public string $LOCALE;
    public string $LOCALE_WITH_REGION;
    private const PRIMARY_REGIONS = [
        'en' => 'US',
        'la' => 'VA',
        'es' => 'ES',
        'pt' => 'PT',
        'fr' => 'FR',
        'it' => 'IT',
        'de' => 'DE',
        'nl' => 'NL',
        'sk' => 'SK'
    ];

    public function __construct()
    {

        $cookieLocale = $_COOKIE['currentLocale'] ?? null;
        // The cookie can hold anything, and the locale is written into pages: ignore what is not shaped like one.
        if (is_string($cookieLocale) && preg_match('/^[a-z]{2,3}(?:[_-][a-z0-9]{2,8}){0,3}\z/i', $cookieLocale) === 1) {
            $this->LOCALE = $cookieLocale;
        } elseif (isset($_SERVER['HTTP_ACCEPT_LANGUAGE'])) {
            $acceptedLocale = \Locale::acceptFromHttp($_SERVER['HTTP_ACCEPT_LANGUAGE']);
            $this->LOCALE   = $acceptedLocale !== false ? $acceptedLocale : 'en';
        } else {
            $this->LOCALE = 'en';
        }
        //we only need the two letter ISO code, not the national extension, when setting the text domain...
        if ($this->LOCALE !== 'la' && $this->LOCALE !== 'LA') {
            $LOCALE = \Locale::getPrimaryLanguage($this->LOCALE);
            $REGION = \Locale::getRegion($this->LOCALE);
            if (null === $REGION || empty($REGION)) {
                $REGION                   = self::PRIMARY_REGIONS[$LOCALE] ?? strtoupper($LOCALE);
                $this->LOCALE_WITH_REGION = $LOCALE . '_' . $REGION;
            } else {
                $this->LOCALE_WITH_REGION = $LOCALE . '_' . $REGION;
            }
        } else {
            $LOCALE                   = 'la';
            $REGION                   = 'VA';
            $this->LOCALE_WITH_REGION = 'la_VA';
        }

        $localeArray = [
            $LOCALE . '_' . $REGION . '.utf8',
            $LOCALE . '_' . $REGION . '.UTF-8',
            $LOCALE . '_' . $REGION,
            $LOCALE . '_' . strtoupper($LOCALE) . '.utf8',
            $LOCALE . '_' . strtoupper($LOCALE) . '.UTF-8',
            $LOCALE . '_' . strtoupper($LOCALE),
            $LOCALE . '.utf8',
            $LOCALE . '.UTF-8',
            $LOCALE
        ];
        self::activate($localeArray, $LOCALE);
    }

    /**
     * Selects the language of the gettext translations.
     *
     * gettext only translates while a locale that is installed on the system is active, and no system
     * ships one for Latin. When none of the given locales is installed, any installed one is activated
     * for messages alone, and LANGUAGE tells gettext which catalog to read instead of that locale's own.
     *
     * @param list<string> $locales  System locale names to try, in order of preference.
     * @param string       $language Language code of the catalog, as in the i18n folder.
     */
    public static function activate(array $locales, string $language): void
    {
        // The language ends up in the environment and in the log.
        if (preg_match('/^[a-z]{2,3}\z/', $language) !== 1) {
            $language = 'en';
        }
        // LANGUAGE takes precedence over the locale, so one set earlier in the request must not linger.
        putenv('LANGUAGE');
        if (setlocale(LC_ALL, $locales) === false) {
            $installed = [];
            foreach (self::PRIMARY_REGIONS as $lang => $region) {
                $installed[] = "{$lang}_{$region}.utf8";
                $installed[] = "{$lang}_{$region}.UTF-8";
            }
            if (setlocale(LC_MESSAGES, $installed) === false && $language !== 'en') {
                error_log("No translations for '{$language}': gettext needs an installed UTF-8 locale, such as en_US.UTF-8.");
            }
            putenv("LANGUAGE={$language}");
        }
        bindtextdomain('litcal', 'i18n');
        // Without this the active locale decides the encoding, and may lose letters such as "æ".
        bind_textdomain_codeset('litcal', 'UTF-8');
        textdomain('litcal');
    }
}
