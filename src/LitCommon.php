<?php

namespace LiturgicalCalendar\Frontend;

class LitCommon
{
    public const PROPRIO                = 'Proper';
    public const DEDICATIONIS_ECCLESIAE = 'Dedication of a Church';
    public const BEATAE_MARIAE_VIRGINIS = 'Blessed Virgin Mary';
    public const MARTYRUM               = 'Martyrs';
    public const PASTORUM               = 'Pastors';
    public const DOCTORUM               = 'Doctors';
    public const VIRGINUM               = 'Virgins';
    public const SANCTORUM_ET_SANCTARUM = 'Holy Men and Women';

    /** MARTYRUM */
    public const PRO_UNO_MARTYRE                      = 'For One Martyr';
    public const PRO_PLURIBUS_MARTYRIBUS              = 'For Several Martyrs';
    public const PRO_MISSIONARIIS_MARTYRIBUS          = 'For Missionary Martyrs';
    public const PRO_UNO_MISSIONARIO_MARTYRE          = 'For One Missionary Martyr';
    public const PRO_PLURIBUS_MISSIONARIIS_MARTYRIBUS = 'For Several Missionary Martyrs';
    public const PRO_VIRGINE_MARTYRE                  = 'For a Virgin Martyr';
    public const PRO_SANCTA_MULIERE_MARTYRE           = 'For a Holy Woman Martyr';

    /** PASTORUM */
    public const PRO_PAPA                     = 'For a Pope';
    public const PRO_EPISCOPO                 = 'For a Bishop';
    public const PRO_UNO_PASTORE              = 'For One Pastor';
    public const PRO_PLURIBUS_PASTORIBUS      = 'For Several Pastors';
    public const PRO_FUNDATORIBUS_ECCLESIARUM = 'For Founders of a Church';
    public const PRO_UNO_FUNDATORE            = 'For One Founder';
    public const PRO_PLURIBUS_FUNDATORIBUS    = 'For Several Founders';
    public const PRO_MISSIONARIIS             = 'For Missionaries';

    /** VIRGINUM */
    public const PRO_UNA_VIRGINE         = 'For One Virgin';
    public const PRO_PLURIBUS_VIRGINIBUS = 'For Several Virgins';

    /** SANCTORUM_ET_SANCTARUM */
    public const PRO_PLURIBUS_SANCTIS                        = 'For Several Saints';
    public const PRO_UNO_SANCTO                              = 'For One Saint';
    public const PRO_ABBATE                                  = 'For an Abbot';
    public const PRO_MONACHO                                 = 'For a Monk';
    public const PRO_MONIALI                                 = 'For a Nun';
    public const PRO_RELIGIOSIS                              = 'For Religious';
    public const PRO_IIS_QUI_OPERA_MISERICORDIAE_EXERCUERUNT = 'For Those Who Practiced Works of Mercy';
    public const PRO_EDUCATORIBUS                            = 'For Educators';
    public const PRO_SANCTIS_MULIERIBUS                      = 'For Holy Women';

    /**
     * Masses for Various Needs and Occasions.
     *
     * These are not commons, but the API's `LitCommon` enum
     * (`jsondata/schemas/CommonDef.json`) admits them as values of an event's
     * `common` property, and real source data uses them — the US national
     * calendar's `PrayerUnborn` carries both. They therefore have to be
     * translatable and offered by the editor's Common control just like the
     * commons proper. See issue #526.
     *
     * Upstream these are `LitMassVariousNeeds` cases:
     * `GIVING_THANKS_TO_GOD_FOR_THE_GIFT_OF_HUMAN_LIFE_USA` and
     * `PRO_PACE_ET_IUSTITIA_SERVANDA`.
     */
    public const PRO_DONO_VITAE_HUMANAE_USA = 'For Giving Thanks to God for the Gift of Human Life [USA]';
    public const PRO_PACE_ET_IUSTITIA       = 'For the Preservation of Peace and Justice';

    /**
     * The subset of valid `common` values that are Masses for Various Needs and
     * Occasions rather than commons, and so take no "From the Common of…" glue.
     *
     * @var array<int, string>
     */
    public const VARIOUS_NEEDS = [
        self::PRO_DONO_VITAE_HUMANAE_USA,
        self::PRO_PACE_ET_IUSTITIA
    ];

    /** @var array<string, string> */
    private array $translate;

    /**
     * The labels are in the language gettext was set to by I18n, Latin included.
     */
    public function __construct()
    {
        $this->translate = [
            self::PROPRIO                                     => _('Proper'),
            // A general Common reads as its whole phrase, as in the API's LitCommon::translate().
            self::DEDICATIONIS_ECCLESIAE                      => self::fromTheCommon(self::DEDICATIONIS_ECCLESIAE),
            self::BEATAE_MARIAE_VIRGINIS                      => self::fromTheCommon(self::BEATAE_MARIAE_VIRGINIS),
            self::MARTYRUM                                    => self::fromTheCommon(self::MARTYRUM),
            self::PASTORUM                                    => self::fromTheCommon(self::PASTORUM),
            self::DOCTORUM                                    => self::fromTheCommon(self::DOCTORUM),
            self::VIRGINUM                                    => self::fromTheCommon(self::VIRGINUM),
            self::SANCTORUM_ET_SANCTARUM                      => self::fromTheCommon(self::SANCTORUM_ET_SANCTARUM),

            /**translators: context = from the Common of nn: nn */
            self::PRO_UNO_MARTYRE                             => _('For One Martyr'),
            /**translators: context = from the Common of nn: nn */
            self::PRO_PLURIBUS_MARTYRIBUS                     => _('For Several Martyrs'),
            /**translators: context = from the Common of nn: nn */
            self::PRO_MISSIONARIIS_MARTYRIBUS                 => _('For Missionary Martyrs'),
            /**translators: context = from the Common of nn: nn */
            self::PRO_UNO_MISSIONARIO_MARTYRE                 => _('For One Missionary Martyr'),
            /**translators: context = from the Common of nn: nn */
            self::PRO_PLURIBUS_MISSIONARIIS_MARTYRIBUS        => _('For Several Missionary Martyrs'),
            /**translators: context = from the Common of nn: nn */
            self::PRO_VIRGINE_MARTYRE                         => _('For a Virgin Martyr'),
            /**translators: context = from the Common of nn: nn */
            self::PRO_SANCTA_MULIERE_MARTYRE                  => _('For a Holy Woman Martyr'),
            /**translators: context = from the Common of nn: nn */
            self::PRO_PAPA                                    => _('For a Pope'),
            /**translators: context = from the Common of nn: nn */
            self::PRO_EPISCOPO                                => _('For a Bishop'),
            /**translators: context = from the Common of nn: nn */
            self::PRO_UNO_PASTORE                             => _('For One Pastor'),
            /**translators: context = from the Common of nn: nn */
            self::PRO_PLURIBUS_PASTORIBUS                     => _('For Several Pastors'),
            /**translators: context = from the Common of nn: nn */
            self::PRO_FUNDATORIBUS_ECCLESIARUM                => _('For Founders of a Church'),
            /**translators: context = from the Common of nn: nn */
            self::PRO_UNO_FUNDATORE                           => _('For One Founder'),
            /**translators: context = from the Common of nn: nn */
            self::PRO_PLURIBUS_FUNDATORIBUS                   => _('For Several Founders'),
            /**translators: context = from the Common of nn: nn */
            self::PRO_MISSIONARIIS                            => _('For Missionaries'),
            /**translators: context = from the Common of nn: nn */
            self::PRO_UNA_VIRGINE                             => _('For One Virgin'),
            /**translators: context = from the Common of nn: nn */
            self::PRO_PLURIBUS_VIRGINIBUS                     => _('For Several Virgins'),
            /**translators: context = from the Common of nn: nn */
            self::PRO_PLURIBUS_SANCTIS                        => _('For Several Saints'),
            /**translators: context = from the Common of nn: nn */
            self::PRO_UNO_SANCTO                              => _('For One Saint'),
            /**translators: context = from the Common of nn: nn */
            self::PRO_ABBATE                                  => _('For an Abbot'),
            /**translators: context = from the Common of nn: nn */
            self::PRO_MONACHO                                 => _('For a Monk'),
            /**translators: context = from the Common of nn: nn */
            self::PRO_MONIALI                                 => _('For a Nun'),
            /**translators: context = from the Common of nn: nn */
            self::PRO_RELIGIOSIS                              => pgettext('Common of Holy Men and Women', 'For Religious'),
            /**translators: context = from the Common of nn: nn */
            self::PRO_IIS_QUI_OPERA_MISERICORDIAE_EXERCUERUNT => _('For Those Who Practiced Works of Mercy'),
            /**translators: context = from the Common of nn: nn */
            self::PRO_EDUCATORIBUS                            => _('For Educators'),
            /**translators: context = from the Common of nn: nn */
            self::PRO_SANCTIS_MULIERIBUS                      => _('For Holy Women'),

            /**translators: context = Masses and Prayers for Various Needs and Occasions */
            self::PRO_DONO_VITAE_HUMANAE_USA                  => _('For Giving Thanks to God for the Gift of Human Life [USA]'),
            /**translators: context = Masses and Prayers for Various Needs and Occasions */
            self::PRO_PACE_ET_IUSTITIA                        => _('For the Preservation of Peace and Justice')
        ];
    }

    /** @var array<int, string> */
    public static array $values = [
        'Proper',
        'Dedication of a Church',
        'Blessed Virgin Mary',
        'Martyrs',
        'Pastors',
        'Doctors',
        'Virgins',
        'Holy Men and Women',
        'For One Martyr',
        'For Several Martyrs',
        'For Missionary Martyrs',
        'For One Missionary Martyr',
        'For Several Missionary Martyrs',
        'For a Virgin Martyr',
        'For a Holy Woman Martyr',
        'For a Pope',
        'For a Bishop',
        'For One Pastor',
        'For Several Pastors',
        'For Founders of a Church',
        'For One Founder',
        'For Several Founders',
        'For Missionaries',
        'For One Virgin',
        'For Several Virgins',
        'For Several Saints',
        'For One Saint',
        'For an Abbot',
        'For a Monk',
        'For a Nun',
        'For Religious',
        'For Those Who Practiced Works of Mercy',
        'For Educators',
        'For Holy Women',
        'For Giving Thanks to God for the Gift of Human Life [USA]',
        'For the Preservation of Peace and Justice'
    ];

    public static function isValid(string $value): bool
    {
        return in_array($value, self::$values);
    }

    /**
     * @param array<int, string> $values
     */
    public static function areValid(array $values): bool
    {
        return empty(array_diff($values, self::$values));
    }

    public function i18n(string $value): string
    {
        if (self::isValid($value)) {
            return $this->translate[$value];
        }
        return $value;
    }

    /**
     * "From the Common of …" as one phrase, so each language words it as it must: no glue words between
     * "From the Common" and the Common's name, and none left untranslated. The msgids are the API's.
     *
     * @param string $general One of the seven general Commons.
     */
    public static function fromTheCommon(string $general): string
    {
        return match ($general) {
            /**translators: the heading of a Common in the Roman Missal; Latin: "De Communi dedicationis ecclesiæ" */
            self::DEDICATIONIS_ECCLESIAE => _('From the Common of the Dedication of a Church'),
            /**translators: the heading of a Common in the Roman Missal; Latin: "De Communi beatæ Mariæ Virginis" */
            self::BEATAE_MARIAE_VIRGINIS => _('From the Common of the Blessed Virgin Mary'),
            /**translators: the heading of a Common in the Roman Missal; Latin: "De Communi martyrum" */
            self::MARTYRUM               => _('From the Common of Martyrs'),
            /**translators: the heading of a Common in the Roman Missal; Latin: "De Communi pastorum" */
            self::PASTORUM               => _('From the Common of Pastors'),
            /**translators: the heading of a Common in the Roman Missal; Latin: "De Communi doctorum Ecclesiæ" */
            self::DOCTORUM               => _('From the Common of Doctors of the Church'),
            /**translators: the heading of a Common in the Roman Missal; Latin: "De Communi virginum" */
            self::VIRGINUM               => _('From the Common of Virgins'),
            /**translators: the heading of a Common in the Roman Missal; Latin: "De Communi sanctorum" */
            self::SANCTORUM_ET_SANCTARUM => _('From the Common of Holy Men and Women'),
            default                      => throw new \InvalidArgumentException("'{$general}' is not a general Common."),
        };
    }

    /**
     * The same phrase for a second, alternative Common: "or from the Common of …".
     *
     * @param string $general One of the seven general Commons.
     */
    public static function orFromTheCommon(string $general): string
    {
        return match ($general) {
            /**translators: an alternative Common, after a first one; Latin: "vel de Communi dedicationis ecclesiæ" */
            self::DEDICATIONIS_ECCLESIAE => _('or from the Common of the Dedication of a Church'),
            /**translators: an alternative Common, after a first one; Latin: "vel de Communi beatæ Mariæ Virginis" */
            self::BEATAE_MARIAE_VIRGINIS => _('or from the Common of the Blessed Virgin Mary'),
            /**translators: an alternative Common, after a first one; Latin: "vel de Communi martyrum" */
            self::MARTYRUM               => _('or from the Common of Martyrs'),
            /**translators: an alternative Common, after a first one; Latin: "vel de Communi pastorum" */
            self::PASTORUM               => _('or from the Common of Pastors'),
            /**translators: an alternative Common, after a first one; Latin: "vel de Communi doctorum Ecclesiæ" */
            self::DOCTORUM               => _('or from the Common of Doctors of the Church'),
            /**translators: an alternative Common, after a first one; Latin: "vel de Communi virginum" */
            self::VIRGINUM               => _('or from the Common of Virgins'),
            /**translators: an alternative Common, after a first one; Latin: "vel de Communi sanctorum" */
            self::SANCTORUM_ET_SANCTARUM => _('or from the Common of Holy Men and Women'),
            default                      => throw new \InvalidArgumentException("'{$general}' is not a general Common."),
        };
    }

    /**
     * Function C
     * Returns a translated human readable string of the Common or the Proper
     */
    public function fullTranslate(string $common = ''): string
    {
        if ($common !== '') {
            if ($common === LitCommon::PROPRIO) {
                $common = $this->i18n($common);
            } else {
                $phrases = [];
                foreach (explode(',', $common) as $i => $txt) {
                    if (in_array($txt, self::VARIOUS_NEEDS, true)) {
                        // A Mass for Various Needs and Occasions, not a common: it takes no "From the Common of…".
                        $phrases[] = $this->i18n($txt);
                        continue;
                    }
                    [$commonGeneral, $commonSpecific] = array_pad(explode(':', $txt, 2), 2, '');
                    if (!self::isValid($commonGeneral) || in_array($commonGeneral, self::VARIOUS_NEEDS, true)) {
                        $phrases[] = $txt;
                        continue;
                    }
                    $phrase = 0 === $i ? self::fromTheCommon($commonGeneral) : self::orFromTheCommon($commonGeneral);
                    if ($commonSpecific !== '') {
                        $phrase .= ': ' . $this->i18n($commonSpecific);
                    }
                    $phrases[] = $phrase;
                }
                /**translators: between two alternative Commons, before "or from the Common of …"; a comma in the Roman Missal */
                $common = implode(pgettext('separator before an alternative Common', ', '), $phrases);
            }
        }
        return $common;
    }
}
