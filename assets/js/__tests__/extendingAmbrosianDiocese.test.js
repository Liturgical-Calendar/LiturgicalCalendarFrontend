/**
 * The diocesan form opens an Ambrosian diocese from the navigator's deep link
 * (`?choice=diocesan&calendar={id}&rite=ambrosian`): it reads and writes the calendar on the
 * Ambrosian path, offers the calendar's own locales (Latin included, which ICU has no `la_VA` for),
 * keeps the rite in the breadcrumb, and never offers to create one.
 *
 * The real module is loaded once in jsdom against a fixture with the ids extending.php renders, as
 * in extendingDiocesanPatronRows.test.js. Each test puts a fresh page in place and follows a deep
 * link through `openDeepLink()`, which the page runs on load.
 */

import { describe, it, expect, vi, beforeAll, beforeEach, afterEach, onTestFinished } from 'vitest';

vi.hoisted(() => {
    globalThis.EventsUrl       = 'http://localhost:8000/events';
    globalThis.MissalsUrl      = 'http://localhost:8000/missals';
    globalThis.RegionalDataUrl = 'http://localhost:8000/data';
    // The General Roman Calendar's catalog, which an Ambrosian diocese must never offer.
    globalThis.LiturgicalEventCollection = [{ event_key: 'StAgnes', name: 'Saint Agnes, Virgin and Martyr', grade: 3, color: ['red'], common: [] }];
    // From common.js, which the page loads first: FormControls builds the rows a load lacks with it
    // (Lugano's SanLuigiGuanella is row 6 of the solemnities, which the fixture has three of).
    String.prototype.formatUnicorn ??= function (args) {
        let str = this.toString();
        for (const key in args) {
            str = str.replace(new RegExp('\\{' + key + '\\}', 'gi'), args[key]);
        }
        return str;
    };
});

const DATA = 'http://localhost:8000/data';
const ROMAN_ID = 'bresci_it';
const ROMAN_NAME = 'Diocesi di Brescia';
const MILANO_NAME = 'Arcidiocesi di Milano';
const BERGAMO_NAME = 'Diocesi di Bergamo';
const PROTASE_IT = 'Ss. Protaso e Gervaso, martiri';
const FRANCIS_IT = 'S. Francesco d\'Assisi';
/** Lugano's names in la_VA: every celebration of its calendar has one in each of its locales. */
const LUGANO_LA_VA = {
    BeatoManfredoSettala: 'Beati Manfredi Settala, presbyteri',
    StsProtaseGervase:    'Sanctorum Protasii et Gervasii, martyrum',
    StFrancisOfAssisi:    'Sancti Francisci Assisiensis',
    SanLuigiGuanella:     'Sancti Aloisii Guanella, presbyteri'
};

const MONTHS = Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('');

const ROW = `
    <div class="row">
        <div class="form-group"><input type="text" class="litEvent litEventName" data-valuewas=""></div>
        <input type="number" class="litEvent litEventDay" min="1" max="31" value="1">
        <select class="litEvent litEventMonth">${MONTHS}</select>
        <select class="litEvent litEventCommon" multiple></select>
        <select class="litEvent litEventColor" multiple></select>
        <input type="number" class="litEvent litEventSinceYear" min="1582" max="9999" value="1970">
        <input type="number" class="litEvent litEventUntilYear" min="1970" max="9999">
    </div>`;

const CAROUSEL_ITEM = id => `<div class="carousel-item" id="${id}"><div class="card-body"><form>${ROW}${ROW}${ROW}</form></div></div>`;

/** As extending.php renders it: the nations with a national calendar (Italy, not Switzerland). */
const FIXTURE_HTML = `
    <div id="overlay" class="hidden"></div>
    <nav aria-label="breadcrumb" id="particularCalendarsBreadcrumb"></nav>
    <select id="diocesanCalendarNationalDependency"><option value=""></option><option value="IT">Italy</option></select>
    <input type="text" id="diocesanCalendarDioceseName" list="DiocesesList" value="" disabled>
    <small id="diocesanCalendarDioceseNameHelp">Select a national calendar first</small>
    <span id="diocesanCalendarRiteBadge" class="badge text-bg-info" hidden>Ambrosian rite</span>
    <datalist id="DiocesesList"><option value=""></option></datalist>

    <ul id="diocesanCalendarDefinitionCardLinks" class="diocesan-disabled"><li></li><li></li><li></li><li></li><li></li><li></li></ul>
    <div id="carouselExampleIndicators" class="carousel diocesan-disabled">
        ${CAROUSEL_ITEM('carouselItemSolemnities')}${CAROUSEL_ITEM('carouselItemFeasts')}
        ${CAROUSEL_ITEM('carouselItemMemorials')}${CAROUSEL_ITEM('carouselItemOptionalMemorials')}
    </div>
    <div id="diocesanPatronCelebrations" class="container my-4" hidden></div>
    <div id="diocesanPropertyRows" class="container my-4" hidden></div>
    <div id="diocesanOverridesContainer" class="diocesan-disabled"></div>

    <input type="text" id="diocesanCalendarGroup" value="" disabled>
    <select class="form-select currentLocalizationChoices" id="currentLocalizationDiocesan" disabled></select>
    <select class="calendarLocales" id="diocesanCalendarLocales" multiple disabled></select>
    <select id="diocesanCalendarTimezone" disabled><option value=""></option></select>
    <form id="diocesanOverridesForm">
        <select id="diocesanCalendarOverrideEpiphany"><option value="" selected></option></select>
        <select id="diocesanCalendarOverrideAscension"><option value="" selected></option></select>
        <select id="diocesanCalendarOverrideCorpusChristi"><option value="" selected></option></select>
        <select id="diocesanCalendarOverrideAssumption"><option value="" selected></option></select>
        <select id="diocesanCalendarOverrideAllSaints"><option value="" selected></option></select>
        <select id="diocesanCalendarOverrideChrismMass"><option value="" selected></option></select>
    </form>
    <button type="button" id="saveDiocesanCalendar_btn" disabled>Save</button>
    <button type="button" id="removeExistingDiocesanDataBtn" disabled>Remove</button>
    <datalist id="existingLiturgicalEventsList"></datalist>
    <datalist id="diocesanPatronCandidatesList"></datalist>
    <datalist id="diocesanPropertyCandidatesList"></datalist>

    <div class="modal fade" id="diocesanPropertyPrompt" tabindex="-1" role="dialog">
        <div class="modal-body"><form class="row needs-validation" novalidate>
            <div class="form-group col-12">
                <label for="diocesanPropertyCelebration" class="fw-bold">Choose a celebration to change</label>
                <input list="diocesanPropertyCandidatesList" class="form-control" id="diocesanPropertyCelebration" required>
            </div>
            <div class="form-group col-md-6">
                <label for="diocesanPropertyToChange" class="fw-bold">Property</label>
                <select class="form-select" id="diocesanPropertyToChange">
                    <option value="grade">Grade</option><option value="common">Common (or Proper)</option><option value="name">Name</option>
                </select>
            </div>
        </form></div>
        <div class="modal-footer">
            <button type="button" id="diocesanPropertyPromptAdd" class="btn btn-primary" disabled>Add a change</button>
        </div>
    </div>

    <div class="modal fade actionPromptModal" id="makePatronActionPrompt" tabindex="-1" role="dialog">
        <div class="modal-body"><form class="row needs-validation" novalidate>
            <div class="form-group col col-md-10">
                <label for="existingLiturgicalEventName_0" class="fw-bold">Designate a patron</label>
                <input list="existingLiturgicalEventsList" class="form-control existingLiturgicalEventName" id="existingLiturgicalEventName_0">
            </div>
        </form></div>
        <div class="modal-footer">
            <button type="button" id="designatePatronButton" class="btn btn-primary actionPromptButton" disabled>Designate patron</button>
        </div>
    </div>
`;

const TZDATA = [
    { name: 'Europe/Zurich', alternativeName: 'Central European Time', mainCities: ['Zurich'], abbreviation: 'CET', countryCode: 'CH' },
    { name: 'Europe/Rome', alternativeName: 'Central European Time', mainCities: ['Rome'], abbreviation: 'CET', countryCode: 'IT' }
];

/** Lugano's calendar as the API serves it in it_IT: two dated rows and five `setProperty` rows, each named. */
const luganoRows = () => [
    {
        liturgical_event: { event_key: 'BeatoManfredoSettala', name: 'B. Manfredo Settala, presbitero', color: ['white'], grade: 3, common: ['Proper'], day: 27, month: 1 },
        metadata:         { since_year: 2024, form_rownum: 0 }
    },
    { liturgical_event: { event_key: 'StsProtaseGervase', name: PROTASE_IT, grade: 3 }, metadata: { action: 'setProperty', property: 'grade', since_year: 2024, form_rownum: 1, reason: 'Kept as a memorial in the Ambrosian rite.' } },
    { liturgical_event: { event_key: 'StsProtaseGervase', name: PROTASE_IT, common: ['Proper'] }, metadata: { action: 'setProperty', property: 'common', since_year: 2024, form_rownum: 2 } },
    { liturgical_event: { event_key: 'StFrancisOfAssisi', name: FRANCIS_IT, grade: 3 }, metadata: { action: 'setProperty', property: 'grade', since_year: 2024, form_rownum: 3, reason: 'Kept as a memorial in the Ambrosian rite.' } },
    { liturgical_event: { event_key: 'StFrancisOfAssisi', name: FRANCIS_IT, common: ['Proper'] }, metadata: { action: 'setProperty', property: 'common', since_year: 2024, form_rownum: 4 } },
    { liturgical_event: { event_key: 'StFrancisOfAssisi', name: FRANCIS_IT }, metadata: { action: 'setProperty', property: 'name', since_year: 2024, form_rownum: 5 } },
    {
        liturgical_event: { event_key: 'SanLuigiGuanella', name: 'S. Luigi Guanella, presbitero', color: ['white'], grade: 6, common: ['Proper'], day: 24, month: 10 },
        metadata:         { since_year: 2024, form_rownum: 6 }
    }
];

/** Milan's calendar, cut to two dated rows (no `setProperty` rows). */
const milanoRows = () => [
    {
        liturgical_event: { event_key: 'BeatoManfredoSettala', name: 'B. Manfredo Settala, presbitero', color: ['white'], grade: 3, common: ['Proper'], day: 27, month: 1 },
        metadata:         { since_year: 2024, form_rownum: 0 }
    },
    {
        liturgical_event: { event_key: 'SanPietroDaVerona', name: 'S. Pietro da Verona, martire', color: ['red'], grade: 3, common: ['Proper'], day: 6, month: 4 },
        metadata:         { since_year: 2024, form_rownum: 1 }
    }
];

/**
 * Bergamo's names, by locale: a celebration of the General Roman Calendar whose grade and common
 * the diocese changes (two `setProperty` rows), and two dated rows of its own.
 */
const BERGAMO_NAMES = {
    it_IT: {
        StsProtaseGervase:     PROTASE_IT,
        SanGiovanniXXIII:      'S. Giovanni XXIII, papa',
        SanGaudenzioDiBrescia: 'S. Gaudenzio di Brescia, vescovo'
    },
    la_VA: {
        StsProtaseGervase:     'Sanctorum Protasii et Gervasii, martyrum',
        SanGiovanniXXIII:      'Sancti Ioannis XXIII, papae',
        SanGaudenzioDiBrescia: 'Sancti Gaudentii Brixiensis, episcopi'
    }
};

/** Bergamo's calendar as the API serves it in `locale`: every row named in it. */
const bergamoRows = locale => [
    { liturgical_event: { event_key: 'StsProtaseGervase', grade: 3 }, metadata: { action: 'setProperty', property: 'grade', since_year: 2024, form_rownum: 0, reason: 'Kept as a memorial in the Ambrosian rite.' } },
    { liturgical_event: { event_key: 'StsProtaseGervase', common: ['Proper'] }, metadata: { action: 'setProperty', property: 'common', since_year: 2024, form_rownum: 1 } },
    {
        liturgical_event: { event_key: 'SanGiovanniXXIII', color: ['white'], grade: 3, common: ['Proper'], day: 11, month: 10 },
        metadata:         { since_year: 2024, form_rownum: 2 }
    },
    {
        liturgical_event: { event_key: 'SanGaudenzioDiBrescia', color: ['white'], grade: 3, common: ['Proper'], day: 25, month: 10 },
        metadata:         { since_year: 2024, form_rownum: 3 }
    }
].map(row => ({ ...row, liturgical_event: { ...row.liturgical_event, name: BERGAMO_NAMES[locale][row.liturgical_event.event_key] } }));

const MILANO_LA_VA = {
    BeatoManfredoSettala: 'Beati Manfredi Settala, presbyteri',
    SanPietroDaVerona:    'Sancti Petri Veronensis, martyris'
};

const ambrosianMetadata = (nation, id, name, timezone) => ({
    nation, diocese_id: id, diocese_name: name, locales: ['it_IT', 'la_VA'], timezone, rite: 'ambrosian'
});

const romanRows = () => [{
    liturgical_event: { event_key: 'StAngelaMerici', name: 'Sant\'Angela Merici', color: ['white'], grade: 4, common: ['Proper'], day: 27, month: 1 },
    metadata:         { since_year: 1970, form_rownum: 0 }
}];

/**
 * Every events catalog path the page has asked for since the module loaded: the page keeps a
 * catalog it has once for good, so a test after the first open of a calendar sees no request.
 */
const eventsGetsEver = [];
/** Every request the page sent, and the bodies of its writes. */
let requests;
let writes;
/** Whether the API answers 404 to the next calendar GET. */
let goneNextCalendarGet;
/** Rows added to Lugano's calendar as served. */
let extraLuganoRows;
/** Whether `/events/ambrosian` answers 500. */
let ambrosianEventsFail;
/** Rows added to Milan's calendar as served. */
let extraMilanoRows;
/** The answer to the next DELETE, when not the default applied one. */
let nextDeleteAnswer;
/** Answers for the next PATCH/PUT writes, in order; the default answer once they run out. */
let nextSaveAnswers = [];
/** Lugano's la_VA names, as `/ambrosian/diocese/lugano_ch/la_VA` serves them. */
let luganoLaVa;
/** Rows added to Brescia's (Roman) calendar as served. */
let extraRomanRows;
/** Whether Lugano's la_VA names wait for releaseLuganoLatin() before they are served. */
let holdLuganoLatin;
let releaseLuganoLatin;

/** Lugano's events catalog, `/events/ambrosian/diocese/lugano_ch`: its own celebrations. */
const LUGANO_EVENTS = [
    { event_key: 'BeatoManfredoSettala', name: 'B. Manfredo Settala, presbitero', grade: 3 },
    { event_key: 'SanLuigiGuanella', name: 'S. Luigi Guanella, presbitero', grade: 6 }
];

/**
 * The Ambrosian sanctorale, `/events/ambrosian`, as the page reads it once for good: with a
 * celebration Lugano changes (StsProtaseGervase), one it keeps as a dated row of its own, and one
 * of a grade the property editor does not offer (DedicationMilanCathedral, a feast of the Lord).
 */
const AMBROSIAN_EVENTS = [
    { event_key: 'StCharlesBorromeo', name: 'S. Carlo Borromeo, vescovo', grade: 6, common: ['Proper'] },
    { event_key: 'StAmbrose', name: 'S. Ambrogio, vescovo e dottore della Chiesa', grade: 6 },
    { event_key: 'StsProtaseGervase', name: PROTASE_IT, grade: 2, common: ['Martyrs'] },
    { event_key: 'BeatoManfredoSettala', name: 'B. Manfredo Settala, presbitero', grade: 2 },
    { event_key: 'StFrancisOfAssisi', name: FRANCIS_IT, grade: 3 },
    { event_key: 'DedicationMilanCathedral', name: 'Dedicazione del Duomo di Milano', grade: 5 }
];

const DEDICATION_LA = 'Dedicatio Ecclesiae Cathedralis Mediolanensis';

/** The Ambrosian sanctorale in a language: in Latin, S. Carlo Borromeo has no name, and the Dedication a Latin one. */
const LATIN_EVENT_NAMES = { DedicationMilanCathedral: DEDICATION_LA };
const ambrosianEventsIn = language => (language === 'la-VA'
    ? AMBROSIAN_EVENTS.map(({ name, ...event }) => (event.event_key === 'StCharlesBorromeo'
        ? event
        : { ...event, name: LATIN_EVENT_NAMES[event.event_key] ?? name }))
    : AMBROSIAN_EVENTS);

const okJson = body => ({ ok: true, status: 200, statusText: 'OK', json: async () => body });

const serveCalendar = body => request => {
    if (goneNextCalendarGet) {
        goneNextCalendarGet = false;
        return { ok: false, status: 404, statusText: 'Not Found', url: request.url, json: async () => ({}) };
    }
    return okJson(body(request));
};

/** The GET routes, by the end of the path; the first match answers. */
const GET_ROUTES = [
    ['/ambrosian/diocese/lugano_ch/la_VA', () => (holdLuganoLatin
        ? new Promise(resolve => { releaseLuganoLatin = () => resolve(okJson(luganoLaVa)); })
        : okJson(luganoLaVa))],
    ['/events/ambrosian/diocese/lugano_ch', () => okJson({ litcal_events: LUGANO_EVENTS })],
    ['/events/ambrosian', request => (ambrosianEventsFail
        ? { ok: false, status: 500, statusText: 'Internal Server Error', url: request.url, json: async () => ({}) }
        : okJson({ litcal_events: ambrosianEventsIn(request.headers.get('Accept-Language')) }))],
    ['/ambrosian/diocese/lugano_ch', serveCalendar(() => ({ litcal: [...luganoRows(), ...extraLuganoRows], metadata: ambrosianMetadata('CH', 'lugano_ch', 'Lugano', 'Europe/Zurich') }))],
    ['/ambrosian/diocese/milano_it/la_VA', () => okJson(MILANO_LA_VA)],
    ['/events/ambrosian/diocese/bergam_it', () => okJson({ litcal_events: [] })],
    ['/ambrosian/diocese/bergam_it/la_VA', () => okJson(BERGAMO_NAMES.la_VA)],
    ['/ambrosian/diocese/bergam_it/it_IT', () => okJson(BERGAMO_NAMES.it_IT)],
    ['/ambrosian/diocese/bergam_it', serveCalendar(request => ({
        litcal:   bergamoRows(request.headers.get('Accept-Language') === 'la-VA' ? 'la_VA' : 'it_IT'),
        metadata: ambrosianMetadata('IT', 'bergam_it', BERGAMO_NAME, 'Europe/Rome')
    }))],
    ['/ambrosian/diocese/milano_it', serveCalendar(() => ({ litcal: [...milanoRows(), ...extraMilanoRows], metadata: ambrosianMetadata('IT', 'milano_it', MILANO_NAME, 'Europe/Rome') }))],
    [`/data/diocese/${ROMAN_ID}`, serveCalendar(() => ({ litcal: [...romanRows(), ...extraRomanRows], metadata: { diocese_id: ROMAN_ID, locales: ['it_IT'] } }))]
];

const serveRequest = async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    requests.push({ method: request.method, url: request.url });
    if (request.method === 'GET' && new URL(request.url).pathname.startsWith('/events')) {
        eventsGetsEver.push(new URL(request.url).pathname);
    }
    if (request.method !== 'GET') {
        const text = await request.text();
        writes.push({ method: request.method, url: request.url, body: text ? JSON.parse(text) : null });
        if (request.method === 'DELETE' && Array.isArray(nextDeleteAnswer) && nextDeleteAnswer.length > 0) {
            return nextDeleteAnswer.shift();
        }
        if (request.method === 'DELETE' && nextDeleteAnswer && !Array.isArray(nextDeleteAnswer)) {
            const answer = nextDeleteAnswer;
            nextDeleteAnswer = null;
            return answer;
        }
        if (request.method !== 'DELETE' && nextSaveAnswers.length > 0) {
            return nextSaveAnswers.shift();
        }
        return okJson({ success: 'done', disposition: 'applied', data: {} });
    }
    if (request.url.includes('raw-time-zones')) {
        return okJson(TZDATA);
    }
    const { pathname } = new URL(request.url);
    const route = GET_ROUTES.find(([suffix]) => pathname.endsWith(suffix));
    if (route) {
        return route[1](request);
    }
    // Any other GET, the events catalogs included, answers an empty catalog.
    return okJson(pathname.startsWith('/events') ? { litcal_events: [] } : {});
};

function installGlobals() {
    document.body.innerHTML = FIXTURE_HTML;
    globalThis.LitCalMetadata = {
        diocesan_calendars:      [
            { calendar_id: 'lugano_ch', nation: 'CH', diocese_name: 'Lugano', locales: ['it_IT', 'la_VA'], timezone: 'Europe/Zurich', rite: 'ambrosian' },
            { calendar_id: 'milano_it', nation: 'IT', diocese: MILANO_NAME, locales: ['it_IT', 'la_VA'], timezone: 'Europe/Rome', rite: 'ambrosian' },
            { calendar_id: 'bergam_it', nation: 'IT', diocese: BERGAMO_NAME, locales: ['it_IT', 'la_VA'], timezone: 'Europe/Rome', rite: 'ambrosian' },
            { calendar_id: ROMAN_ID, nation: 'IT', diocese: ROMAN_NAME, locales: ['it_IT'], timezone: 'Europe/Rome' }
        ],
        diocesan_calendars_keys: ['lugano_ch', 'milano_it', 'bergam_it', ROMAN_ID],
        national_calendars:      [{ calendar_id: 'IT', dioceses: [ROMAN_ID], locales: ['it_IT'] }],
        national_calendars_keys: ['IT'],
        wider_regions:           [],
        wider_regions_keys:      []
    };
    globalThis.Messages = {
        LOCALE:                        'en_US',
        LOCALE_WITH_REGION:            'en_US',
        AvailableLocales:              { en: 'English', it: 'Italian' },
        // ICU has no la_VA, so the list of locales with a region lacks it.
        AvailableLocalesWithRegion:    { it_IT: 'Italian (Italy)', en_US: 'English (United States)' },
        CountriesWithCatholicDioceses: { IT: 'Italy', CH: 'Switzerland' },
        DiocesesList:                  [
            { country_iso: 'CH', dioceses: [{ diocese_id: 'lugano_ch', diocese_name: 'Lugano', province: 'Lugano' }] },
            // Bergamo is mostly of the Roman rite: its Roman calendar can be created or opened too.
            { country_iso: 'IT', dioceses: [
                { diocese_id: ROMAN_ID, diocese_name: ROMAN_NAME, province: 'Milano' },
                { diocese_id: 'bergam_it', diocese_name: BERGAMO_NAME, province: 'Milano' }
            ] }
        ],
        Success:                       'Success',
        Error:                         'Error',
        Warning:                       'Warning',
        'Pending Review':              'Pending review',
        'Wider region translations saved': 'Translations saved for %s',
        'Calendar not found':          'Calendar not found',
        'Save not resumed':            'The save of calendar \'%1$s\' was not resumed: another calendar has been chosen since it was asked for.',
        'Delete not resumed':          'Calendar \'%1$s\' was not deleted: another calendar has been chosen since the deletion was confirmed.',
        'Ambrosian rite':              'Ambrosian rite',
        'Navigator - ambrosian':       'Ambrosian rite',
        'Breadcrumb - Particular Calendars': 'Particular Calendars',
        'Diocesan calendar deleted':   'Diocesan Calendar \'%s\' was deleted successfully',
        'Patronal celebrations':       'Patronal celebrations',
        'Patronal celebrations help':  'Kept from the General Roman Calendar or the nation.',
        'Patronal celebrations help ambrosian': 'Kept from the Ambrosian rite.',
        'Event key already in calendar': 'This celebration is already in the calendar of the diocese.',
        'Add patronal celebration':    'Add patronal celebration',
        'Title in %1$s':               'Title in %1$s',
        'Add at least one liturgical event before saving': 'Add at least one liturgical event before saving.',
        'Calendar not loaded in this language': 'The calendar could not be loaded in this language.',
        'Loading celebrations':        'Loading the celebrations…',
        'Patron candidates national unavailable':  'The celebrations of the nation could not be loaded.',
        'Patron candidates ambrosian unavailable': 'The celebrations of the Ambrosian rite could not be loaded.',
        'Choose a patron celebration': 'Choose a patron celebration',
        'Choose an Ambrosian patron celebration': 'Choose a celebration of the Ambrosian rite',
        Celebration:                   'Celebration',
        Name:                          'Name',
        Grade:                         'Grade',
        Since:                         'Since',
        Until:                         'Until',
        'Common (or Proper)':          'Common (or Proper)',
        'Diocesan property':           'Property',
        'Diocesan property value':     'Value',
        'Diocesan property changes':   'Changes to existing celebrations',
        'Diocesan property changes help': 'Change the grade, common or name of a celebration the calendar already has.',
        'Add a property change':       'Add a change',
        'Remove property change (property)': 'Remove this change to %1$s (%2$s)',
        'Property name kept elsewhere': 'The patronal or dated celebration names it.',
        'Property since year invalid': 'Enter a year from 1970 to 9999.',
        'Property until year invalid': 'Leave empty, or enter a year after the start year, up to 9999.',
        'Property common required':    'Choose at least one common.',
        'Property title required':     'Enter a name in this language.',
        'Property change overlaps':    'Another change to this property covers some of these years.',
        'Property changes invalid':    'Correct the changes to existing celebrations marked in red before saving.',
        'Choose a celebration to change': 'Choose a celebration to change',
        'Patron celebration not in list': 'Choose a celebration from the list.',
        'Event key has property changes': 'The diocese already changes this celebration.',
        'Event key is a patron celebration': 'Already a patronal celebration of the diocese.',
        'Property candidates ambrosian unavailable': 'The celebrations of the Ambrosian rite could not be loaded: no change can be added now.',
        GradeNames:                    { 2: 'Optional memorial', 3: 'Memorial', 4: 'Feast', 6: 'SOLEMNITY' },
        commonsTemplate:               '<div class="form-group col-sm-{colWidth}"><select class="litEvent litEventCommon" id="onTheFly{uniqid}Common" multiple><option value="Proper">Proprio</option><option value="Martyrs">Comune dei martiri</option></select></div>',
        writeSubmitted:                'Submitted for review as batch %s.',
        writeApproved:                 'Approved as batch %s, queued for publication.',
        writeSuperseded:               'Folded in: %s',
        writeUnknown:                  'Unrecognized outcome (%s).'
    };
    globalThis.toastr = { options: {}, success: vi.fn(), info: vi.fn(), warning: vi.fn(() => ({ attr: vi.fn() })), error: vi.fn() };
    globalThis.Auth = { isAuthenticated: () => true, refreshToken: vi.fn() };
    globalThis.bootstrap = {
        Carousel: class { static getInstance() { return { to() {} }; } },
        Modal:    { getInstance: () => ({ show() {}, hide() {}, toggle() {} }), getOrCreateInstance: () => ({ show() {}, hide() {} }) }
    };
    globalThis.alert = vi.fn();
    // bootstrap-multiselect selects the diocese's locales in #diocesanCalendarLocales.
    const jqStub = target => {
        const el = typeof target === 'string' ? document.querySelector(target) : target;
        const chain = {
            multiselect: (command, values) => {
                if (el instanceof HTMLSelectElement && command === 'deselectAll') {
                    [...el.options].forEach(option => { option.selected = false; });
                }
                if (el instanceof HTMLSelectElement && command === 'select') {
                    const wanted = [values].flat();
                    [...el.options].forEach(option => { option.selected ||= wanted.includes(option.value); });
                }
                return chain;
            },
            prop: () => chain,
            val:  () => chain
        };
        return chain;
    };
    globalThis.$ = jqStub;
    globalThis.jQuery = jqStub;

    requests = [];
    writes = [];
    goneNextCalendarGet = false;
    extraLuganoRows = [];
    ambrosianEventsFail = false;
    extraMilanoRows = [];
    nextDeleteAnswer = null;
    luganoLaVa = { ...LUGANO_LA_VA };
    extraRomanRows = [];
    holdLuganoLatin = false;
    releaseLuganoLatin = null;
    globalThis.fetch = vi.fn(serveRequest);
}

const settle = async (turns = 8) => {
    for (let i = 0; i < turns; i++) {
        await new Promise(resolve => setTimeout(resolve, 0));
    }
};

const ROMAN_PALETTE = ['white', 'red', 'purple', 'green', 'rose'];
const AMBROSIAN_PALETTE = ['white', 'red', 'green', 'morello', 'black'];

/** The option values of every colour select in the carousel. */
const carouselColorOptions = () => Array.from(
    document.querySelectorAll('#carouselExampleIndicators .litEventColor'),
    select => Array.from(select.options, ({ value }) => value)
);

/** The URLs of the /data GETs, without the query string. */
const dataGets = () => requests
    .filter(({ method, url }) => method === 'GET' && url.startsWith(DATA))
    .map(({ url }) => url.split('?')[0]);

const click = async id => {
    document.getElementById(id).dispatchEvent(new Event('click', { bubbles: true }));
    await settle();
};

const toastedErrors = () => toastr.error.mock.calls.map(([message]) => message);

let openDeepLink;
let reportLocaleOutcomes;
let sanitizeProxiedAPI;

const follow = async search => {
    openDeepLink(search);
    await settle();
};

beforeAll(async () => {
    window.history.replaceState({}, '', '/extending.php?choice=diocesan');
    installGlobals();
    ({ openDeepLink, sanitizeProxiedAPI, reportLocaleOutcomes } = await import('../extending.js'));
    await settle();
});

beforeEach(() => {
    vi.clearAllMocks();
    installGlobals();
});

describe('extending.js — an Ambrosian diocese in the diocesan form', () => {
    it('opens lugano_ch from ?choice=diocesan&calendar=lugano_ch&rite=ambrosian', async () => {
        await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');

        expect(dataGets()[0]).toBe(`${DATA}/ambrosian/diocese/lugano_ch`);
        const nation = document.getElementById('diocesanCalendarNationalDependency');
        const diocese = document.getElementById('diocesanCalendarDioceseName');
        expect(nation.value).toBe('CH');
        expect(diocese.value).toBe('Lugano');
        expect(nation.disabled).toBe(true);
        expect(diocese.disabled).toBe(true);
        const badge = document.getElementById('diocesanCalendarRiteBadge');
        expect(badge.hidden).toBe(false);
        expect(badge.textContent.trim()).toBe('Ambrosian rite');
    });

    it('offers the calendar\'s own locales, Latin included', async () => {
        await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');

        const locales = document.getElementById('diocesanCalendarLocales');
        expect(Array.from(locales.selectedOptions, ({ value }) => value)).toEqual(['it_IT', 'la_VA']);
        const choices = [...document.querySelector('.currentLocalizationChoices').options];
        expect(choices.map(({ value }) => value)).toEqual(['it_IT', 'la_VA']);
        const latin = choices.find(({ value }) => value === 'la_VA').textContent.trim();
        expect(latin).not.toBe('');
        expect(latin).not.toBe('undefined');
    });

    it('keeps la_VA among the current-locale choices when the locales change', async () => {
        await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');

        const locales = document.getElementById('diocesanCalendarLocales');
        const italian = [...locales.options].find(({ value }) => value === 'it_IT');
        // As bootstrap-multiselect does: it changes the option's selection, then dispatches `change`.
        for (const selected of [false, true]) {
            italian.selected = selected;
            locales.dispatchEvent(new Event('change', { bubbles: true }));
            await settle();
        }

        const choices = [...document.querySelector('.currentLocalizationChoices').options];
        expect(choices.map(({ value }) => value)).toEqual(['it_IT', 'la_VA']);
        const latin = choices.find(({ value }) => value === 'la_VA').textContent.trim();
        expect(latin).not.toBe('');
        expect(latin).not.toBe('undefined');
        expect(latin).not.toBe('la_VA');
    });

    it('keeps la_VA in the saved metadata', async () => {
        await follow('?choice=diocesan&calendar=milano_it&rite=ambrosian');
        await click('saveDiocesanCalendar_btn');

        expect(writes).toHaveLength(1);
        const [{ method, url, body }] = writes;
        expect(method).toBe('PATCH');
        expect(url.split('?')[0]).toBe(`${DATA}/ambrosian/diocese/milano_it`);
        expect(body.metadata.locales).toEqual(['it_IT', 'la_VA']);
        expect(body.metadata.rite).toBe('ambrosian');
        expect(Object.keys(body.i18n).sort()).toEqual(['it_IT', 'la_VA']);
        expect(body.i18n.la_VA).toEqual(MILANO_LA_VA);
    });

    it('keeps the rite in the breadcrumb', async () => {
        await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');

        const items = [...document.querySelectorAll('#particularCalendarsBreadcrumb li')].map(li => li.textContent.trim());
        expect(items).toHaveLength(3);
        expect(items[1]).toBe(Messages['Navigator - ambrosian']);
    });

    it('refuses an Ambrosian id the metadata does not list', async () => {
        await follow('?choice=diocesan&calendar=novara_it&rite=ambrosian');

        expect(toastedErrors()).toContain('Calendar not found');
        expect(dataGets()).toEqual([]);
    });

    it('does not offer to create on a 404', async () => {
        goneNextCalendarGet = true;
        await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');

        expect(dataGets()).toEqual([`${DATA}/ambrosian/diocese/lugano_ch`]);
        expect(toastedErrors()).toContain('Calendar not found');
        const saveButton = document.getElementById('saveDiocesanCalendar_btn');
        expect(saveButton.disabled).toBe(true);
        // Entering a celebration lifts the empty-calendar rule, but not the missing calendar's.
        const firstName = document.querySelector('.carousel-item form .litEventName');
        firstName.value = 'S. Abbondio';
        firstName.dispatchEvent(new Event('change', { bubbles: true }));
        document.dispatchEvent(new Event('auth:login'));
        expect(saveButton.disabled).toBe(true);
        // Save enabled again, as the auth:login handler can, with an event entered, so the save
        // handler runs past its missing-events guard: it must still send nothing.
        saveButton.disabled = false;
        document.querySelector('.carousel-item form .litEventName').value = 'S. Abbondio';
        await click('saveDiocesanCalendar_btn');
        expect(writes.map(({ method }) => method)).toEqual([]);
        expect(toastedErrors()).toContain(Messages['Calendar not loaded in this language']);
        expect(document.getElementById('diocesanCalendarNationalDependency').disabled).toBe(true);
        expect(document.getElementById('diocesanCalendarDioceseName').disabled).toBe(true);
    });

    it('saves a celebration entered in a blank row of an existing calendar', async () => {
        await follow('?choice=diocesan&calendar=milano_it&rite=ambrosian');

        const blank = Array.from(document.querySelectorAll('#carouselItemMemorials form .litEventName'))
            .find(input => input.dataset.valuewas === '' && input.value === '');
        const row = blank.closest('.row');
        row.querySelector('.litEventDay').value = '2';
        row.querySelector('.litEventMonth').value = '9';
        row.querySelector('.litEventSinceYear').value = '2025';
        blank.value = 'S. Abbondio, vescovo';
        blank.dispatchEvent(new Event('change', { bubbles: true }));
        await settle();
        await click('saveDiocesanCalendar_btn');

        const patch = writes.find(({ method }) => method === 'PATCH');
        expect(patch).toBeDefined();
        const added = patch.body.litcal.find(({ liturgical_event }) => liturgical_event.event_key === 'SAbbondio');
        expect(added).toBeDefined();
        expect(added.liturgical_event).toMatchObject({ day: 2, month: 9, grade: 3 });
        expect(added.metadata.since_year).toBe(2025);
        expect(patch.body.i18n.it_IT.SAbbondio).toBe('S. Abbondio, vescovo');
    });

    /** Types a name into the first blank dated row of a section, as the editor would. */
    const enterInBlankRow = async (sectionId, name, { day, month }) => {
        const blank = Array.from(document.querySelectorAll(`#${sectionId} form .litEventName`))
            .find(input => input.dataset.valuewas === '' && input.value === '');
        const row = blank.closest('.row');
        row.querySelector('.litEventDay').value = String(day);
        row.querySelector('.litEventMonth').value = String(month);
        blank.value = name;
        blank.dispatchEvent(new Event('change', { bubbles: true }));
        await settle();
    };

    it('leaves an existing celebration alone when a blank row repeats its key', async () => {
        await follow('?choice=diocesan&calendar=milano_it&rite=ambrosian');
        await enterInBlankRow('carouselItemSolemnities', 'Beato Manfredo Settala', { day: 27, month: 1 });
        await click('saveDiocesanCalendar_btn');

        const patch = writes.find(({ method }) => method === 'PATCH');
        const rows = patch.body.litcal.filter(({ liturgical_event }) => liturgical_event.event_key === 'BeatoManfredoSettala');
        expect(rows).toHaveLength(1);
        expect(rows[0].liturgical_event.grade).toBe(3);
    });

    it('refuses a blank row that repeats a celebration of a saved calendar, also one with an until year', async () => {
        extraMilanoRows = [{
            liturgical_event: { event_key: 'SanCarloAcutis', name: 'S. Carlo Acutis', color: ['white'], grade: 6, common: ['Proper'], day: 12, month: 10 },
            metadata:         { since_year: 2020, until_year: 2024, form_rownum: 2 }
        }];
        const confirmSpy = vi.spyOn(globalThis, 'confirm').mockReturnValue(true);
        try {
            await follow('?choice=diocesan&calendar=milano_it&rite=ambrosian');
            await enterInBlankRow('carouselItemMemorials', 'San Carlo Acutis', { day: 12, month: 10 });
            expect(confirmSpy).not.toHaveBeenCalled();
        } finally {
            confirmSpy.mockRestore();
        }
        expect(toastr.error).toHaveBeenCalledWith(Messages['Event key already in calendar'], Messages['Error']);
        await click('saveDiocesanCalendar_btn');

        const patch = writes.find(({ method }) => method === 'PATCH');
        const rows = patch.body.litcal.filter(({ liturgical_event }) => liturgical_event.event_key === 'SanCarloAcutis');
        expect(rows.map(({ liturgical_event, metadata }) => [liturgical_event.grade, metadata.since_year, metadata.until_year])).toEqual([[6, 2020, 2024]]);
    });

    it('saves the day shown when a shorter month clamps it', async () => {
        await follow('?choice=diocesan&calendar=milano_it&rite=ambrosian');
        await enterInBlankRow('carouselItemMemorials', 'S. Abbondio, vescovo', { day: 31, month: 1 });
        const month = Array.from(document.querySelectorAll('#carouselItemMemorials form .litEventName'))
            .find(input => input.value === 'S. Abbondio, vescovo').closest('.row').querySelector('.litEventMonth');
        month.value = '4';
        month.dispatchEvent(new Event('change', { bubbles: true }));
        await settle();
        await click('saveDiocesanCalendar_btn');

        const patch = writes.find(({ method }) => method === 'PATCH');
        const added = patch.body.litcal.find(({ liturgical_event }) => liturgical_event.event_key === 'SAbbondio');
        expect(added.liturgical_event).toMatchObject({ day: 30, month: 4 });
    });

    it('does not give a row\'s old translations to the celebration entered after it was cleared', async () => {
        await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
        await enterInBlankRow('carouselItemMemorials', 'S. Abbondio, vescovo', { day: 2, month: 9 });
        const name = Array.from(document.querySelectorAll('#carouselItemMemorials form .litEventName'))
            .find(input => input.value === 'S. Abbondio, vescovo');
        const latin = name.parentElement.querySelector('input[data-locale="la_VA"]');
        expect(latin).not.toBeNull();
        latin.value = 'Sancti Abundii, episcopi';
        latin.dispatchEvent(new Event('change', { bubbles: true }));
        name.value = '';
        name.dispatchEvent(new Event('change', { bubbles: true }));
        await settle();
        name.value = 'S. Fedele, martire';
        name.dispatchEvent(new Event('change', { bubbles: true }));
        await settle();
        expect(name.parentElement.querySelectorAll('input[data-locale="la_VA"]')).toHaveLength(1);
        name.parentElement.querySelector('input[data-locale="la_VA"]').value = 'Sancti Fidelis, martyris';
        await click('saveDiocesanCalendar_btn');

        const { i18n } = writes.find(({ method }) => method === 'PATCH').body;
        expect(i18n.la_VA.SFedele).toBe('Sancti Fidelis, martyris');
        expect(i18n.la_VA).not.toHaveProperty('SAbbondio');
    });

    it('deletes on the Ambrosian path', async () => {
        await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
        await click('deleteDiocesanCalendarConfirm');

        const deletes = writes.filter(({ method }) => method === 'DELETE');
        expect(deletes).toHaveLength(1);
        expect(deletes[0].url.split('?')[0]).toBe(`${DATA}/ambrosian/diocese/lugano_ch`);
    });

    it('does not resume a delete after a sign-in once another diocese is chosen', async () => {
        const UNAUTHORIZED = { ok: false, status: 401, statusText: 'Unauthorized', json: async () => ({}) };
        await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
        nextDeleteAnswer = [UNAUTHORIZED, UNAUTHORIZED];
        // The login modal as login-modal.php renders its parts, so the prompt really opens.
        document.body.insertAdjacentHTML('beforeend',
            '<div id="loginModal"><form id="loginForm"><button type="button" id="loginSubmit"></button></form></div>');
        const getInstance = vi.spyOn(bootstrap.Modal, 'getInstance')
            .mockImplementation(el => (el?.id === 'loginModal' ? { show() {}, hide() {} } : { show() {}, hide() {}, toggle() {} }));
        onTestFinished(() => {
            getInstance.mockRestore();
            document.getElementById('loginModal')?.remove();
            nextDeleteAnswer = null;
            window.postLoginCallback = null;
        });
        const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            await click('deleteDiocesanCalendarConfirm');
        } finally {
            errors.mockRestore();
        }
        expect(writes.filter(({ method }) => method === 'DELETE')).toHaveLength(2);
        expect(typeof window.postLoginCallback).toBe('function');

        // Another diocese is chosen before the sign-in completes.
        await follow('?choice=diocesan&calendar=milano_it&rite=ambrosian');
        await window.postLoginCallback();
        await settle();

        expect(writes.filter(({ method }) => method === 'DELETE')).toHaveLength(2);
        const warnings = toastr.warning.mock.calls.map(([message]) => message);
        expect(warnings.some(message => message.includes('diocese/lugano_ch'))).toBe(true);
    });

    it('reports applied and submitted locales of a wider-region save separately', () => {
        reportLocaleOutcomes([
            { locale: 'en_CA', data: { disposition: 'applied' } },
            { locale: 'fr_CA', data: { disposition: 'submitted', change_request: { batch_id: 'b-7' } } }
        ]);
        expect(toastr.success).toHaveBeenCalledTimes(1);
        expect(toastr.success.mock.calls[0][0]).toContain('en_CA');
        expect(toastr.success.mock.calls[0][0]).not.toContain('fr_CA');
        const pending = toastr.info.mock.calls.map(([message]) => message);
        expect(pending).toEqual([expect.stringContaining('fr_CA')]);
        expect(pending[0]).toContain('b-7');
    });

    describe('a save retried after a session refresh', () => {
        const UNAUTHORIZED = { ok: false, status: 401, statusText: 'Unauthorized', json: async () => ({}) };
        afterEach(() => {
            nextSaveAnswers = [];
        });

        it('reads the retried answer as a first answer is read: left for review', async () => {
            await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
            nextSaveAnswers = [UNAUTHORIZED, okJson({
                success:        'Calendar data "ambrosian/diocese/lugano_ch" update submitted.',
                disposition:    'submitted',
                change_request: { batch_id: 'batch-722', review_status: 'submitted', superseded_batch_ids: [] }
            })];
            toastr.success.mockClear();
            await click('saveDiocesanCalendar_btn');

            expect(writes.filter(({ method }) => method === 'PATCH')).toHaveLength(2);
            const titles = ['success', 'info', 'warning'].flatMap(level => toastr[level].mock.calls.map(([, title]) => title));
            expect(titles).toContain(Messages['Pending Review']);
            expect(toastr.success).not.toHaveBeenCalledWith(expect.anything(), Messages['Success']);
        });

        it('reports a retry that fails, without prompting a sign-in that would send it again', async () => {
            await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
            nextSaveAnswers = [UNAUTHORIZED, Promise.reject(new TypeError('Failed to fetch'))];
            nextSaveAnswers[1].catch(() => {});
            const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                await click('saveDiocesanCalendar_btn');
            } finally {
                errors.mockRestore();
            }

            expect(writes.filter(({ method }) => method === 'PATCH')).toHaveLength(2);
            expect(toastedErrors().some(message => message.includes('Failed to fetch'))).toBe(true);
            expect(toastedErrors().some(message => /Login|Authentication/.test(message))).toBe(false);
        });

        it('asks for a sign-in again when the retried save is refused as unauthorized', async () => {
            await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
            nextSaveAnswers = [UNAUTHORIZED, UNAUTHORIZED];
            // The login modal as login-modal.php renders its parts, so the prompt really opens.
            document.body.insertAdjacentHTML('beforeend',
                '<div id="loginModal"><form id="loginForm"><button type="button" id="loginSubmit"></button></form></div>');
            const loginShow = vi.fn();
            const getInstance = vi.spyOn(bootstrap.Modal, 'getInstance')
                .mockImplementation(el => (el?.id === 'loginModal' ? { show: loginShow, hide() {} } : { show() {}, hide() {}, toggle() {} }));
            onTestFinished(() => {
                getInstance.mockRestore();
                document.getElementById('loginModal')?.remove();
                window.postLoginCallback = null;
            });
            const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                await click('saveDiocesanCalendar_btn');
            } finally {
                errors.mockRestore();
            }

            expect(writes.filter(({ method }) => method === 'PATCH')).toHaveLength(2);
            expect(toastedErrors().some(message => message.startsWith('401'))).toBe(false);
            expect(toastedErrors().some(message => /not available|not properly configured/.test(message))).toBe(false);
            expect(loginShow).toHaveBeenCalledTimes(1);
            expect(typeof window.postLoginCallback).toBe('function');
        });

        it('does not resume a save after a sign-in once another diocese is chosen', async () => {
            await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
            nextSaveAnswers = [UNAUTHORIZED, UNAUTHORIZED];
            document.body.insertAdjacentHTML('beforeend',
                '<div id="loginModal"><form id="loginForm"><button type="button" id="loginSubmit"></button></form></div>');
            const getInstance = vi.spyOn(bootstrap.Modal, 'getInstance')
                .mockImplementation(el => (el?.id === 'loginModal' ? { show() {}, hide() {} } : { show() {}, hide() {}, toggle() {} }));
            onTestFinished(() => {
                getInstance.mockRestore();
                document.getElementById('loginModal')?.remove();
                window.postLoginCallback = null;
            });
            const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                await click('saveDiocesanCalendar_btn');
            } finally {
                errors.mockRestore();
            }
            expect(writes.filter(({ method }) => method === 'PATCH')).toHaveLength(2);
            expect(typeof window.postLoginCallback).toBe('function');

            // Another diocese is opened before the sign-in completes.
            await follow('?choice=diocesan&calendar=milano_it&rite=ambrosian');
            await window.postLoginCallback();
            await settle();

            expect(writes.filter(({ method }) => method === 'PATCH')).toHaveLength(2);
            const warnings = toastr.warning.mock.calls.map(([message]) => message);
            expect(warnings.some(message => message.includes('diocese/lugano_ch'))).toBe(true);
        });

        it('reads the retried answer as a first answer is read: refused', async () => {
            await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
            nextSaveAnswers = [UNAUTHORIZED, { ok: false, status: 422, statusText: 'Unprocessable Content', json: async () => ({ status: 422, detail: 'Refused' }) }];
            toastr.success.mockClear();
            const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                await click('saveDiocesanCalendar_btn');
            } finally {
                errors.mockRestore();
            }

            expect(toastedErrors().some(message => message.includes('Refused'))).toBe(true);
            expect(toastr.success).not.toHaveBeenCalledWith(expect.anything(), Messages['Success']);
        });
    });

    describe('a delete that is not applied', () => {
        const SUBMITTED = okJson({
            success:        'Calendar data "ambrosian/diocese/lugano_ch" deletion successful.',
            disposition:    'submitted',
            change_request: { batch_id: 'batch-722', review_status: 'submitted', superseded_batch_ids: [] }
        });
        const FAILED = { ok: false, status: 500, statusText: 'Internal Server Error', json: async () => ({}) };

        it.each([['left for review', SUBMITTED], ['that fails', FAILED]])('leaves the next save a PATCH after a delete %s', async (_, answer) => {
            await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
            nextDeleteAnswer = answer;
            const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                await click('deleteDiocesanCalendarConfirm');
                await click('saveDiocesanCalendar_btn');
            } finally {
                errors.mockRestore();
            }

            const methods = writes.map(({ method }) => method);
            expect(methods).toEqual(['DELETE', 'PATCH']);
            expect(writes[1].url.split('?')[0]).toBe(`${DATA}/ambrosian/diocese/lugano_ch`);
        });
    });

    it('withdraws Switzerland from the nations once a deleted Lugano releases the form', async () => {
        await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
        await click('deleteDiocesanCalendarConfirm');

        const nation = document.getElementById('diocesanCalendarNationalDependency');
        expect(nation.value).toBe('');
        expect(nation.disabled).toBe(false);
        expect([...nation.options].map(({ value }) => value)).toEqual(['', 'IT']);
    });

    it('opens a Roman diocese chosen after a deleted Ambrosian one as a Roman one', async () => {
        /** Whether the API object would take `locale` as its locale now. */
        const acceptsLocale = locale => {
            const target = { locale: '' };
            sanitizeProxiedAPI.set(target, 'locale', locale);
            return target.locale === locale;
        };
        await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
        expect(acceptsLocale('la_VA')).toBe(true);
        await click('deleteDiocesanCalendarConfirm');
        const before = requests.length;
        const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const nation = document.getElementById('diocesanCalendarNationalDependency');
            nation.value = 'IT';
            nation.dispatchEvent(new Event('change', { bubbles: true }));
            await settle();
            const diocese = document.getElementById('diocesanCalendarDioceseName');
            diocese.value = ROMAN_NAME;
            diocese.dispatchEvent(new Event('change', { bubbles: true }));
            await settle();

            const gets = requests.slice(before).filter(({ method, url }) => method === 'GET' && url.startsWith(DATA));
            expect(gets.map(({ url }) => url.split('?')[0])).toEqual([`${DATA}/diocese/${ROMAN_ID}`]);
            expect(nation.disabled).toBe(false);
            expect(diocese.disabled).toBe(false);
            expect(document.getElementById('diocesanCalendarRiteBadge').hidden).toBe(true);
            // Lugano's own locales are gone: la_VA is no longer a locale the form may ask for.
            expect(acceptsLocale('la_VA')).toBe(false);
            expect(acceptsLocale('it_IT')).toBe(true);
            // Lugano's palette is gone too: the Roman one is back on every colour select.
            const options = carouselColorOptions();
            expect(options.length).toBeGreaterThan(0);
            options.forEach(values => expect(values).toEqual(ROMAN_PALETTE));
        } finally {
            errors.mockRestore();
        }
    });

    it('offers the Ambrosian palette on an Ambrosian diocese', async () => {
        await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');

        const options = carouselColorOptions();
        expect(options.length).toBeGreaterThan(0);
        options.forEach(values => expect(values).toEqual(AMBROSIAN_PALETTE));
    });

    it('selects morello loaded on an Ambrosian row', async () => {
        extraMilanoRows = [{
            liturgical_event: { event_key: 'SanMorello', name: 'S. Morello, vescovo', color: ['morello'], grade: 3, common: ['Proper'], day: 9, month: 5 },
            metadata:         { since_year: 2024, form_rownum: 2 }
        }];
        await follow('?choice=diocesan&calendar=milano_it&rite=ambrosian');

        const name = Array.from(document.querySelectorAll('.carousel-item form .litEventName'))
            .find(input => input.dataset.valuewas === 'SanMorello');
        const select = name.closest('.row').querySelector('.litEventColor');
        expect(Array.from(select.selectedOptions, ({ value }) => value)).toEqual(['morello']);

        await click('saveDiocesanCalendar_btn');
        const patch = writes.find(({ method }) => method === 'PATCH');
        const row = patch.body.litcal.find(({ liturgical_event }) => liturgical_event.event_key === 'SanMorello');
        expect(row.liturgical_event.color).toEqual(['morello']);
    });

    it('a Roman deep link still opens as before', async () => {
        await follow(`?choice=diocesan&calendar=${ROMAN_ID}&rite=roman`);

        expect(dataGets()[0]).toBe(`${DATA}/diocese/${ROMAN_ID}`);
        expect(document.getElementById('diocesanCalendarNationalDependency').disabled).toBe(false);
        expect(document.getElementById('diocesanCalendarDioceseName').disabled).toBe(false);
        expect(document.getElementById('diocesanCalendarRiteBadge').hidden).toBe(true);
    });

    describe('a diocese with a calendar in both rites', () => {
        /** Bergamo's Roman calendar, listed `where` its Ambrosian one is. */
        const addRomanBergamo = where => {
            const roman = { calendar_id: 'bergam_it', nation: 'IT', diocese: BERGAMO_NAME, locales: ['it_IT'], timezone: 'Europe/Rome', group: 'Lombardia' };
            const calendars = LitCalMetadata.diocesan_calendars;
            const ambrosian = calendars.findIndex(({ calendar_id }) => calendar_id === 'bergam_it');
            calendars.splice(where === 'before' ? ambrosian : ambrosian + 1, 0, roman);
        };
        const selectedLocales = () => Array.from(document.getElementById('diocesanCalendarLocales').selectedOptions, ({ value }) => value);

        it('takes the Ambrosian calendar\'s locales on an Ambrosian link', async () => {
            addRomanBergamo('before');
            await follow('?choice=diocesan&calendar=bergam_it&rite=ambrosian');

            expect(dataGets()[0]).toBe(`${DATA}/ambrosian/diocese/bergam_it`);
            expect(selectedLocales()).toEqual(['it_IT', 'la_VA']);
            expect(document.getElementById('diocesanCalendarGroup').value).toBe('');
        });

        it('keeps the Roman calendar when the Ambrosian one is deleted', async () => {
            addRomanBergamo('before');
            await follow('?choice=diocesan&calendar=bergam_it&rite=ambrosian');
            await click('deleteDiocesanCalendarConfirm');

            expect(writes.map(({ method }) => method)).toEqual(['DELETE']);
            const left = LitCalMetadata.diocesan_calendars.filter(({ calendar_id }) => calendar_id === 'bergam_it');
            expect(left).toHaveLength(1);
            expect(left[0].rite ?? 'roman').toBe('roman');
            expect(LitCalMetadata.diocesan_calendars_keys).toContain('bergam_it');
        });

        it('opens the Roman calendar on a Roman link', async () => {
            addRomanBergamo('after');
            await follow('?choice=diocesan&calendar=bergam_it&rite=roman');

            expect(toastedErrors()).not.toContain('Calendar not found');
            expect(dataGets()[0]).toBe(`${DATA}/diocese/bergam_it`);
            expect(selectedLocales()).toEqual(['it_IT']);
            expect(document.getElementById('diocesanCalendarRiteBadge').hidden).toBe(true);
        });

        it('still refuses a Roman link to a diocese with only an Ambrosian calendar', async () => {
            await follow('?choice=diocesan&calendar=lugano_ch&rite=roman');

            expect(toastedErrors()).toContain('Calendar not found');
            expect(dataGets()).toEqual([]);
        });
    });

    describe('setProperty rows', () => {
        /** The keys of the carousel's dated rows. */
        const datedKeys = () => Array.from(document.querySelectorAll('.carousel-item form .litEventName'), input => input.dataset.valuewas)
            .filter(Boolean);
        const withoutName = row => {
            const copy = structuredClone(row);
            delete copy.liturgical_event.name;
            return copy;
        };
        const patches = () => writes.filter(({ method }) => method === 'PATCH');

        /** The editor's line of a celebration's property. */
        const line = (eventKey, property) => [...document.querySelectorAll('#diocesanPropertyRows tr[data-line-id]')]
            .find(tr => tr.dataset.eventKey === eventKey && tr.cells[1].textContent === property);
        const field = (eventKey, property, name, locale) => [...line(eventKey, property).querySelectorAll(`[data-field="${name}"]`)]
            .find(control => locale === undefined || control.dataset.locale === locale);
        /** Sets a control's value as a person would: typed or chosen, then left. */
        const enter = async (control, value) => {
            if (control instanceof HTMLSelectElement && control.multiple) {
                [...control.options].forEach(option => { option.selected = value.includes(option.value); });
            } else {
                control.value = value;
            }
            control.dispatchEvent(new Event('input', { bubbles: true }));
            control.dispatchEvent(new Event('change', { bubbles: true }));
            control.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
            await settle();
        };
        const propertyRowsSent = litcal => litcal.filter(({ metadata }) => metadata.action === 'setProperty');

        it('lists setProperty rows in the editor, apart from the dated rows', async () => {
            await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');

            const container = document.getElementById('diocesanPropertyRows');
            expect(container.hidden).toBe(false);
            const rows = [...container.querySelectorAll('tbody tr')];
            expect(rows.map(tr => tr.dataset.eventKey)).toEqual(['StsProtaseGervase', 'StsProtaseGervase', 'StFrancisOfAssisi', 'StFrancisOfAssisi', 'StFrancisOfAssisi']);
            expect(rows[0].cells[0].textContent).toBe(PROTASE_IT);
            expect(field('StFrancisOfAssisi', 'Grade', 'value').value).toBe('3');
            expect(field('StFrancisOfAssisi', 'Name', 'title', 'la_VA').value).toBe(LUGANO_LA_VA.StFrancisOfAssisi);
            expect(container.querySelector('.is-invalid')).toBeNull();
            expect(datedKeys().sort()).toEqual(['BeatoManfredoSettala', 'SanLuigiGuanella']);
        });

        it('labels the commons as the dated forms do', async () => {
            await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');

            const common = field('StsProtaseGervase', 'Common (or Proper)', 'value');
            expect([...common.selectedOptions].map(option => option.textContent)).toEqual(['Proprio']);
        });

        it('words the patron help for the Ambrosian rite', async () => {
            await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');

            const help = document.querySelector('#diocesanPatronCelebrations p.small.text-muted');
            expect(help.textContent).toBe('Kept from the Ambrosian rite.');
        });

        it.each([
            ['an Ambrosian', '?choice=diocesan&calendar=milano_it&rite=ambrosian'],
            ['a Roman', `?choice=diocesan&calendar=${ROMAN_ID}&rite=roman`]
        ])('shows the heading, help and add button, but no table, for %s calendar without setProperty rows', async (_, link) => {
            await follow(link);

            const container = document.getElementById('diocesanPropertyRows');
            expect(container.hidden).toBe(false);
            expect(container.querySelector('h5').textContent).toBe(Messages['Diocesan property changes']);
            expect(container.textContent).toContain(Messages['Diocesan property changes help']);
            expect(container.querySelector('#addDiocesanPropertyChange')).not.toBeNull();
            expect(container.querySelector('table')).toBeNull();
        });

        it('saves every line as loaded, with its names, when nothing was edited', async () => {
            await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
            await click('saveDiocesanCalendar_btn');

            expect(patches()).toHaveLength(1);
            const { litcal, i18n } = patches()[0].body;
            expect(propertyRowsSent(litcal).map(({ metadata, ...row }) => ({ ...row, metadata: { ...metadata, form_rownum: undefined } })))
                .toEqual(luganoRows().slice(1, 6).map(withoutName).map(row => ({ ...row, metadata: { ...row.metadata, form_rownum: undefined } })));
            for (const key of ['StsProtaseGervase', 'StFrancisOfAssisi']) {
                expect(i18n.it_IT[key]).toBe(luganoRows().find(({ liturgical_event }) => liturgical_event.event_key === key).liturgical_event.name);
                expect(i18n.la_VA[key]).toBe(LUGANO_LA_VA[key]);
            }
        });

        it('keeps a field the editor does not show, such as url', async () => {
            extraLuganoRows = [{
                liturgical_event: { event_key: 'StAmbrose', name: 'S. Ambrogio', grade: 6 },
                metadata:         { action: 'setProperty', property: 'grade', since_year: 2024, url: 'https://example.org/decree', form_rownum: 7, reason: 'Patron of the archdiocese.' }
            }];
            await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
            await enter(field('StAmbrose', 'Grade', 'value'), '4');
            await click('saveDiocesanCalendar_btn');

            const sent = propertyRowsSent(patches()[0].body.litcal).find(({ liturgical_event }) => liturgical_event.event_key === 'StAmbrose');
            expect(sent.metadata.url).toBe('https://example.org/decree');
            expect(sent.liturgical_event.grade).toBe(4);
        });

        it('sends a grade changed on one line, and the others as loaded', async () => {
            await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
            await enter(field('StFrancisOfAssisi', 'Grade', 'value'), '4');
            await click('saveDiocesanCalendar_btn');

            const sent = propertyRowsSent(patches()[0].body.litcal);
            const grades = sent.filter(({ metadata }) => metadata.property === 'grade')
                .map(({ liturgical_event }) => [liturgical_event.event_key, liturgical_event.grade]);
            expect(grades).toEqual([['StsProtaseGervase', 3], ['StFrancisOfAssisi', 4]]);
        });

        it('sends a common changed', async () => {
            await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
            await enter(field('StFrancisOfAssisi', 'Common (or Proper)', 'value'), ['Martyrs']);
            await click('saveDiocesanCalendar_btn');

            const sent = propertyRowsSent(patches()[0].body.litcal)
                .find(({ liturgical_event, metadata }) => liturgical_event.event_key === 'StFrancisOfAssisi' && metadata.property === 'common');
            expect(sent.liturgical_event.common).toEqual(['Martyrs']);
        });

        it('sends a title edited in one locale, and the other locale\'s as loaded', async () => {
            await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
            await enter(field('StFrancisOfAssisi', 'Name', 'title', 'la_VA'), 'Sancti Francisci, diaconi');
            await click('saveDiocesanCalendar_btn');

            const { i18n } = patches()[0].body;
            expect(i18n.la_VA.StFrancisOfAssisi).toBe('Sancti Francisci, diaconi');
            expect(i18n.it_IT.StFrancisOfAssisi).toBe(FRANCIS_IT);
        });

        it('removes a celebration\'s lines and its names', async () => {
            await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
            for (let i = 0; i < 2; i++) {
                line('StsProtaseGervase', i === 0 ? 'Grade' : 'Common (or Proper)')
                    .querySelector('[data-property-action="remove"]').dispatchEvent(new Event('click', { bubbles: true }));
                await settle();
            }
            expect(document.querySelectorAll('#diocesanPropertyRows tr[data-event-key="StsProtaseGervase"]')).toHaveLength(0);
            await click('saveDiocesanCalendar_btn');

            const { litcal, i18n } = patches()[0].body;
            expect(propertyRowsSent(litcal).some(({ liturgical_event }) => liturgical_event.event_key === 'StsProtaseGervase')).toBe(false);
            for (const names of Object.values(i18n)) {
                expect(names).not.toHaveProperty('StsProtaseGervase');
            }
        });

        it('moves the focus to the next line after a remove, else to the add button', async () => {
            await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
            const remove = tr => tr.querySelector('[data-property-action="remove"]').dispatchEvent(new Event('click', { bubbles: true }));

            remove(line('StFrancisOfAssisi', 'Common (or Proper)'));
            await settle();
            expect(document.activeElement).toBe(field('StFrancisOfAssisi', 'Name', 'title', 'it_IT'));

            remove(line('StFrancisOfAssisi', 'Name'));
            await settle();
            expect(document.activeElement).toBe(document.getElementById('addDiocesanPropertyChange'));
        });

        it('marks a since year before 1970 once left, refuses the save, and sends the line once corrected', async () => {
            await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
            const since = field('StFrancisOfAssisi', 'Grade', 'since_year');
            await enter(since, '1960');

            expect(since.classList.contains('is-invalid')).toBe(true);
            expect(since.getAttribute('aria-invalid')).toBe('true');
            await click('saveDiocesanCalendar_btn');
            expect(patches()).toHaveLength(0);
            expect(toastedErrors()).toContain(Messages['Property changes invalid']);
            expect(document.activeElement).toBe(field('StFrancisOfAssisi', 'Grade', 'since_year'));

            await enter(field('StFrancisOfAssisi', 'Grade', 'since_year'), '1980');
            expect(field('StFrancisOfAssisi', 'Grade', 'since_year').classList.contains('is-invalid')).toBe(false);
            await click('saveDiocesanCalendar_btn');
            expect(patches()).toHaveLength(1);
            const sent = propertyRowsSent(patches()[0].body.litcal)
                .find(({ liturgical_event, metadata }) => liturgical_event.event_key === 'StFrancisOfAssisi' && metadata.property === 'grade');
            expect(sent.metadata.since_year).toBe(1980);
        });

        it('disables a title in a locale whose names are still loading, without marking it, and fills it once they load', async () => {
            holdLuganoLatin = true;
            await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');

            const pending = field('StFrancisOfAssisi', 'Name', 'title', 'la_VA');
            expect(pending.disabled).toBe(true);
            expect(pending.value).toBe('');
            expect(pending.title).toBe(Messages['Calendar not loaded in this language']);
            expect(pending.classList.contains('is-invalid')).toBe(false);
            await click('saveDiocesanCalendar_btn');
            expect(patches()).toHaveLength(0);
            expect(toastedErrors()).toContain(Messages['Calendar not loaded in this language']);
            expect(toastedErrors()).not.toContain(Messages['Property changes invalid']);

            releaseLuganoLatin();
            await settle();
            const loaded = field('StFrancisOfAssisi', 'Name', 'title', 'la_VA');
            expect(loaded.disabled).toBe(false);
            expect(loaded.value).toBe(LUGANO_LA_VA.StFrancisOfAssisi);
            expect(loaded.classList.contains('is-invalid')).toBe(false);
        });

        it('asks for a title in a locale selected after the load, and refuses the save without one', async () => {
            // A Roman diocese, of a nation with a second locale: an Ambrosian one is offered its own locales only.
            LitCalMetadata.national_calendars[0].locales = ['it_IT', 'en_US'];
            extraRomanRows = [{
                liturgical_event: { event_key: 'StAgnes', name: 'S. Agnese' },
                metadata:         { action: 'setProperty', property: 'name', since_year: 2024, form_rownum: 1 }
            }];
            await follow(`?choice=diocesan&calendar=${ROMAN_ID}&rite=roman`);
            const locales = document.getElementById('diocesanCalendarLocales');
            const added = [...locales.options].find(({ value }) => value !== 'it_IT');
            added.selected = true;
            locales.dispatchEvent(new Event('change', { bubbles: true }));
            await settle();

            const title = field('StAgnes', 'Name', 'title', added.value);
            expect(title.value).toBe('');
            expect(title.classList.contains('is-invalid')).toBe(true);
            expect(field('StAgnes', 'Name', 'title', 'it_IT').value).toBe('S. Agnese');
            await click('saveDiocesanCalendar_btn');
            expect(writes.filter(({ method }) => method !== 'GET')).toHaveLength(0);
            expect(toastedErrors()).toContain(Messages['Property changes invalid']);
            expect(document.activeElement).toBe(field('StAgnes', 'Name', 'title', added.value));
        });

        it('saves setProperty rows unchanged', async () => {
            await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
            await click('saveDiocesanCalendar_btn');

            expect(patches()).toHaveLength(1);
            const { litcal, i18n } = patches()[0].body;
            expect(litcal.slice(0, 2).map(({ liturgical_event }) => liturgical_event.event_key)).toEqual(['BeatoManfredoSettala', 'SanLuigiGuanella']);
            const loaded = luganoRows().slice(1, 6).map(withoutName);
            expect(litcal.slice(2)).toEqual(loaded.map((row, i) => ({ ...row, metadata: { ...row.metadata, form_rownum: 2 + i } })));
            expect(i18n.it_IT.StsProtaseGervase).toBe(PROTASE_IT);
            expect(i18n.it_IT.StFrancisOfAssisi).toBe(FRANCIS_IT);
        });

        it('numbers the setProperty rows after the patron rows', async () => {
            extraLuganoRows = [{
                liturgical_event: { event_key: 'StAmbrose', grade: 6 },
                metadata:         { action: 'makePatron', since_year: 2024, form_rownum: 7, reason: 'Patron of the diocese.' }
            }];
            await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
            await click('saveDiocesanCalendar_btn');

            const { litcal } = patches()[0].body;
            expect(litcal.map(({ metadata }) => metadata.action ?? 'dated')).toEqual(['dated', 'dated', 'makePatron', ...Array(5).fill('setProperty')]);
            expect(litcal.slice(3).map(({ metadata }) => metadata.form_rownum)).toEqual([3, 4, 5, 6, 7]);
        });

        it('keeps a grade-only row\'s name in every locale', async () => {
            await follow('?choice=diocesan&calendar=bergam_it&rite=ambrosian');
            await click('saveDiocesanCalendar_btn');

            expect(patches()).toHaveLength(1);
            const { litcal, i18n } = patches()[0].body;
            expect(litcal.filter(({ metadata }) => metadata.action === 'setProperty')).toEqual(
                bergamoRows('it_IT').slice(0, 2).map(withoutName).map((row, i) => ({ ...row, metadata: { ...row.metadata, form_rownum: 2 + i } }))
            );
            expect(i18n.it_IT.StsProtaseGervase).toBe(BERGAMO_NAMES.it_IT.StsProtaseGervase);
            expect(i18n.la_VA.StsProtaseGervase).toBe(BERGAMO_NAMES.la_VA.StsProtaseGervase);
        });

        it('keeps them after switching the current locale', async () => {
            await follow('?choice=diocesan&calendar=bergam_it&rite=ambrosian');
            const localeSelect = document.getElementById('currentLocalizationDiocesan');
            localeSelect.value = 'la_VA';
            localeSelect.dispatchEvent(new Event('change', { bubbles: true }));
            await settle();
            await click('saveDiocesanCalendar_btn');

            expect(patches()).toHaveLength(1);
            const { i18n } = patches()[0].body;
            expect(i18n.it_IT.StsProtaseGervase).toBe(BERGAMO_NAMES.it_IT.StsProtaseGervase);
            expect(i18n.la_VA.StsProtaseGervase).toBe(BERGAMO_NAMES.la_VA.StsProtaseGervase);
        });

        /** Makes `locale` the current locale, which reloads the calendar in it. */
        const switchCurrentLocale = async locale => {
            const localeSelect = document.getElementById('currentLocalizationDiocesan');
            localeSelect.value = locale;
            localeSelect.dispatchEvent(new Event('change', { bubbles: true }));
            await settle();
        };

        it('drops a name that the primary load\'s rows no longer have', async () => {
            await follow('?choice=diocesan&calendar=bergam_it&rite=ambrosian');
            // la_VA's names came from its translation map; one is removed upstream before its rows
            // are loaded. The API names every row whose key the locale's map has, so a row without
            // a name is a name the map no longer has.
            const laNames = BERGAMO_NAMES.la_VA;
            BERGAMO_NAMES.la_VA = { SanGiovanniXXIII: laNames.SanGiovanniXXIII, SanGaudenzioDiBrescia: laNames.SanGaudenzioDiBrescia };
            try {
                await switchCurrentLocale('la_VA');
                await click('saveDiocesanCalendar_btn');
            } finally {
                BERGAMO_NAMES.la_VA = laNames;
            }

            const { i18n } = patches()[0].body;
            expect(i18n.la_VA).not.toHaveProperty('StsProtaseGervase');
            expect(i18n.it_IT.StsProtaseGervase).toBe(BERGAMO_NAMES.it_IT.StsProtaseGervase);
        });

        it('drops a name that a reloaded translation map no longer has', async () => {
            await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
            // Removed upstream since the calendar was loaded. Not a celebration with a name line:
            // that line would need its name in every locale, and the save would be refused.
            luganoLaVa = Object.fromEntries(Object.entries(LUGANO_LA_VA).filter(([key]) => key !== 'StsProtaseGervase'));
            await switchCurrentLocale('la_VA');
            await switchCurrentLocale('it_IT');
            await click('saveDiocesanCalendar_btn');

            const { i18n } = patches()[0].body;
            expect(i18n.la_VA.StFrancisOfAssisi).toBe(LUGANO_LA_VA.StFrancisOfAssisi);
            expect(i18n.la_VA).not.toHaveProperty('StsProtaseGervase');
        });

        describe('kept apart from the patron and dated rows', () => {
            const patronModal = () => document.getElementById('makePatronActionPrompt');
            const patronPromptEvent = type => {
                const ev = new Event(type, { bubbles: true });
                Object.defineProperty(ev, 'relatedTarget', { value: type === 'show.bs.modal' ? document.getElementById('addDiocesanPatron') : null });
                patronModal().dispatchEvent(ev);
            };
            const patronCandidates = () => Array.from(document.querySelectorAll('#diocesanPatronCandidatesList option'), option => option.value);
            const remove = tr => tr.querySelector('[data-property-action="remove"]').dispatchEvent(new Event('click', { bubbles: true }));

            it('does not offer as patron a celebration with property lines, until they are all removed', async () => {
                await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
                patronPromptEvent('show.bs.modal');
                await settle();
                expect(patronCandidates()).toContain('StCharlesBorromeo');
                expect(patronCandidates()).not.toContain('StFrancisOfAssisi');
                patronPromptEvent('hidden.bs.modal');
                await settle();

                for (const property of ['Grade', 'Common (or Proper)', 'Name']) {
                    remove(line('StFrancisOfAssisi', property));
                    await settle();
                }
                patronPromptEvent('show.bs.modal');
                await settle();
                expect(patronCandidates().filter(key => key === 'StFrancisOfAssisi')).toHaveLength(1);
                patronPromptEvent('hidden.bs.modal');
                await settle();
            });

            it('refuses a dated row named as a celebration with property lines', async () => {
                await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
                toastr.error.mockClear();
                const nameInput = [...document.querySelectorAll('.carousel-item .litEventName')].find(input => input.value === '');

                nameInput.value = 'St Francis of Assisi';
                nameInput.dispatchEvent(new Event('change', { bubbles: true }));
                await settle();
                expect(nameInput.value).toBe('');
                expect(nameInput.classList.contains('is-invalid')).toBe(true);
                expect(toastr.error).toHaveBeenLastCalledWith(Messages['Event key has property changes'], 'Error');
                expect(datedKeys().sort()).toEqual(['BeatoManfredoSettala', 'SanLuigiGuanella']);
            });

            it.each([
                ['a patronal celebration', 'StFrancisOfAssisi', {
                    liturgical_event: { event_key: 'StFrancisOfAssisi', grade: 3 },
                    metadata:         { action: 'makePatron', since_year: 2024, form_rownum: 7, reason: 'Patron of the diocese.' }
                }],
                ['a dated row', 'BeatoManfredoSettala', {
                    liturgical_event: { event_key: 'BeatoManfredoSettala', name: 'B. Manfredo Settala, presbitero' },
                    metadata:         { action: 'setProperty', property: 'name', since_year: 2024, form_rownum: 7 }
                }]
            ])('disables, with a note, the titles of a name line whose celebration is also %s', async (_, eventKey, extraRow) => {
                extraLuganoRows = [extraRow];
                await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');

                const titles = [...line(eventKey, 'Name').querySelectorAll('[data-field="title"]')];
                expect(titles).toHaveLength(2);
                expect(titles.map(input => input.disabled)).toEqual([true, true]);
                expect(titles[0].title).toBe(Messages['Property name kept elsewhere']);
                expect(line(eventKey, 'Name').textContent).toContain(Messages['Property name kept elsewhere']);
                // The other name line stays editable.
                const other = eventKey === 'StFrancisOfAssisi' ? null : field('StFrancisOfAssisi', 'Name', 'title', 'it_IT');
                expect(other?.disabled ?? false).toBe(false);
            });

            it('lets a name line\'s titles be edited once the dated row of its celebration is cleared', async () => {
                extraLuganoRows = [{
                    liturgical_event: { event_key: 'BeatoManfredoSettala', name: 'B. Manfredo Settala, presbitero' },
                    metadata:         { action: 'setProperty', property: 'name', since_year: 2024, form_rownum: 7 }
                }];
                await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
                expect(field('BeatoManfredoSettala', 'Name', 'title', 'it_IT').disabled).toBe(true);

                const dated = [...document.querySelectorAll('.carousel-item form .litEventName')]
                    .find(input => input.dataset.valuewas === 'BeatoManfredoSettala');
                dated.value = '';
                dated.dispatchEvent(new Event('change', { bubbles: true }));
                await settle();
                expect(field('BeatoManfredoSettala', 'Name', 'title', 'it_IT').disabled).toBe(false);
            });

            it('lets a name line\'s titles be edited once the patron row of its celebration is removed', async () => {
                extraLuganoRows = [{
                    liturgical_event: { event_key: 'StFrancisOfAssisi', grade: 3 },
                    metadata:         { action: 'makePatron', since_year: 2024, form_rownum: 7, reason: 'Patron of the diocese.' }
                }];
                await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
                expect(field('StFrancisOfAssisi', 'Name', 'title', 'it_IT').disabled).toBe(true);

                document.querySelector('#diocesanPatronCelebrations tr[data-event-key="StFrancisOfAssisi"] .removePatronRow')
                    .dispatchEvent(new Event('click', { bubbles: true }));
                await settle();
                expect(field('StFrancisOfAssisi', 'Name', 'title', 'it_IT').disabled).toBe(false);
                await enter(field('StFrancisOfAssisi', 'Name', 'title', 'it_IT'), 'S. Francesco, diacono');
                await click('saveDiocesanCalendar_btn');
                expect(patches()[0].body.i18n.it_IT.StFrancisOfAssisi).toBe('S. Francesco, diacono');
            });

            it('shows and saves unchanged a patron row whose celebration also has property lines', async () => {
                const patronRow = {
                    liturgical_event: { event_key: 'StFrancisOfAssisi', grade: 3 },
                    metadata:         { action: 'makePatron', since_year: 2024, form_rownum: 7, reason: 'Patron of the diocese.' }
                };
                extraLuganoRows = [patronRow];
                await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');

                expect(document.querySelector('#diocesanPatronCelebrations tr[data-event-key="StFrancisOfAssisi"]')).not.toBeNull();
                expect(document.querySelectorAll('#diocesanPropertyRows tr[data-event-key="StFrancisOfAssisi"]')).toHaveLength(3);

                await click('saveDiocesanCalendar_btn');
                expect(toastedErrors()).toEqual([]);
                expect(patches()).toHaveLength(1);
                const { litcal } = patches()[0].body;
                const withoutRownum = ({ metadata, ...row }) => ({ ...row, metadata: { ...metadata, form_rownum: undefined } });
                expect(litcal.filter(({ metadata }) => metadata.action === 'makePatron').map(withoutRownum)).toEqual([withoutRownum(patronRow)]);
                expect(propertyRowsSent(litcal).map(withoutRownum))
                    .toEqual(luganoRows().slice(1, 6).map(withoutName).map(withoutRownum));
            });
        });

        describe('adding a change through the pop-up', () => {
            const prompt = () => document.getElementById('diocesanPropertyPrompt');
            const celebrationInput = () => document.getElementById('diocesanPropertyCelebration');
            const addButton = () => document.getElementById('diocesanPropertyPromptAdd');
            const promptEvent = type => {
                const ev = new Event(type, { bubbles: true });
                Object.defineProperty(ev, 'relatedTarget', { value: type === 'show.bs.modal' ? document.getElementById('addDiocesanPropertyChange') : null });
                prompt().dispatchEvent(ev);
            };
            /** Opens the pop-up as Bootstrap does, from the editor's add button. */
            const openPrompt = async () => {
                promptEvent('show.bs.modal');
                await settle();
            };
            const candidates = () => Array.from(document.querySelectorAll('#diocesanPropertyCandidatesList option'), option => option.value);
            const choose = (eventKey, property) => {
                celebrationInput().value = eventKey;
                celebrationInput().dispatchEvent(new Event('input', { bubbles: true }));
                document.getElementById('diocesanPropertyToChange').value = property;
            };
            /** Adds a change through the pop-up, which then closes. */
            const addChange = async (eventKey, property) => {
                await openPrompt();
                choose(eventKey, property);
                addButton().dispatchEvent(new Event('click', { bubbles: true }));
                promptEvent('hidden.bs.modal');
                await settle();
            };
            /** The editor's lines of a celebration's property, in order. */
            const lines = (eventKey, property) => [...document.querySelectorAll('#diocesanPropertyRows tr[data-line-id]')]
                .filter(tr => tr.dataset.eventKey === eventKey && tr.cells[1].textContent === property);

            it('offers the Ambrosian catalog\'s celebrations but the diocese\'s dated and patron ones', async () => {
                extraLuganoRows = [{
                    liturgical_event: { event_key: 'StAmbrose', grade: 6 },
                    metadata:         { action: 'makePatron', since_year: 2024, form_rownum: 7, reason: 'Patron of the diocese.' }
                }];
                const asked = eventsGetsEver.length;
                await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
                await openPrompt();

                expect(candidates().sort()).toEqual(['DedicationMilanCathedral', 'StCharlesBorromeo', 'StFrancisOfAssisi', 'StsProtaseGervase']);
                expect(celebrationInput().hasAttribute('aria-busy')).toBe(false);
                expect(eventsGetsEver.slice(asked).some(path => path.startsWith('/events/nation'))).toBe(false);
                expect(candidates()).not.toContain('StAgnes');
            });

            it('adds a grade change at the catalog grade, with an empty since year that has the focus, and saves it once set', async () => {
                await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
                await openPrompt();
                expect(addButton().disabled).toBe(true);
                choose('StAgnes', 'grade');
                expect(addButton().disabled).toBe(true);
                expect(celebrationInput().classList.contains('is-invalid')).toBe(true);
                choose('StCharlesBorromeo', 'grade');
                expect(addButton().disabled).toBe(false);
                addButton().dispatchEvent(new Event('click', { bubbles: true }));
                promptEvent('hidden.bs.modal');
                await settle();

                expect(field('StCharlesBorromeo', 'Grade', 'value').value).toBe('6');
                const since = field('StCharlesBorromeo', 'Grade', 'since_year');
                expect(since.value).toBe('');
                expect(document.activeElement).toBe(since);
                // Not an error before the editor has had a chance to fill it: once the field is left.
                expect(since.classList.contains('is-invalid')).toBe(false);
                since.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
                await settle();
                expect(field('StCharlesBorromeo', 'Grade', 'since_year').classList.contains('is-invalid')).toBe(true);

                await click('saveDiocesanCalendar_btn');
                expect(patches()).toHaveLength(0);
                expect(toastedErrors()).toContain(Messages['Property changes invalid']);
                expect(field('StCharlesBorromeo', 'Grade', 'since_year').classList.contains('is-invalid')).toBe(true);

                await enter(field('StCharlesBorromeo', 'Grade', 'since_year'), '2025');
                // A change of grade says why it exists (API #1256): refused without it.
                await click('saveDiocesanCalendar_btn');
                expect(patches()).toHaveLength(0);
                expect(field('StCharlesBorromeo', 'Grade', 'reason').classList.contains('is-invalid')).toBe(true);
                await enter(field('StCharlesBorromeo', 'Grade', 'reason'), 'Patron of Lugano (source not yet traced).');
                await enter(field('StCharlesBorromeo', 'Grade', 'decree_authority'), 'local_ordinary');
                await enter(field('StCharlesBorromeo', 'Grade', 'decree_protocol'), '12/25');
                await click('saveDiocesanCalendar_btn');
                expect(patches()).toHaveLength(1);
                const sent = propertyRowsSent(patches()[0].body.litcal).filter(({ liturgical_event }) => liturgical_event.event_key === 'StCharlesBorromeo');
                expect(sent).toEqual([{
                    liturgical_event: { event_key: 'StCharlesBorromeo', grade: 6 },
                    metadata:         {
                        action: 'setProperty', property: 'grade', since_year: 2025, form_rownum: 7,
                        reason: 'Patron of Lugano (source not yet traced).', decree: { authority: 'local_ordinary', protocol: '12/25' }
                    }
                }]);
                expect(patches()[0].body.i18n.it_IT.StCharlesBorromeo).toBe('S. Carlo Borromeo, vescovo');
            });

            it('adds a common change with the catalog\'s commons', async () => {
                await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
                await addChange('StsProtaseGervase', 'common');

                const added = lines('StsProtaseGervase', 'Common (or Proper)').at(-1);
                const common = added.querySelector('[data-field="value"]');
                expect([...common.selectedOptions].map(({ value }) => value)).toEqual(['Martyrs']);
                expect(document.activeElement).toBe(added.querySelector('[data-field="since_year"]'));
            });

            it('adds a name change titled as the catalog names it, empty where it has no name', async () => {
                await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
                // The Latin catalog, which has no name for him, may or may not have been read by an earlier test.
                await addChange('StCharlesBorromeo', 'name');

                expect(field('StCharlesBorromeo', 'Name', 'title', 'it_IT').value).toBe('S. Carlo Borromeo, vescovo');
                const latin = field('StCharlesBorromeo', 'Name', 'title', 'la_VA');
                expect(latin.value).toBe('');
                expect(latin.classList.contains('is-invalid')).toBe(true);
            });

            it('marks a change overlapping the years of another change to the same property', async () => {
                await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
                await addChange('StsProtaseGervase', 'grade');
                const added = lines('StsProtaseGervase', 'Grade').at(-1);
                await enter(added.querySelector('[data-field="since_year"]'), '2030');

                const since = lines('StsProtaseGervase', 'Grade').at(-1).querySelector('[data-field="since_year"]');
                expect(since.classList.contains('is-invalid')).toBe(true);
                expect(since.parentElement.querySelector('.invalid-feedback').textContent).toBe(Messages['Property change overlaps']);
            });

            it('shows a new line\'s missing since year as invalid when a save is refused, without leaving the field', async () => {
                await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
                await addChange('StCharlesBorromeo', 'grade');
                expect(field('StCharlesBorromeo', 'Grade', 'since_year').classList.contains('is-invalid')).toBe(false);

                await click('saveDiocesanCalendar_btn');
                expect(patches()).toHaveLength(0);
                const since = field('StCharlesBorromeo', 'Grade', 'since_year');
                expect(since.classList.contains('is-invalid')).toBe(true);
                expect(document.activeElement).toBe(since);
            });

            it('does not offer a second name change for a celebration that has one', async () => {
                await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
                const nameOption = () => document.querySelector('#diocesanPropertyToChange option[value="name"]');
                await openPrompt();
                choose('StsProtaseGervase', 'name');
                expect(nameOption().disabled).toBe(false);
                choose('StFrancisOfAssisi', 'name');
                expect(nameOption().disabled).toBe(true);
                addButton().dispatchEvent(new Event('click', { bubbles: true }));
                promptEvent('hidden.bs.modal');
                await settle();

                expect(lines('StFrancisOfAssisi', 'Name')).toHaveLength(1);
                await openPrompt();
                expect(nameOption().disabled).toBe(false);
                promptEvent('hidden.bs.modal');
            });

            it('names a celebration added this session in each locale its catalog names it', async () => {
                await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
                // The page reads the catalog in Latin once Latin is the current locale.
                const localeSelect = document.getElementById('currentLocalizationDiocesan');
                for (const locale of ['la_VA', 'it_IT']) {
                    localeSelect.value = locale;
                    localeSelect.dispatchEvent(new Event('change', { bubbles: true }));
                    await settle();
                }
                await addChange('DedicationMilanCathedral', 'grade');
                await enter(field('DedicationMilanCathedral', 'Grade', 'since_year'), '2025');
                await enter(field('DedicationMilanCathedral', 'Grade', 'reason'), 'Dedication of the mother church of the rite.');
                await click('saveDiocesanCalendar_btn');

                expect(patches()).toHaveLength(1);
                const { i18n } = patches()[0].body;
                expect(i18n.it_IT.DedicationMilanCathedral).toBe('Dedicazione del Duomo di Milano');
                expect(i18n.la_VA.DedicationMilanCathedral).toBe(DEDICATION_LA);
            });

            it('keeps an added line\'s catalog grade on offer once changed, and does not give it to a line added after its removal', async () => {
                await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
                await addChange('DedicationMilanCathedral', 'grade');
                expect(field('DedicationMilanCathedral', 'Grade', 'value').value).toBe('5');
                await enter(field('DedicationMilanCathedral', 'Grade', 'value'), '6');
                // Drawn again, by the removal of another line.
                line('StsProtaseGervase', 'Grade').querySelector('[data-property-action="remove"]').dispatchEvent(new Event('click', { bubbles: true }));
                await settle();

                const offered = select => [...select.options].map(({ value }) => value);
                expect(offered(field('DedicationMilanCathedral', 'Grade', 'value'))).toContain('5');
                expect(field('DedicationMilanCathedral', 'Grade', 'value').value).toBe('6');

                const added = lines('DedicationMilanCathedral', 'Grade')[0].dataset.lineId;
                lines('DedicationMilanCathedral', 'Grade')[0].querySelector('[data-property-action="remove"]').dispatchEvent(new Event('click', { bubbles: true }));
                await settle();
                await addChange('StCharlesBorromeo', 'grade');
                expect(lines('StCharlesBorromeo', 'Grade')[0].dataset.lineId).toBe(added);
                expect(offered(field('StCharlesBorromeo', 'Grade', 'value'))).toEqual(['2', '3', '4', '6']);
            });

            it('shows a missing since year only on the line whose field was left', async () => {
                await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
                await addChange('StCharlesBorromeo', 'grade');
                await addChange('StAmbrose', 'grade');
                await enter(field('StCharlesBorromeo', 'Grade', 'since_year'), '2025');

                expect(field('StCharlesBorromeo', 'Grade', 'since_year').classList.contains('is-invalid')).toBe(false);
                expect(field('StAmbrose', 'Grade', 'since_year').classList.contains('is-invalid')).toBe(false);
                field('StAmbrose', 'Grade', 'since_year').dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
                await settle();
                expect(field('StAmbrose', 'Grade', 'since_year').classList.contains('is-invalid')).toBe(true);
            });

            it('adds one line for two Adds in a row before the pop-up has closed', async () => {
                await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
                const before = document.querySelectorAll('#diocesanPropertyRows tr[data-line-id]').length;
                await openPrompt();
                choose('StCharlesBorromeo', 'grade');
                addButton().dispatchEvent(new Event('click', { bubbles: true }));
                expect(addButton().disabled).toBe(true);
                addButton().dispatchEvent(new Event('click', { bubbles: true }));
                celebrationInput().form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
                promptEvent('hidden.bs.modal');
                await settle();

                expect(document.querySelectorAll('#diocesanPropertyRows tr[data-line-id]')).toHaveLength(before + 1);
                expect(lines('StCharlesBorromeo', 'Grade')).toHaveLength(1);

                // Open again, it offers the celebrations again.
                await openPrompt();
                choose('StsProtaseGervase', 'grade');
                expect(addButton().disabled).toBe(false);
                promptEvent('hidden.bs.modal');
            });

            it('lets a diocese be saved with property lines alone, and not once they are all removed', async () => {
                await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
                const save = document.getElementById('saveDiocesanCalendar_btn');
                for (const input of [...document.querySelectorAll('.carousel-item form .litEventName')].filter(el => el.value !== '')) {
                    input.value = '';
                    input.dispatchEvent(new Event('change', { bubbles: true }));
                    await settle();
                }
                expect(save.disabled).toBe(false);

                for (const tr of [...document.querySelectorAll('#diocesanPropertyRows tr[data-line-id]')]) {
                    document.querySelector(`#diocesanPropertyRows tr[data-line-id="${tr.dataset.lineId}"] [data-property-action="remove"]`)
                        .dispatchEvent(new Event('click', { bubbles: true }));
                    await settle();
                }
                expect(save.disabled).toBe(true);

                await addChange('StCharlesBorromeo', 'grade');
                expect(save.disabled).toBe(false);
            });

            it('adds nothing when the pop-up is cancelled, and gives the focus back to the add button', async () => {
                await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
                const before = document.querySelectorAll('#diocesanPropertyRows tr[data-line-id]').length;
                await openPrompt();
                choose('StCharlesBorromeo', 'grade');
                promptEvent('hidden.bs.modal');
                await settle();

                expect(document.querySelectorAll('#diocesanPropertyRows tr[data-line-id]')).toHaveLength(before);
                expect(document.activeElement).toBe(document.getElementById('addDiocesanPropertyChange'));
                expect(celebrationInput().value).toBe('');
                expect(candidates()).toEqual([]);
            });
        });
    });

    describe('events catalogs', () => {
        const modal = () => document.getElementById('makePatronActionPrompt');
        /** Opens the pop-up as Bootstrap does: the add button is the event's relatedTarget. */
        const openFromAddButton = async () => {
            const ev = new Event('show.bs.modal', { bubbles: true });
            Object.defineProperty(ev, 'relatedTarget', { value: document.getElementById('addDiocesanPatron') });
            modal().dispatchEvent(ev);
            await settle();
        };
        const closePrompt = () => {
            const ev = new Event('hidden.bs.modal', { bubbles: true });
            Object.defineProperty(ev, 'relatedTarget', { value: null });
            modal().dispatchEvent(ev);
        };
        const candidates = () => Array.from(document.querySelectorAll('#diocesanPatronCandidatesList option'), option => option.value);
        const notRead = ['/events/nation/CH', '/events/diocese/lugano_ch', '/events'];

        it('reads the diocese\'s Ambrosian catalog', async () => {
            await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');

            expect(eventsGetsEver).toContain('/events/ambrosian/diocese/lugano_ch');
            for (const path of notRead) {
                expect(eventsGetsEver).not.toContain(path);
            }
        });

        it('offers patron candidates from the Ambrosian catalog', async () => {
            await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
            await openFromAddButton();

            expect(modal().dataset.patronTarget).toBe('diocesan');
            expect(candidates()).toContain('StCharlesBorromeo');
            expect(eventsGetsEver).not.toContain('/events/nation/CH');
            closePrompt();
        });

        it('labels the pop-up\'s input with the Ambrosian rite', async () => {
            await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
            await openFromAddButton();

            const label = modal().querySelector('label[for="existingLiturgicalEventName_0"]');
            expect(label.textContent).toBe(Messages['Choose an Ambrosian patron celebration']);
            closePrompt();
        });

        it('offers no General Roman candidates when the Ambrosian catalog fails', async () => {
            ambrosianEventsFail = true;
            await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');
            // de_CH, which no other test loads the Ambrosian catalog in, so the pop-up asks for it.
            const localeSelect = document.getElementById('currentLocalizationDiocesan');
            localeSelect.append(new Option('German (Switzerland)', 'de_CH'));
            localeSelect.value = 'de_CH';
            await openFromAddButton();

            expect(candidates()).not.toContain('StAgnes');
            expect(candidates()).toEqual([]);
            const input = modal().querySelector('.existingLiturgicalEventName');
            expect(input.checkValidity()).toBe(false);
            expect(document.getElementById('designatePatronButton').disabled).toBe(true);
            const warnings = toastr.warning.mock.calls.map(([message]) => message);
            expect(warnings).toContain(Messages['Patron candidates ambrosian unavailable']);
            expect(warnings).not.toContain(Messages['Patron candidates national unavailable']);
            closePrompt();
        });

        it('names a dated row from the Ambrosian catalog', async () => {
            // A patron row of a celebration the diocese's catalog lacks and the Ambrosian one has.
            extraLuganoRows = [{
                liturgical_event: { event_key: 'StAmbrose', grade: 6 },
                metadata:         { action: 'makePatron', since_year: 2024, form_rownum: 7, reason: 'Patron of the diocese.' }
            }];
            await follow('?choice=diocesan&calendar=lugano_ch&rite=ambrosian');

            const row = document.querySelector('#diocesanPatronCelebrations tr[data-event-key="StAmbrose"]');
            expect(row?.cells[0].textContent).toBe('S. Ambrogio, vescovo e dottore della Chiesa');
        });
    });
});
