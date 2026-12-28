/**
 * Regression test for issue #702: a diocese with `makePatron` rows, loaded in the diocesan
 * editor and saved, must come back exactly as it was.
 *
 * Before the fix the editor put every row in its dated forms. A patron row has no date and,
 * unless the diocese gives the celebration a title of its own, no name: its name field showed
 * "undefined", and the save sent that as the diocese's title for the celebration. A grade the
 * forms have no section for (Rome's Lateran, a Feast of the Lord) stopped the load midway.
 *
 * The real module is loaded in jsdom against a fixture with the ids extending.php renders, as in
 * extendingDiocesanDisposition.test.js. The diocese has two locales, so the save also has to carry
 * the patron titles of the locale that is not on screen.
 */

import { describe, it, expect, vi, beforeAll, afterEach, onTestFinished } from 'vitest';

vi.hoisted(() => {
    globalThis.EventsUrl       = 'http://localhost:8000/events';
    globalThis.MissalsUrl      = 'http://localhost:8000/missals';
    globalThis.RegionalDataUrl = 'http://localhost:8000/data';
    globalThis.LiturgicalEventCollection = [
        { event_key: 'StMartinPope', grade: 3, name: 'Saint Martin I, Pope and Martyr' },
        // In no row of the fixture: offered as patrons.
        { event_key: 'StAgnes', grade: 3, name: 'Saint Agnes, Virgin and Martyr' },
        { event_key: 'StJoseph', grade: 7, name: 'Saint Joseph, Spouse of the Blessed Virgin Mary' },
        // A feast of the Lord: a grade outside the patron grades.
        { event_key: 'Transfiguration', grade: 5, name: 'The Transfiguration of the Lord' },
        // The diocese's own celebrations (its `createNew` rows): never offered.
        { event_key: 'DedicationCathedralRome', grade: 6, name: 'Dedicazione della Cattedrale' },
        { event_key: 'StsFabianSebastian', grade: 3, name: 'Santi Fabiano e Sebastiano' }
    ];
});

const DIOCESE_NAME = 'Diocesi di Roma';
const DIOCESE_ID   = 'romamo_it';

/** A second diocese, whose en_US translations the stubbed API fails to serve. */
const OTHER_NAME = 'Diocesi di Prova';
const OTHER_ID   = 'provaa_it';

const MONTHS = Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('');

/** A row of a carousel form, with the classes the PHP FormControls renders. */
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

/** The pop-up's label as the national form has it (its input is not required there). */
const NATIONAL_PROMPT_LABEL = 'Choose from existing liturgical events (or create a new one):';

const CAROUSEL_ITEM = id => `<div class="carousel-item" id="${id}"><div class="card-body"><form>${ROW}${ROW}${ROW}</form></div></div>`;

const FIXTURE_HTML = `
    <div id="overlay" class="hidden"></div>
    <select id="diocesanCalendarNationalDependency"><option value="IT" selected>Italy</option></select>
    <input type="text" id="diocesanCalendarDioceseName" list="DiocesesList" value="">
    <datalist id="DiocesesList"><option value="${DIOCESE_NAME}" data-value="${DIOCESE_ID}"></option><option value="${OTHER_NAME}" data-value="${OTHER_ID}"></option></datalist>

    <ul id="diocesanCalendarDefinitionCardLinks" class="diocesan-disabled"><li></li><li></li><li></li><li></li><li></li><li></li></ul>
    <div id="carouselExampleIndicators" class="carousel diocesan-disabled">
        ${CAROUSEL_ITEM('carouselItemSolemnities')}${CAROUSEL_ITEM('carouselItemFeasts')}
        ${CAROUSEL_ITEM('carouselItemMemorials')}${CAROUSEL_ITEM('carouselItemOptionalMemorials')}
    </div>
    <div id="diocesanPatronCelebrations" class="container my-4" hidden></div>
    <div id="diocesanPropertyRows" class="container my-4" hidden></div>
    <div id="diocesanOverridesContainer" class="diocesan-disabled"></div>

    <input type="text" id="diocesanCalendarGroup" value="">
    <select class="form-select currentLocalizationChoices" id="currentLocalizationDiocesan">
        <option value="it_IT" selected>Italian (Italy)</option>
    </select>
    <select class="calendarLocales" id="diocesanCalendarLocales" multiple>
        <option value="it_IT" selected>Italian (Italy)</option>
        <option value="en_US" selected>English (United States)</option>
        <option value="de_DE">German (Germany)</option>
    </select>
    <select id="diocesanCalendarTimezone"><option value="Europe/Rome" selected>Europe/Rome</option></select>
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

    <div class="modal fade actionPromptModal" id="makePatronActionPrompt" tabindex="-1" role="dialog">
        <div class="modal-body"><form class="row needs-validation" novalidate>
            <div class="form-group col col-md-10">
                <label for="existingLiturgicalEventName_0" class="fw-bold">${NATIONAL_PROMPT_LABEL}</label>
                <input list="existingLiturgicalEventsList" class="form-control existingLiturgicalEventName" id="existingLiturgicalEventName_0">
                <div class="form-text text-warning d-none">This liturgical event does not exist, so it will be created.</div>
            </div>
        </form></div>
        <div class="modal-footer">
            <button type="button" id="designatePatronButton" class="btn btn-primary actionPromptButton" disabled>Designate patron</button>
        </div>
    </div>
    <datalist id="existingLiturgicalEventsList"><option value="StMartinPope">Saint Martin I, Pope and Martyr</option></datalist>
    <datalist id="diocesanPatronCandidatesList"></datalist>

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
    <datalist id="diocesanPropertyCandidatesList"></datalist>
`;

const PETER_IT = 'Santi Pietro e Paolo, patroni di Roma';
const PETER_EN = 'Saints Peter and Paul, patrons of Rome';

/** The rows as the API serves them in it_IT: a name is merged in only where it_IT has one. */
const servedRows = () => [
    {
        liturgical_event: { event_key: 'DedicationCathedralRome', name: 'Dedicazione della Cattedrale', day: 9, month: 11, grade: 6, color: ['white'], common: ['Proper'] },
        metadata:         { form_rownum: 0, since_year: 1970 }
    },
    {
        liturgical_event: { event_key: 'StsFabianSebastian', name: 'Santi Fabiano e Sebastiano', day: 20, month: 1, grade: 3, color: ['red'], common: ['Proper'] },
        metadata:         { form_rownum: 0, since_year: 1970 }
    },
    {
        liturgical_event: { event_key: 'StMartinPope', grade: 3 },
        metadata:         { action: 'makePatron', form_rownum: 2, since_year: 1973, until_year: 2023, reason: 'Patron of Rome.' }
    },
    {
        liturgical_event: { event_key: 'StsPeterPaulAp', grade: 6, name: PETER_IT },
        metadata:         { action: 'makePatron', form_rownum: 1, since_year: 1970, reason: 'Patron of Rome.' }
    },
    {
        liturgical_event: { event_key: 'DedicationLateran', grade: 5 },
        metadata:         { action: 'makePatron', form_rownum: 3, since_year: 1970, reason: 'Patron of Rome.' }
    },
    // After the Feast of the Lord, which used to stop the load before this row.
    {
        liturgical_event: { event_key: 'StsMarcellinusPeter', name: 'Santi Marcellino e Pietro', day: 2, month: 6, grade: 2, color: ['red'], common: ['Proper'] },
        metadata:         { form_rownum: 0, since_year: 1970 }
    }
];

/** The en_US translation file, as `/data/diocese/romamo_it/en_US` serves it. */
const EN_US = {
    DedicationCathedralRome: 'Dedication of the Cathedral',
    StsFabianSebastian:      'Saints Fabian and Sebastian',
    StsMarcellinusPeter:     'Saints Marcellinus and Peter',
    StsPeterPaulAp:          PETER_EN
};

/** The bodies of the writes the save sent. */
let writes;

/**
 * What the stubbed API serves for the diocese: its rows, its en_US file, its locales, whether the
 * next calendar GET fails, whether the next one waits for `release()` (and then serves rows with
 * other names), whether the next one answers 404 (deleted elsewhere), and whether the next write fails.
 */
const served = {
    rows: servedRows, enUS: () => EN_US, locales: ['it_IT', 'en_US'],
    failNextCalendarGet: false, holdNextCalendarGet: false, holdNextEnUS: false, release: null, failNextWrite: false,
    otherEnUSFails: true, deDEFails: false, goneNextCalendarGet: false,
    nationalEventsFail: false, nationalEventsRequests: []
};

/** A celebration of Italy's calendar alone: only the national events catalog has it. */
const NATIONAL_ONLY = { event_key: 'StCatherineSiena', grade: 4, name: 'Santa Caterina da Siena, patrona d\'Italia' };

/** The en_US title the held, older translations response gives Saints Peter and Paul. */
const STALE_PETER_EN = 'Old title, from the older translations';

/** The name the held, older response gives the cathedral's dedication. */
const STALE_NAME = 'Old name, from the older load';

function installGlobals() {
    document.body.innerHTML = FIXTURE_HTML;
    globalThis.LitCalMetadata = {
        diocesan_calendars:      [
            { calendar_id: DIOCESE_ID, diocese: DIOCESE_NAME, nation: 'IT', locales: ['it_IT', 'en_US'], timezone: 'Europe/Rome' },
            { calendar_id: OTHER_ID, diocese: OTHER_NAME, nation: 'IT', locales: ['it_IT', 'en_US'], timezone: 'Europe/Rome' }
        ],
        diocesan_calendars_keys: [DIOCESE_ID, OTHER_ID],
        national_calendars:      [{ calendar_id: 'IT', dioceses: [DIOCESE_ID, OTHER_ID], locales: ['it_IT'] }],
        national_calendars_keys: ['IT'],
        wider_regions:           [],
        wider_regions_keys:      []
    };
    globalThis.Messages = {
        LOCALE:                        'en_US',
        LOCALE_WITH_REGION:            'en_US',
        AvailableLocales:              { en: 'English', it: 'Italian', fr: 'French', es: 'Spanish', pt: 'Portuguese' },
        AvailableLocalesWithRegion:    {
            it_IT: 'Italian (Italy)', en_US: 'English (United States)', fr_FR: 'French (France)', es_ES: 'Spanish (Spain)',
            pt_PT: 'Portuguese (Portugal)'
        },
        CountriesWithCatholicDioceses: { IT: 'Italy' },
        DiocesesList:                  [{ country_iso: 'IT', dioceses: [
            { diocese_id: DIOCESE_ID, diocese_name: DIOCESE_NAME, province: 'Roma' },
            { diocese_id: OTHER_ID, diocese_name: OTHER_NAME, province: 'Roma' }
        ] }],
        Success:                       'Success',
        Error:                         'Error',
        'Pending Review':              'Pending review',
        'Patronal celebrations':       'Patronal celebrations',
        'Patronal celebrations help':  'Kept as they are.',
        'Patron grade guidance':          'Which grade to choose:',
        'Patron grade principal diocese': 'principal patron of the diocese: feast;',
        'Patron grade principal place':   'principal patron of a place: solemnity;',
        'Patron grade secondary':         'secondary patron: memorial.',
        'Add patronal celebration':    'Add patronal celebration',
        'Remove patronal celebration': 'Remove patronal celebration',
        'Title in %1$s':               'Title in %1$s',
        'Patron since year invalid':   'Since year is invalid',
        'Patron until year invalid':   'Until year is invalid',
        'Patron rows invalid':         'Correct the patronal celebrations marked in red.',
        'Event key is a patron celebration': 'Already a patronal celebration of the diocese.',
        'Event key has property changes': 'The diocese already changes this celebration.',
        'Patron candidates national unavailable': 'Only the General Roman Calendar is offered.',
        Warning:                       'Warning',
        'Choose a patron celebration':    'Choose a celebration of the General Roman Calendar or of the nation',
        'Patron celebration not in list': 'Choose a celebration from the list.',
        'Loading celebrations':           'Loading the celebrations…',
        Celebration:                   'Celebration',
        'Add at least one liturgical event before saving': 'Add at least one liturgical event before saving.',
        Name:                          'Name',
        Grade:                         'Grade',
        Since:                         'Since',
        Until:                         'Until',
        GradeNames:                    { 3: 'Memorial', 5: 'FEAST OF THE LORD', 6: 'SOLEMNITY' },
        writeSubmitted:                'Submitted for review as batch %s.',
        writeApproved:                 'Approved as batch %s, queued for publication.',
        writeSuperseded:               'Folded in: %s',
        writeUnknown:                  'Unrecognized outcome (%s).',
        'Calendar not loaded in this language': 'The calendar could not be loaded in this language.'
    };
    globalThis.toastr = { options: {}, success: vi.fn(), info: vi.fn(), warning: vi.fn(() => ({ attr: vi.fn() })), error: vi.fn() };
    globalThis.Auth = { isAuthenticated: () => true, refreshToken: vi.fn() };
    globalThis.bootstrap = {
        Carousel: class { static getInstance() { return { to() {} }; } },
        Modal:    { getInstance: () => ({ show() {}, hide() {}, toggle() {} }), getOrCreateInstance: () => ({ show() {}, hide() {} }) }
    };
    globalThis.alert = vi.fn();
    // bootstrap-multiselect is what selects the diocese's locales in #diocesanCalendarLocales,
    // so the stand-in does that much: `deselectAll` and `select` change the options' selection.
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

    writes = [];
    globalThis.fetch = vi.fn(serveRequest);
}

/** The stubbed API's answers, one function a route, so no single one grows complex. */
const okJson = body => ({ ok: true, status: 200, statusText: 'OK', json: async () => body });
const failed = (status, statusText, body = {}) => ({ ok: false, status, statusText, json: async () => body });

/** Waits for the test to call `served.release()`. */
const held = () => new Promise(resolve => { served.release = resolve; });

const serveWrite = async request => {
    writes.push({ method: request.method, body: JSON.parse(await request.text()) });
    if (served.failNextWrite) {
        served.failNextWrite = false;
        return failed(500, 'Internal Server Error', { message: 'Write failed' });
    }
    // A PUT creates the calendar, and the page reads the new calendar's metadata from the answer.
    const data = request.method === 'PUT'
        ? { metadata: { diocese_id: DIOCESE_ID, diocese_name: DIOCESE_NAME, nation: 'IT', locales: [...served.locales], timezone: 'Europe/Rome' } }
        : {};
    return okJson({ success: 'updated', disposition: 'applied', data });
};

// A 500, which fetchWithRetry does not retry, so the failure is immediate.
const serveOtherEnUS = () => (served.otherEnUSFails ? failed(500, 'Internal Server Error') : okJson({}));

const serveOtherCalendar = () => okJson({
    litcal:   [{ liturgical_event: { event_key: 'StMartinPope', grade: 3, name: 'San Martino, patrono' }, metadata: { action: 'makePatron', form_rownum: 0, since_year: 1970, reason: 'Patron of Rome.' } }],
    metadata: { diocese_id: OTHER_ID, locales: ['it_IT', 'en_US'] }
});

/** Italy's own celebration as the national catalog names it: in Portuguese, by a name of its own. */
const NATIONAL_ONLY_PT = 'Santa Catarina de Sena, padroeira de Itália';
const nationalOnlyIn = language => (language === 'pt-PT' ? { ...NATIONAL_ONLY, name: NATIONAL_ONLY_PT } : NATIONAL_ONLY);

/** The national events catalog, `/events/nation/IT`: the General Roman Calendar's celebrations and Italy's. */
const serveNationalEvents = request => {
    served.nationalEventsRequests.push(request.headers.get('Accept-Language'));
    return served.nationalEventsFail
        ? failed(500, 'Internal Server Error')
        : okJson({ litcal_events: [...globalThis.LiturgicalEventCollection, nationalOnlyIn(request.headers.get('Accept-Language'))] });
};

const serveDeDE = () => (served.deDEFails ? failed(500, 'Internal Server Error') : okJson({}));

const serveEnUS = async () => {
    if (!served.holdNextEnUS) {
        return okJson(served.enUS());
    }
    served.holdNextEnUS = false;
    await held();
    return okJson({ ...served.enUS(), StsPeterPaulAp: STALE_PETER_EN });
};

const serveCalendar = async request => {
    if (served.goneNextCalendarGet) {
        served.goneNextCalendarGet = false;
        return { ...failed(404, 'Not Found'), url: request.url };
    }
    if (served.failNextCalendarGet) {
        served.failNextCalendarGet = false;
        return failed(503, 'Service Unavailable');
    }
    const metadata = { diocese_id: DIOCESE_ID, locales: [...served.locales] };
    if (!served.holdNextCalendarGet) {
        return okJson({ litcal: served.rows(), metadata });
    }
    served.holdNextCalendarGet = false;
    await held();
    const rows = served.rows().map(row => row.liturgical_event.event_key === 'DedicationCathedralRome'
        ? { ...row, liturgical_event: { ...row.liturgical_event, name: STALE_NAME } }
        : row);
    return okJson({ litcal: rows, metadata });
};

/** The GET routes, by the end of the path; the first match answers. */
const GET_ROUTES = [
    ['/events/nation/IT', serveNationalEvents],
    [`/diocese/${OTHER_ID}/en_US`, serveOtherEnUS],
    [`/diocese/${OTHER_ID}`, serveOtherCalendar],
    [`/diocese/${DIOCESE_ID}/de_DE`, serveDeDE],
    [`/diocese/${DIOCESE_ID}/en_US`, serveEnUS],
    [`/diocese/${DIOCESE_ID}`, serveCalendar]
];

const serveRequest = async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    if (request.method !== 'GET') {
        return serveWrite(request);
    }
    const { pathname } = new URL(request.url);
    const route = GET_ROUTES.find(([suffix]) => pathname.endsWith(suffix));
    return route ? route[1](request) : okJson({});
};

const settle = async (turns = 6) => {
    for (let i = 0; i < turns; i++) {
        await new Promise(resolve => setTimeout(resolve, 0));
    }
};

const loadDiocese = async () => {
    const input = document.getElementById('diocesanCalendarDioceseName');
    input.value = DIOCESE_NAME;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
};

const save = async () => {
    document.getElementById('saveDiocesanCalendar_btn').dispatchEvent(new Event('click', { bubbles: true }));
    await settle();
    return writes.at(-1);
};

// At file scope, so that each describe below can run alone (under a name or line filter).
beforeAll(async () => {
    window.history.replaceState({}, '', '/extending.php?choice=diocesan');
    installGlobals();
    await import('../extending.js');
    await settle();
    vi.clearAllMocks();
    installGlobals();
});

describe('extending.js — a diocese with patron rows (issue #702)', () => {
    beforeAll(async () => {
        await loadDiocese();
    });

    it('loads every row without an error, past the Feast of the Lord', () => {
        expect(toastr.error).not.toHaveBeenCalled();
        expect(document.querySelector('.litEventName[data-valuewas="StsMarcellinusPeter"]')?.value).toBe('Santi Marcellino e Pietro');
    });

    it('puts only the dated rows in the forms, and no name field reads "undefined"', () => {
        const keys = [...document.querySelectorAll('.carousel-item .litEventName')]
            .map(el => el.dataset.valuewas).filter(Boolean);
        expect(keys.sort()).toEqual(['DedicationCathedralRome', 'StsFabianSebastian', 'StsMarcellinusPeter']);
        const names = [...document.querySelectorAll('input.litEventName, input[data-locale]')].map(el => el.value);
        expect(names).not.toContain('undefined');
    });

    // The name is the catalog's, else the key; the diocese's own title is in the title inputs.
    it('lists the patron rows with their names, grades and years', () => {
        const list = document.getElementById('diocesanPatronCelebrations');
        expect(list.hidden).toBe(false);
        const cells = [...list.querySelectorAll('tbody tr')].map(tr => [
            tr.cells[0].textContent,
            tr.querySelector('[data-field="grade"]').selectedOptions[0].textContent,
            tr.querySelector('[data-field="since_year"]').value,
            tr.querySelector('[data-field="until_year"]').value
        ]);
        expect(cells).toEqual([
            ['Saint Martin I, Pope and Martyr', 'Memorial', '1973', '2023'],
            ['StsPeterPaulAp', 'SOLEMNITY', '1970', ''],
            ['DedicationLateran', 'FEAST OF THE LORD', '1970', '']
        ]);
        expect(list.querySelector('tr[data-event-key="StsPeterPaulAp"] [data-field="title"][data-locale="it_IT"]').value).toBe(PETER_IT);
    });

    it('saves the patron rows unchanged, with their own titles in every locale and no made-up ones', async () => {
        const { method, body } = await save();
        expect(method).toBe('PATCH');

        const patronRows = body.litcal.filter(row => row.metadata.action === 'makePatron');
        expect(patronRows).toEqual(servedRows()
            .filter(row => row.metadata.action === 'makePatron')
            .map(({ liturgical_event, metadata }, index) => {
                // The save carries names in `i18n`, never in the rows, and numbers the rows by
                // their place in the patron table.
                const event = { ...liturgical_event };
                delete event.name;
                return { liturgical_event: event, metadata: { ...metadata, form_rownum: index } };
            }));

        expect(body.i18n).toEqual({
            it_IT: {
                DedicationCathedralRome: 'Dedicazione della Cattedrale',
                StsFabianSebastian:      'Santi Fabiano e Sebastiano',
                StsMarcellinusPeter:     'Santi Marcellino e Pietro',
                StsPeterPaulAp:          PETER_IT
            },
            en_US: EN_US
        });
        expect(JSON.stringify(body)).not.toContain('undefined');
    });

    it('saves the same titles again on a second save', async () => {
        const { body } = await save();
        expect(body.i18n.it_IT.StsPeterPaulAp).toBe(PETER_IT);
        expect(body.i18n.en_US.StsPeterPaulAp).toBe(PETER_EN);
        expect(body.i18n.it_IT).not.toHaveProperty('StMartinPope');
    });

    it('clears the list when another diocese is chosen', async () => {
        const input = document.getElementById('diocesanCalendarDioceseName');
        input.value = 'Nowhere';
        input.dispatchEvent(new Event('change', { bubbles: true }));
        await settle();
        const list = document.getElementById('diocesanPatronCelebrations');
        expect(list.hidden).toBe(true);
        expect(list.innerHTML).toBe('');
    });
});

describe('extending.js — saving a diocese with patron rows, the edge cases (issue #702)', () => {
    const chooseDiocese = async name => {
        const input = document.getElementById('diocesanCalendarDioceseName');
        input.value = name;
        input.dispatchEvent(new Event('change', { bubbles: true }));
        await settle();
    };

    it('saves a diocese of patron rows alone with a map for every locale, even one without titles', async () => {
        served.rows = () => servedRows().filter(row => row.metadata.action === 'makePatron' && row.liturgical_event.event_key !== 'StsPeterPaulAp');
        served.enUS = () => ({});
        await chooseDiocese('Nowhere');
        await chooseDiocese(DIOCESE_NAME);

        expect(document.getElementById('diocesanPatronCelebrations').querySelectorAll('tbody tr')).toHaveLength(2);
        const { method, body } = await save();
        expect(method).toBe('PATCH');
        expect(body.litcal).toHaveLength(2);
        expect(body.i18n).toEqual({ it_IT: {}, en_US: {} });
    });

    it('refuses to save after a failed reload in another locale, rather than write the old names into it', async () => {
        served.rows = servedRows;
        served.enUS = () => EN_US;
        await chooseDiocese('Nowhere');
        await chooseDiocese(DIOCESE_NAME);
        expect((await save()).method).toBe('PATCH');
        const writesBefore = writes.length;

        served.failNextCalendarGet = true;
        const localeSelect = document.getElementById('currentLocalizationDiocesan');
        localeSelect.value = 'en_US';
        localeSelect.dispatchEvent(new Event('change', { bubbles: true }));
        await settle();
        expect(toastr.error).toHaveBeenCalled();

        await save();
        expect(writes).toHaveLength(writesBefore);
        expect(toastr.error).toHaveBeenLastCalledWith(Messages['Calendar not loaded in this language'], 'Error');

        // Choosing the locale again, with the API back, loads it and allows the save.
        localeSelect.dispatchEvent(new Event('change', { bubbles: true }));
        await settle();
        expect((await save()).method).toBe('PATCH');
        expect(writes).toHaveLength(writesBefore + 1);
    });

    it('refuses to save while another locale\'s names have failed to load, rather than save that locale empty', async () => {
        toastr.error.mockClear();
        const writesBefore = writes.length;
        await chooseDiocese(OTHER_NAME);
        // The calendar's own locale loaded; its en_US translations did not.
        expect(document.getElementById('diocesanPatronCelebrations').querySelectorAll('tbody tr')).toHaveLength(1);
        expect(toastr.error).toHaveBeenCalled();

        await save();
        expect(writes).toHaveLength(writesBefore);
        expect(toastr.error).toHaveBeenLastCalledWith(Messages['Calendar not loaded in this language'], 'Error');
    });

    it('saves no names of the previous locale after a reload finds the calendar deleted', async () => {
        const metadataBefore = structuredClone(LitCalMetadata);
        onTestFinished(() => {
            globalThis.LitCalMetadata = metadataBefore;
            served.enUS = () => EN_US;
        });
        served.rows = servedRows;
        // An English name of an event the deleted calendar had, whose key the user enters again below.
        served.enUS = () => ({ ...EN_US, SaintTestville: 'Deleted English name' });
        await chooseDiocese('Nowhere');
        await chooseDiocese(DIOCESE_NAME);
        expect((await save()).method).toBe('PATCH');

        served.goneNextCalendarGet = true;
        const localeSelect = document.getElementById('currentLocalizationDiocesan');
        localeSelect.value = 'en_US';
        localeSelect.dispatchEvent(new Event('change', { bubbles: true }));
        await settle();

        // Nothing of the deleted calendar is left to save: no patron rows, no dated rows.
        expect(document.getElementById('diocesanPatronCelebrations').querySelectorAll('tbody tr')).toHaveLength(0);
        expect(Array.from(document.querySelectorAll('.litEventName'), input => input.value)).not.toContain('Dedicazione della Cattedrale');
        const writesBefore = writes.length;
        await save();
        expect(writes).toHaveLength(writesBefore);
        expect(toastr.error).toHaveBeenLastCalledWith(Messages['Add at least one liturgical event before saving'], 'Error');

        // The calendar counts as new now, so an event entered is recorded and saved by PUT. Back in
        // Italian (no reload: there is nothing to load), its English input must start empty.
        localeSelect.value = 'it_IT';
        localeSelect.dispatchEvent(new Event('change', { bubbles: true }));
        await settle();
        const nameInput = document.querySelector('.carousel-item .litEventName');
        nameInput.value = 'Saint Testville';
        nameInput.dispatchEvent(new Event('change', { bubbles: true }));
        await settle();
        const write = await save();
        expect(writes).toHaveLength(writesBefore + 1);
        expect(write.method).toBe('PUT');
        expect(write.body.litcal).toHaveLength(1);
        expect(write.body.litcal[0].liturgical_event.event_key).toBe('SaintTestville');
        expect(write.body.i18n.it_IT.SaintTestville).toBe('Saint Testville');
        expect(JSON.stringify(write.body)).not.toContain('Deleted English name');
        expect(JSON.stringify(write.body)).not.toContain(PETER_IT);
        expect(JSON.stringify(write.body)).not.toContain('Dedication of the Cathedral');
        // Created again, the calendar is listed again.
        expect(LitCalMetadata.diocesan_calendars_keys).toContain(DIOCESE_ID);
    });
});

describe('extending.js — loads and saves of a diocese in more than one locale (issue #702)', () => {
    afterEach(() => {
        served.enUS = () => EN_US;
    });

    const chooseDiocese = async name => {
        const input = document.getElementById('diocesanCalendarDioceseName');
        input.value = name;
        input.dispatchEvent(new Event('change', { bubbles: true }));
        await settle();
    };
    const chooseLocale = async locale => {
        const localeSelect = document.getElementById('currentLocalizationDiocesan');
        localeSelect.value = locale;
        localeSelect.dispatchEvent(new Event('change', { bubbles: true }));
        await settle();
    };
    const keepLocale = (locale, kept) => {
        document.querySelector(`#diocesanCalendarLocales option[value="${locale}"]`).selected = kept;
    };

    it('lets a save remove a locale whose names failed to load', async () => {
        const writesBefore = writes.length;
        await chooseDiocese(OTHER_NAME);
        keepLocale('en_US', false);

        const { method, body } = await save();
        expect(writes).toHaveLength(writesBefore + 1);
        expect(method).toBe('PATCH');
        expect(body.metadata.locales).toEqual(['it_IT']);
        expect(body.i18n).toEqual({ it_IT: { StMartinPope: 'San Martino, patrono' } });
    });

    it('leaves out of a retried save a locale removed after the failed attempt', async () => {
        served.rows = servedRows;
        served.enUS = () => EN_US;
        served.locales = ['it_IT', 'en_US'];
        await chooseDiocese('Nowhere');
        await chooseDiocese(DIOCESE_NAME);

        served.failNextWrite = true;
        await save();
        keepLocale('en_US', false);
        const { body } = await save();
        expect(body.metadata.locales).toEqual(['it_IT']);
        expect(Object.keys(body.i18n)).toEqual(['it_IT']);
    });

    it('ignores a load answered after a newer one, rather than save its names in the newer locale', async () => {
        await chooseDiocese('Nowhere');
        await chooseDiocese(DIOCESE_NAME);

        served.holdNextCalendarGet = true;
        await chooseLocale('en_US');
        await chooseLocale('it_IT');
        expect(document.getElementById('overlay').classList.contains('hidden')).toBe(true);

        served.release();
        await settle();
        expect(document.getElementById('overlay').classList.contains('hidden')).toBe(true);
        expect(document.querySelector('.litEventName[data-valuewas="DedicationCathedralRome"]').value).toBe('Dedicazione della Cattedrale');
        const { method, body } = await save();
        expect(method).toBe('PATCH');
        expect(body.i18n.it_IT.DedicationCathedralRome).toBe('Dedicazione della Cattedrale');
    });

    it('refuses to save after a failed reload of a one-locale calendar, rather than send the data loaded before it', async () => {
        onTestFinished(() => {
            served.locales = ['it_IT', 'en_US'];
            LitCalMetadata.diocesan_calendars[0].locales = ['it_IT', 'en_US'];
        });
        served.rows = servedRows;
        served.locales = ['it_IT'];
        LitCalMetadata.diocesan_calendars[0].locales = ['it_IT'];
        await chooseDiocese('Nowhere');
        await chooseDiocese(DIOCESE_NAME);
        expect((await save()).method).toBe('PATCH');
        toastr.error.mockClear();
        const writesBefore = writes.length;

        served.failNextCalendarGet = true;
        await chooseLocale('it_IT');
        expect(toastr.error).toHaveBeenCalled();
        await save();
        expect(writes).toHaveLength(writesBefore);
        expect(toastr.error).toHaveBeenLastCalledWith(Messages['Calendar not loaded in this language'], 'Error');

        await chooseLocale('it_IT');
        expect((await save()).method).toBe('PATCH');
        expect(writes).toHaveLength(writesBefore + 1);
    });

    it('refuses to save after a failed reload in the same locale, rather than send the names cached before it', async () => {
        await chooseDiocese('Nowhere');
        await chooseDiocese(DIOCESE_NAME);
        toastr.error.mockClear();
        const writesBefore = writes.length;

        served.failNextCalendarGet = true;
        await chooseLocale('it_IT');
        expect(toastr.error).toHaveBeenCalled();
        await save();
        expect(writes).toHaveLength(writesBefore);
        expect(toastr.error).toHaveBeenLastCalledWith(Messages['Calendar not loaded in this language'], 'Error');

        // Choosing the locale again, with the API back, loads it and allows the save.
        await chooseLocale('it_IT');
        expect((await save()).method).toBe('PATCH');
        expect(writes).toHaveLength(writesBefore + 1);
    });

    it('refuses to save while a reload in the same locale is still running', async () => {
        await chooseDiocese('Nowhere');
        await chooseDiocese(DIOCESE_NAME);
        toastr.error.mockClear();
        const writesBefore = writes.length;

        served.holdNextCalendarGet = true;
        await chooseLocale('it_IT');
        // The overlay stops the mouse, not the keyboard: a save can still be asked for.
        await save();
        expect(writes).toHaveLength(writesBefore);
        expect(toastr.error).toHaveBeenLastCalledWith(Messages['Calendar not loaded in this language'], 'Error');

        served.release();
        await settle();
        expect((await save()).method).toBe('PATCH');
        expect(writes).toHaveLength(writesBefore + 1);
    });

    it('loads the names of a locale added since the calendar was first loaded, when switching locale', async () => {
        await chooseDiocese('Nowhere');
        await chooseDiocese(DIOCESE_NAME);
        await chooseLocale('en_US');
        await chooseLocale('it_IT');

        // Adding de_DE and saving stores it as one of the calendar's locales.
        keepLocale('de_DE', true);
        expect((await save()).body.metadata.locales).toEqual(['it_IT', 'en_US', 'de_DE']);
        served.locales = ['it_IT', 'en_US', 'de_DE'];

        await chooseLocale('en_US');
        const writesBefore = writes.length;
        const { method, body } = await save();
        expect(writes).toHaveLength(writesBefore + 1);
        expect(method).toBe('PATCH');
        expect(Object.keys(body.i18n).sort()).toEqual(['de_DE', 'en_US', 'it_IT']);
        served.locales = ['it_IT', 'en_US'];
    });

    it('drops a load still running when a diocese without a calendar is chosen', async () => {
        await chooseDiocese('Nowhere');
        served.holdNextCalendarGet = true;
        await chooseDiocese(DIOCESE_NAME);
        expect(document.getElementById('overlay').classList.contains('hidden')).toBe(false);

        await chooseDiocese('Nowhere');
        expect(document.getElementById('overlay').classList.contains('hidden')).toBe(true);
        served.release();
        await settle();
        const list = document.getElementById('diocesanPatronCelebrations');
        expect(list.hidden).toBe(true);
        expect(document.querySelector('.litEventName[data-valuewas="DedicationCathedralRome"]')).toBeNull();
    });

    it('keeps the newer load\'s translations when an older load\'s arrive after them', async () => {
        // Another diocese loaded last, so both loads below fetch Rome's en_US names.
        served.otherEnUSFails = false;
        await chooseDiocese(OTHER_NAME);
        served.otherEnUSFails = true;
        served.release = null;
        served.holdNextEnUS = true;
        await chooseDiocese(DIOCESE_NAME);
        await chooseLocale('it_IT');
        expect(served.release).not.toBeNull();
        served.release();
        await settle();

        const { body } = await save();
        expect(body.i18n.en_US.StsPeterPaulAp).toBe(PETER_EN);
    });

    it('fetches the other locales again on each load, so a title changed since is not put back', async () => {
        const PETER_EN_NEW = 'Saints Peter and Paul, principal patrons of Rome';
        await chooseDiocese('Nowhere');
        await chooseDiocese(DIOCESE_NAME);
        await chooseLocale('en_US');
        await chooseLocale('it_IT');
        served.enUS = () => ({ ...EN_US, StsPeterPaulAp: PETER_EN_NEW });
        await chooseLocale('en_US');
        await chooseLocale('it_IT');

        const { body } = await save();
        expect(body.i18n.en_US.StsPeterPaulAp).toBe(PETER_EN_NEW);
        served.enUS = () => EN_US;
    });

    it('does not reuse the names of a locale removed and added back since they were loaded', async () => {
        await chooseDiocese('Nowhere');
        await chooseDiocese(DIOCESE_NAME);
        // A load with en_US removed; meanwhile someone changes its title.
        keepLocale('en_US', false);
        await chooseLocale('it_IT');
        served.enUS = () => ({ ...EN_US, StsPeterPaulAp: 'Changed elsewhere' });
        keepLocale('en_US', true);

        toastr.error.mockClear();
        const writesBefore = writes.length;
        await save();
        expect(writes).toHaveLength(writesBefore);
        expect(toastr.error).toHaveBeenLastCalledWith(Messages['Calendar not loaded in this language'], 'Error');

        // A load with en_US kept fetches its current names, and the save carries them.
        await chooseLocale('it_IT');
        const { body } = await save();
        expect(body.i18n.en_US.StsPeterPaulAp).toBe('Changed elsewhere');
    });

    describe('with a third locale', () => {
        const THREE = ['it_IT', 'en_US', 'de_DE'];
        const withThreeLocales = async () => {
            served.locales = THREE;
            LitCalMetadata.diocesan_calendars[0].locales = THREE;
            await chooseDiocese('Nowhere');
            await chooseDiocese(DIOCESE_NAME);
        };
        afterEach(() => {
            served.locales = ['it_IT', 'en_US'];
            LitCalMetadata.diocesan_calendars[0].locales = ['it_IT', 'en_US'];
            served.deDEFails = false;
        });

        it('keeps the locales whose names loaded when another fails, so removing that one can be saved', async () => {
            served.deDEFails = true;
            await withThreeLocales();
            keepLocale('de_DE', false);

            const writesBefore = writes.length;
            const { method, body } = await save();
            expect(writes).toHaveLength(writesBefore + 1);
            expect(method).toBe('PATCH');
            expect(body.metadata.locales).toEqual(['it_IT', 'en_US']);
            expect(body.i18n.en_US).toEqual(EN_US);
        });

        it('builds no inputs for a locale removed while the names were being fetched', async () => {
            served.release = null;
            served.holdNextEnUS = true;
            await withThreeLocales();
            keepLocale('de_DE', false);
            served.release();
            await settle();

            expect(document.querySelector('input.litEvent[data-locale="de_DE"]')).toBeNull();
            expect(document.querySelector('#diocesanPatronCelebrations input[data-locale="de_DE"]')).toBeNull();
            const { body } = await save();
            expect(Object.keys(body.i18n).sort()).toEqual(['en_US', 'it_IT']);
        });
    });
});

describe('extending.js — editing a diocese\'s patron rows (issue #702)', () => {
    afterEach(() => {
        served.rows = servedRows;
        served.enUS = () => EN_US;
    });

    const chooseDiocese = async name => {
        const input = document.getElementById('diocesanCalendarDioceseName');
        input.value = name;
        input.dispatchEvent(new Event('change', { bubbles: true }));
        await settle();
    };
    const loadRome = async () => {
        await chooseDiocese('Nowhere');
        await chooseDiocese(DIOCESE_NAME);
    };
    const chooseLocale = async locale => {
        const localeSelect = document.getElementById('currentLocalizationDiocesan');
        localeSelect.value = locale;
        localeSelect.dispatchEvent(new Event('change', { bubbles: true }));
        await settle();
    };
    /** Selects or deselects a locale of the calendar, as the multiselect does: with a change event. */
    const keepLocale = async (locale, kept) => {
        const select = document.getElementById('diocesanCalendarLocales');
        select.querySelector(`option[value="${locale}"]`).selected = kept;
        select.dispatchEvent(new CustomEvent('change', { bubbles: true, cancelable: true }));
        await settle();
    };
    const patronRow = key => document.querySelector(`#diocesanPatronCelebrations tr[data-event-key="${key}"]`);
    const field = (key, name, locale) => patronRow(key)?.querySelector(
        locale === undefined ? `[data-field="${name}"]` : `[data-field="${name}"][data-locale="${locale}"]`
    );
    const typeInto = (el, value) => {
        el.value = value;
        el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    const leave = el => el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    const savedPatron = (body, key) => body.litcal.find(row => row.metadata.action === 'makePatron' && row.liturgical_event.event_key === key);

    it('saves a celebration entered in a blank dated row of an existing calendar', async () => {
        await loadRome();
        const blank = Array.from(document.querySelectorAll('#carouselItemMemorials form .litEventName'))
            .find(input => input.dataset.valuewas === '' && input.value === '');
        const row = blank.closest('.row');
        row.querySelector('.litEventDay').value = '22';
        row.querySelector('.litEventMonth').value = '10';
        blank.value = 'St John Paul II, pope';
        blank.dispatchEvent(new Event('change', { bubbles: true }));
        await settle();

        const { method, body } = await save();
        expect(method).toBe('PATCH');
        const added = body.litcal.find(({ liturgical_event }) => liturgical_event.event_key === 'StJohnPaulIi');
        expect(added?.liturgical_event).toMatchObject({ day: 22, month: 10, grade: 3 });
    });

    it('changes a patron row\'s grade, years and titles, and saves them', async () => {
        await loadRome();
        typeInto(field('StsPeterPaulAp', 'grade'), '4');
        typeInto(field('StsPeterPaulAp', 'until_year'), '2040');
        typeInto(field('StsPeterPaulAp', 'title', 'en_US'), 'Saints Peter and Paul, patrons');
        typeInto(field('StsPeterPaulAp', 'reason'), 'Principal patrons of Rome (source not yet traced).');
        typeInto(field('StsPeterPaulAp', 'decree_authority'), 'local_ordinary');
        typeInto(field('StsPeterPaulAp', 'decree_date'), '1970-06');

        const { method, body } = await save();
        expect(method).toBe('PATCH');
        expect(savedPatron(body, 'StsPeterPaulAp')).toEqual({
            liturgical_event: { event_key: 'StsPeterPaulAp', grade: 4 },
            metadata:         {
                action: 'makePatron', since_year: 1970, form_rownum: 1, until_year: 2040,
                reason: 'Principal patrons of Rome (source not yet traced).', decree: { authority: 'local_ordinary', date: '1970-06' }
            }
        });
        expect(body.i18n.en_US.StsPeterPaulAp).toBe('Saints Peter and Paul, patrons');
        expect(body.i18n.it_IT.StsPeterPaulAp).toBe(PETER_IT);
    });

    it('clearing a title writes no key for it', async () => {
        await loadRome();
        typeInto(field('StsPeterPaulAp', 'title', 'it_IT'), '');

        const { body } = await save();
        expect(body.i18n.it_IT).not.toHaveProperty('StsPeterPaulAp');
        expect(body.i18n.en_US.StsPeterPaulAp).toBe(PETER_EN);
        expect(JSON.stringify(body)).not.toContain('undefined');
    });

    it('removes a patron row', async () => {
        await loadRome();
        patronRow('StsPeterPaulAp').querySelector('.removePatronRow').dispatchEvent(new Event('click', { bubbles: true }));
        expect(patronRow('StsPeterPaulAp')).toBeNull();

        const { body } = await save();
        expect(savedPatron(body, 'StsPeterPaulAp')).toBeUndefined();
        expect(body.litcal.filter(row => row.metadata.action === 'makePatron').map(row => row.metadata.form_rownum)).toEqual([0, 1]);
        for (const names of Object.values(body.i18n)) {
            expect(names).not.toHaveProperty('StsPeterPaulAp');
        }
    });

    it('refuses a save with an invalid year, and marks it', async () => {
        await loadRome();
        toastr.error.mockClear();
        const since = field('StsPeterPaulAp', 'since_year');
        typeInto(since, '1969');
        // Not while typing: "1969" may be on its way to another year.
        expect(since.classList.contains('is-invalid')).toBe(false);
        leave(since);
        expect(since.classList.contains('is-invalid')).toBe(true);
        expect(since.parentElement.querySelector('.invalid-feedback')?.textContent).toBe(Messages['Patron since year invalid']);

        const writesBefore = writes.length;
        await save();
        expect(writes).toHaveLength(writesBefore);
        expect(toastr.error).toHaveBeenLastCalledWith(Messages['Patron rows invalid'], 'Error');
        expect(field('StsPeterPaulAp', 'since_year').classList.contains('is-invalid')).toBe(true);

        typeInto(field('StsPeterPaulAp', 'since_year'), '1970');
        expect(field('StsPeterPaulAp', 'since_year').classList.contains('is-invalid')).toBe(false);
        expect(field('StsPeterPaulAp', 'since_year').parentElement.querySelector('.invalid-feedback')).toBeNull();
        expect((await save()).method).toBe('PATCH');
    });

    it('refuses a save of a patron row without a reason, or with a decree of an authority alone, and marks them', async () => {
        await loadRome();
        toastr.error.mockClear();
        typeInto(field('StsPeterPaulAp', 'reason'), ' ');
        typeInto(field('StMartinPope', 'decree_authority'), 'dicastery');
        leave(field('StsPeterPaulAp', 'reason'));
        expect(field('StsPeterPaulAp', 'reason').classList.contains('is-invalid')).toBe(true);

        const writesBefore = writes.length;
        await save();
        expect(writes).toHaveLength(writesBefore);
        expect(toastr.error).toHaveBeenLastCalledWith(Messages['Patron rows invalid'], 'Error');
        expect(field('StsPeterPaulAp', 'reason').classList.contains('is-invalid')).toBe(true);
        expect(field('StMartinPope', 'decree_authority').classList.contains('is-invalid')).toBe(true);

        typeInto(field('StsPeterPaulAp', 'reason'), 'Principal patrons of Rome.');
        typeInto(field('StMartinPope', 'decree_protocol'), 'Prot. 1/73');
        await save();
        expect(writes).toHaveLength(writesBefore);
        expect(field('StMartinPope', 'decree_protocol').classList.contains('is-invalid')).toBe(true);

        typeInto(field('StMartinPope', 'decree_protocol'), '1/73');
        const { body } = await save();
        expect(savedPatron(body, 'StMartinPope').metadata.decree).toEqual({ authority: 'dicastery', protocol: '1/73' });
    });

    it('refuses a save while a year field holds text that is not a number, rather than drop the until year', async () => {
        await loadRome();
        toastr.error.mockClear();
        const until = field('StsPeterPaulAp', 'until_year');
        // A number input holding "1e" reads as empty and reports badInput; jsdom does not parse it.
        Object.defineProperty(until, 'validity', { configurable: true, value: { badInput: true, valid: false } });
        typeInto(until, '');
        leave(until);
        expect(until.classList.contains('is-invalid')).toBe(true);

        expect(until.getAttribute('aria-invalid')).toBe('true');
        expect(document.getElementById(until.getAttribute('aria-describedby'))?.textContent).toBe(Messages['Patron until year invalid']);

        const writesBefore = writes.length;
        await save();
        expect(writes).toHaveLength(writesBefore);
        expect(toastr.error).toHaveBeenLastCalledWith(Messages['Patron rows invalid'], 'Error');
        // Drawn again (the save draws the editor to mark every error), the field keeps what was
        // typed: the same input stays, marked, so the user can correct it there.
        const redrawn = field('StsPeterPaulAp', 'until_year');
        expect(redrawn).toBe(until);
        expect(redrawn.classList.contains('is-invalid')).toBe(true);
        expect(redrawn.getAttribute('aria-invalid')).toBe('true');
        expect(redrawn.parentElement.querySelectorAll('.invalid-feedback')).toHaveLength(1);
        expect(document.getElementById(redrawn.getAttribute('aria-describedby'))?.textContent).toBe(Messages['Patron until year invalid']);
        expect(writes).toHaveLength(writesBefore);

        // The user deletes the text: the Until year is valid again and the row saves with no end year.
        delete redrawn.validity;
        typeInto(redrawn, '');
        expect(redrawn.classList.contains('is-invalid')).toBe(false);
        expect(redrawn.hasAttribute('aria-invalid')).toBe(false);
        expect(redrawn.hasAttribute('aria-describedby')).toBe(false);
        expect((await save()).method).toBe('PATCH');
    });

    it('marks an until year not after the since year, and clears it when corrected', async () => {
        await loadRome();
        const until = field('StsPeterPaulAp', 'until_year');
        typeInto(until, '1960');
        expect(until.classList.contains('is-invalid')).toBe(false);
        leave(until);
        expect(until.classList.contains('is-invalid')).toBe(true);
        expect(until.parentElement.querySelector('.invalid-feedback')?.textContent).toBe(Messages['Patron until year invalid']);
        // Once shown, an error follows the typing: it clears as soon as the year is right.
        typeInto(until, '');
        expect(until.classList.contains('is-invalid')).toBe(false);
        expect(until.parentElement.querySelector('.invalid-feedback')).toBeNull();
    });

    it('keeps a year error hidden while typing when the editor is drawn again meanwhile', async () => {
        await loadRome();
        const until = field('StsPeterPaulAp', 'until_year');
        until.focus();
        typeInto(until, '2');
        // Something draws the editor while the year is unfinished (here, the auth state arriving).
        document.dispatchEvent(new Event('auth:logout'));
        const redrawn = field('StsPeterPaulAp', 'until_year');
        expect(document.activeElement).toBe(redrawn);
        expect(redrawn.classList.contains('is-invalid')).toBe(false);
        leave(redrawn);
        expect(redrawn.classList.contains('is-invalid')).toBe(true);
        typeInto(redrawn, '');
        expect(redrawn.classList.contains('is-invalid')).toBe(false);
    });

    it('keeps an unreadable year\'s error hidden while typing when the editor is drawn again', async () => {
        await loadRome();
        const until = field('StsPeterPaulAp', 'until_year');
        until.focus();
        Object.defineProperty(until, 'validity', { configurable: true, value: { badInput: true, valid: false } });
        typeInto(until, '');
        expect(until.classList.contains('is-invalid')).toBe(false);
        document.dispatchEvent(new Event('auth:logout'));
        expect(field('StsPeterPaulAp', 'until_year')).toBe(until);
        expect(until.classList.contains('is-invalid')).toBe(false);
        leave(until);
        expect(until.classList.contains('is-invalid')).toBe(true);
        delete until.validity;
        typeInto(until, '');
        expect(until.classList.contains('is-invalid')).toBe(false);
    });

    it('keeps a loaded grade outside the patron grades on offer after it is changed and the editor redrawn', async () => {
        await loadRome();
        const gradeValues = () => [...field('DedicationLateran', 'grade').options].map(o => o.value);
        expect(gradeValues()).toEqual(['3', '4', '5', '6']);
        typeInto(field('DedicationLateran', 'grade'), '4');
        document.dispatchEvent(new Event('auth:logout'));
        expect(field('DedicationLateran', 'grade').value).toBe('4');
        expect(gradeValues()).toEqual(['3', '4', '5', '6']);
    });

    it('keeps the other year field\'s new error hidden too while typing when the editor is drawn again', async () => {
        await loadRome();
        typeInto(field('StsPeterPaulAp', 'until_year'), '2023');
        leave(field('StsPeterPaulAp', 'until_year'));
        const since = field('StsPeterPaulAp', 'since_year');
        since.focus();
        // A since year after the until year: the until field's error waits until the since field is left.
        typeInto(since, '2030');
        document.dispatchEvent(new Event('auth:logout'));
        expect(field('StsPeterPaulAp', 'until_year').classList.contains('is-invalid')).toBe(false);
        expect(field('StsPeterPaulAp', 'since_year').classList.contains('is-invalid')).toBe(false);
        leave(field('StsPeterPaulAp', 'since_year'));
        expect(field('StsPeterPaulAp', 'until_year').classList.contains('is-invalid')).toBe(true);
    });

    it('shows no year error while typing, only once the field is left', async () => {
        await loadRome();
        const until = field('StsPeterPaulAp', 'until_year');
        // "2" on its way to "2040": below the since year, but not an error yet.
        typeInto(until, '2');
        expect(until.classList.contains('is-invalid')).toBe(false);
        expect(until.hasAttribute('aria-invalid')).toBe(false);
        typeInto(until, '2040');
        leave(until);
        expect(until.classList.contains('is-invalid')).toBe(false);

        // Correcting the since year clears an until error already shown.
        const since = field('StsPeterPaulAp', 'since_year');
        typeInto(since, '1990');
        leave(since);
        typeInto(until, '1980');
        leave(until);
        expect(until.classList.contains('is-invalid')).toBe(true);
        typeInto(since, '1975');
        expect(until.classList.contains('is-invalid')).toBe(false);
    });

    it('follows the locale selection: a locale added shows an empty title column, a removed one is not saved', async () => {
        await loadRome();
        typeInto(field('StsPeterPaulAp', 'title', 'it_IT'), 'Titolo digitato');
        await keepLocale('de_DE', true);
        expect(field('StsPeterPaulAp', 'title', 'de_DE')?.value).toBe('');
        expect(field('StsPeterPaulAp', 'title', 'de_DE')?.disabled).toBe(false);
        // A re-render keeps what was typed: the state, not the DOM, holds it.
        expect(field('StsPeterPaulAp', 'title', 'it_IT').value).toBe('Titolo digitato');

        await keepLocale('en_US', false);
        expect(field('StsPeterPaulAp', 'title', 'en_US')).toBeNull();
        const { body } = await save();
        expect(body.metadata.locales).toEqual(['it_IT', 'de_DE']);
        expect(Object.keys(body.i18n).sort()).toEqual(['de_DE', 'it_IT']);
        expect(body.i18n.it_IT.StsPeterPaulAp).toBe('Titolo digitato');
    });

    it('disables the title inputs of a locale whose names failed to load', async () => {
        served.otherEnUSFails = true;
        await chooseDiocese(OTHER_NAME);
        expect(field('StMartinPope', 'title', 'en_US')?.disabled).toBe(true);
        expect(field('StMartinPope', 'title', 'it_IT')?.disabled).toBe(false);
        expect(field('StMartinPope', 'title', 'it_IT').value).toBe('San Martino, patrono');
    });

    it('drops unsaved patron edits on a locale reload', async () => {
        await loadRome();
        typeInto(field('StsPeterPaulAp', 'title', 'en_US'), 'Typed, never saved');
        await chooseLocale('en_US');
        await chooseLocale('it_IT');

        const { body } = await save();
        expect(body.i18n.en_US.StsPeterPaulAp).toBe(PETER_EN);
    });

    it('shows the add button for a new diocese, and still refuses an empty save', async () => {
        const metadataBefore = structuredClone(LitCalMetadata);
        onTestFinished(() => {
            globalThis.LitCalMetadata = metadataBefore;
        });
        LitCalMetadata.diocesan_calendars = LitCalMetadata.diocesan_calendars.filter(el => el.calendar_id !== OTHER_ID);
        LitCalMetadata.diocesan_calendars_keys = LitCalMetadata.diocesan_calendars_keys.filter(el => el !== OTHER_ID);
        await chooseDiocese('Nowhere');
        await chooseDiocese(OTHER_NAME);

        const list = document.getElementById('diocesanPatronCelebrations');
        expect(list.hidden).toBe(false);
        expect(list.querySelector('#addDiocesanPatron')).not.toBeNull();
        expect(list.querySelectorAll('tbody tr')).toHaveLength(0);

        const writesBefore = writes.length;
        await save();
        expect(writes).toHaveLength(writesBefore);
        expect(toastr.error).toHaveBeenLastCalledWith(Messages['Add at least one liturgical event before saving'], 'Error');
    });
});

describe('extending.js — adding a diocese\'s patron rows through the pop-up (issue #702)', () => {
    afterEach(() => {
        served.rows = servedRows;
        served.enUS = () => EN_US;
        globalThis.Auth = { isAuthenticated: () => true, refreshToken: vi.fn() };
    });

    const THIS_YEAR = new Date().getUTCFullYear();
    const chooseDiocese = async name => {
        const input = document.getElementById('diocesanCalendarDioceseName');
        input.value = name;
        input.dispatchEvent(new Event('change', { bubbles: true }));
        await settle();
    };
    const loadRome = async () => {
        await chooseDiocese('Nowhere');
        await chooseDiocese(DIOCESE_NAME);
    };
    const modal = () => document.getElementById('makePatronActionPrompt');
    const promptInput = () => modal().querySelector('.existingLiturgicalEventName');
    const modalEvent = (type, relatedTarget) => {
        const ev = new Event(type, { bubbles: true });
        Object.defineProperty(ev, 'relatedTarget', { value: relatedTarget });
        modal().dispatchEvent(ev);
    };
    /** Opens the pop-up as Bootstrap does: the add button is the event's relatedTarget. Its list may be fetched. */
    const openFromAddButton = async () => {
        modalEvent('show.bs.modal', document.getElementById('addDiocesanPatron'));
        await settle();
    };
    const closePrompt = () => modalEvent('hidden.bs.modal', null);
    const candidates = () => Array.from(document.querySelectorAll('#diocesanPatronCandidatesList option'), option => option.value);
    const choose = value => {
        promptInput().value = value;
        promptInput().dispatchEvent(new Event('change', { bubbles: true }));
    };
    const designate = () => document.getElementById('designatePatronButton').dispatchEvent(new Event('click', { bubbles: true }));
    const addThroughPrompt = async value => {
        await openFromAddButton();
        choose(value);
        designate();
        closePrompt();
    };
    const patronRow = key => document.querySelector(`#diocesanPatronCelebrations tr[data-event-key="${key}"]`);
    const field = (key, name, locale) => patronRow(key)?.querySelector(
        locale === undefined ? `[data-field="${name}"]` : `[data-field="${name}"][data-locale="${locale}"]`
    );
    const savedPatrons = body => body.litcal.filter(row => row.metadata.action === 'makePatron');
    /** A patron row says why it exists, or it is not saved (API #1256). */
    const giveReason = key => {
        field(key, 'reason').value = 'Patron of the diocese.';
        field(key, 'reason').dispatchEvent(new Event('input', { bubbles: true }));
    };

    it('adds a patron celebration from the pop-up, at its catalog grade, from this year', async () => {
        await loadRome();
        await openFromAddButton();
        expect(modal().dataset.patronTarget).toBe('diocesan');
        expect(promptInput().getAttribute('list')).toBe('diocesanPatronCandidatesList');
        expect(promptInput().required).toBe(true);
        expect(candidates()).not.toContain('StMartinPope');
        expect(candidates()).toContain('StAgnes');

        // A celebration that is not offered cannot be chosen.
        choose('StMartinPope');
        expect(document.getElementById('designatePatronButton').disabled).toBe(true);
        choose('StAgnes');
        expect(document.getElementById('designatePatronButton').disabled).toBe(false);
        designate();
        closePrompt();

        expect(field('StAgnes', 'grade').value).toBe('3');
        expect(field('StAgnes', 'since_year').value).toBe(String(THIS_YEAR));
        expect(field('StAgnes', 'until_year').value).toBe('');

        // A grade above a solemnity's is brought down to it.
        await addThroughPrompt('StJoseph');
        expect(field('StJoseph', 'grade').value).toBe('6');

        giveReason('StAgnes');
        giveReason('StJoseph');
        const { method, body } = await save();
        expect(method).toBe('PATCH');
        const patrons = savedPatrons(body);
        expect(patrons.at(-2)).toEqual({
            liturgical_event: { event_key: 'StAgnes', grade: 3 },
            metadata:         { action: 'makePatron', since_year: THIS_YEAR, form_rownum: 3, reason: 'Patron of the diocese.' }
        });
        expect(patrons.at(-1).metadata.form_rownum).toBe(patrons.length - 1);
    });

    it('does not offer the diocese\'s own celebrations', async () => {
        await loadRome();
        await openFromAddButton();
        const ownKeys = servedRows().filter(row => row.metadata.action !== 'makePatron').map(row => row.liturgical_event.event_key);
        for (const key of ownKeys) {
            expect(candidates()).not.toContain(key);
        }
        expect(candidates()).toContain('StAgnes');
        closePrompt();
    });

    it('offers a removed celebration again, with empty titles', async () => {
        served.enUS = () => ({ ...EN_US, StMartinPope: 'Saint Martin, patron of Rome' });
        await loadRome();
        expect(field('StMartinPope', 'title', 'en_US').value).toBe('Saint Martin, patron of Rome');
        patronRow('StMartinPope').querySelector('.removePatronRow').dispatchEvent(new Event('click', { bubbles: true }));

        await openFromAddButton();
        expect(candidates()).toContain('StMartinPope');
        choose('StMartinPope');
        designate();
        closePrompt();
        expect(field('StMartinPope', 'title', 'it_IT').value).toBe('');
        expect(field('StMartinPope', 'title', 'en_US').value).toBe('');

        const { body } = await save();
        for (const names of Object.values(body.i18n)) {
            expect(names).not.toHaveProperty('StMartinPope');
        }
    });

    it('creates a calendar of patron rows alone', async () => {
        const metadataBefore = structuredClone(LitCalMetadata);
        onTestFinished(() => {
            globalThis.LitCalMetadata = metadataBefore;
        });
        LitCalMetadata.diocesan_calendars = LitCalMetadata.diocesan_calendars.filter(el => el.calendar_id !== OTHER_ID);
        LitCalMetadata.diocesan_calendars_keys = LitCalMetadata.diocesan_calendars_keys.filter(el => el !== OTHER_ID);
        await chooseDiocese('Nowhere');
        await chooseDiocese(OTHER_NAME);

        await addThroughPrompt('StAgnes');
        giveReason('StAgnes');
        const { method, body } = await save();
        expect(method).toBe('PUT');
        expect(body.litcal).toEqual([{
            liturgical_event: { event_key: 'StAgnes', grade: 3 },
            metadata:         { action: 'makePatron', since_year: THIS_YEAR, form_rownum: 0, reason: 'Patron of the diocese.' }
        }]);
        expect(Object.keys(body.i18n).sort()).toEqual([...body.metadata.locales].sort());
        for (const names of Object.values(body.i18n)) {
            expect(names).toEqual({});
        }
    });

    it('refuses a dated row named as a patron celebration, rather than save the key twice', async () => {
        const metadataBefore = structuredClone(LitCalMetadata);
        onTestFinished(() => {
            globalThis.LitCalMetadata = metadataBefore;
        });
        LitCalMetadata.diocesan_calendars = LitCalMetadata.diocesan_calendars.filter(el => el.calendar_id !== OTHER_ID);
        LitCalMetadata.diocesan_calendars_keys = LitCalMetadata.diocesan_calendars_keys.filter(el => el !== OTHER_ID);
        await chooseDiocese('Nowhere');
        await chooseDiocese(OTHER_NAME);
        await addThroughPrompt('StAgnes');
        toastr.error.mockClear();

        const nameInput = document.querySelector('.carousel-item .litEventName');
        nameInput.value = 'St Agnes';
        nameInput.dispatchEvent(new Event('change', { bubbles: true }));
        await settle();
        expect(nameInput.value).toBe('');
        expect(nameInput.classList.contains('is-invalid')).toBe(true);
        expect(toastr.error).toHaveBeenLastCalledWith(Messages['Event key is a patron celebration'], 'Error');

        giveReason('StAgnes');
        const { method, body } = await save();
        expect(method).toBe('PUT');
        expect(body.litcal.map(row => row.liturgical_event.event_key)).toEqual(['StAgnes']);
    });

    it('keeps a dated row\'s name when renaming it as a patron celebration is refused', async () => {
        const metadataBefore = structuredClone(LitCalMetadata);
        onTestFinished(() => {
            globalThis.LitCalMetadata = metadataBefore;
        });
        LitCalMetadata.diocesan_calendars = LitCalMetadata.diocesan_calendars.filter(el => el.calendar_id !== OTHER_ID);
        LitCalMetadata.diocesan_calendars_keys = LitCalMetadata.diocesan_calendars_keys.filter(el => el !== OTHER_ID);
        await chooseDiocese('Nowhere');
        await chooseDiocese(OTHER_NAME);
        const nameInput = document.querySelector('.carousel-item .litEventName');
        nameInput.value = 'Local Feast';
        nameInput.dispatchEvent(new Event('change', { bubbles: true }));
        await settle();
        await addThroughPrompt('StAgnes');
        toastr.error.mockClear();

        nameInput.value = 'St Agnes';
        nameInput.dispatchEvent(new Event('change', { bubbles: true }));
        await settle();
        expect(toastr.error).toHaveBeenLastCalledWith(Messages['Event key is a patron celebration'], 'Error');
        expect(nameInput.value).toBe('Local Feast');
        expect(nameInput.classList.contains('is-invalid')).toBe(false);

        giveReason('StAgnes');
        const { body } = await save();
        expect(body.litcal.map(row => row.liturgical_event.event_key).sort()).toEqual(['LocalFeast', 'StAgnes']);
        expect(body.i18n[body.metadata.locales[0]].LocalFeast).toBe('Local Feast');
    });

    it('leaves the national pop-up\'s list as it was', async () => {
        await loadRome();
        await openFromAddButton();
        closePrompt();

        expect(modal().dataset.patronTarget).toBeUndefined();
        expect(promptInput().getAttribute('list')).toBe('existingLiturgicalEventsList');
        expect(promptInput().required).toBe(false);
        const warning = modal().querySelector('.text-warning');
        // A value of the national list is found there: no warning, and the button is enabled.
        choose('StMartinPope');
        expect(document.getElementById('designatePatronButton').disabled).toBe(false);
        expect(warning.classList.contains('d-none')).toBe(true);
        // One only the diocesan list had is looked up in the national list, and not found there.
        choose('StAgnes');
        expect(warning.classList.contains('d-block')).toBe(true);
        closePrompt();
    });

    it('focuses the next row\'s remove button after a remove, else the previous one\'s, else the add button', async () => {
        await loadRome();
        const removeOf = key => patronRow(key).querySelector('.removePatronRow');
        const clickRemove = key => {
            removeOf(key).focus();
            removeOf(key).dispatchEvent(new Event('click', { bubbles: true }));
        };
        clickRemove('StsPeterPaulAp');
        expect(document.activeElement).toBe(removeOf('DedicationLateran'));
        clickRemove('DedicationLateran');
        expect(document.activeElement).toBe(removeOf('StMartinPope'));
        clickRemove('StMartinPope');
        expect(document.activeElement).toBe(document.getElementById('addDiocesanPatron'));
    });

    it('focuses the new row\'s first title input after an add', async () => {
        await loadRome();
        await addThroughPrompt('StAgnes');
        expect(document.activeElement).toBe(field('StAgnes', 'title', 'it_IT'));
    });

    it('keeps the focus and the caret in the field being edited when the editor is drawn again', async () => {
        await loadRome();
        const title = field('StsPeterPaulAp', 'title', 'it_IT');
        title.focus();
        title.setSelectionRange(5, 5);
        const select = document.getElementById('diocesanCalendarLocales');
        select.querySelector('option[value="de_DE"]').selected = true;
        select.dispatchEvent(new CustomEvent('change', { bubbles: true, cancelable: true }));
        await settle();

        const redrawn = field('StsPeterPaulAp', 'title', 'it_IT');
        expect(redrawn).not.toBe(title);
        expect(document.activeElement).toBe(redrawn);
        expect(redrawn.selectionStart).toBe(5);
        select.querySelector('option[value="de_DE"]').selected = false;
        select.dispatchEvent(new CustomEvent('change', { bubbles: true, cancelable: true }));
        await settle();
    });

    it('disables the add button while a load is pending, and while the user is not authenticated', async () => {
        await chooseDiocese('Nowhere');
        served.holdNextCalendarGet = true;
        await chooseDiocese(DIOCESE_NAME);
        expect(document.getElementById('addDiocesanPatron').disabled).toBe(true);
        served.release();
        await settle();
        expect(document.getElementById('addDiocesanPatron').disabled).toBe(false);

        globalThis.Auth = { isAuthenticated: () => false, refreshToken: vi.fn() };
        document.dispatchEvent(new Event('auth:logout'));
        expect(document.getElementById('addDiocesanPatron').disabled).toBe(true);
        expect(document.getElementById('addDiocesanPatron').classList.contains('d-none')).toBe(true);
        globalThis.Auth = { isAuthenticated: () => true, refreshToken: vi.fn() };
        document.dispatchEvent(new Event('auth:login'));
        expect(document.getElementById('addDiocesanPatron').disabled).toBe(false);
        expect(document.getElementById('addDiocesanPatron').classList.contains('d-none')).toBe(false);
    });

    it('offers the nation\'s celebrations, at their catalog grade', async () => {
        await loadRome();
        await openFromAddButton();
        expect(candidates()).toContain(NATIONAL_ONLY.event_key);
        expect(candidates()).toContain('StAgnes');
        expect(candidates()).not.toContain('StMartinPope');
        choose(NATIONAL_ONLY.event_key);
        designate();
        closePrompt();
        expect(field(NATIONAL_ONLY.event_key, 'grade').value).toBe(String(NATIONAL_ONLY.grade));
        expect(patronRow(NATIONAL_ONLY.event_key).cells[0].textContent).toBe(NATIONAL_ONLY.name);
    });

    it('loads the nation\'s catalog once the diocese and locale are known, before the pop-up opens', async () => {
        const chooseLocale = async locale => {
            const localeSelect = document.getElementById('currentLocalizationDiocesan');
            localeSelect.value = locale;
            localeSelect.dispatchEvent(new Event('change', { bubbles: true }));
            await settle();
        };
        // fr_FR, which no test before has loaded a national catalog in.
        await loadRome();
        const localeSelect = document.getElementById('currentLocalizationDiocesan');
        localeSelect.append(new Option('French (France)', 'fr_FR'));
        onTestFinished(async () => {
            await chooseLocale('it_IT');
            localeSelect.querySelector('option[value="fr_FR"]')?.remove();
        });
        served.nationalEventsRequests = [];
        await chooseLocale('fr_FR');
        expect(localeSelect.value).toBe('fr_FR');
        expect(served.nationalEventsRequests).toEqual(['fr-FR']);

        // The pop-up finds it there: no second request, and the nation's own celebrations offered at once.
        await openFromAddButton();
        expect(served.nationalEventsRequests).toEqual(['fr-FR']);
        expect(candidates()).toContain(NATIONAL_ONLY.event_key);
        closePrompt();
    });

    it('names the rows by the nation\'s catalog once the pop-up has loaded it', async () => {
        const chooseLocale = async locale => {
            const localeSelect = document.getElementById('currentLocalizationDiocesan');
            localeSelect.value = locale;
            localeSelect.dispatchEvent(new Event('change', { bubbles: true }));
            await settle();
        };
        // A patron row of Italy's own celebration, in pt_PT, which no other test loads a catalog in.
        served.rows = () => [...servedRows(), {
            liturgical_event: { event_key: NATIONAL_ONLY.event_key, grade: 4 },
            metadata:         { action: 'makePatron', form_rownum: 3, since_year: 1980 }
        }];
        await loadRome();
        const localeSelect = document.getElementById('currentLocalizationDiocesan');
        localeSelect.append(new Option('Portuguese (Portugal)', 'pt_PT'));
        onTestFinished(async () => {
            served.nationalEventsFail = false;
            served.rows = servedRows;
            await chooseLocale('it_IT');
            localeSelect.querySelector('option[value="pt_PT"]')?.remove();
        });
        served.nationalEventsFail = true;
        await chooseLocale('pt_PT');
        const nameCell = () => patronRow(NATIONAL_ONLY.event_key)?.querySelector('td');
        // The prefetch failed: the row is named by a catalog in another locale.
        expect(nameCell()?.textContent).not.toBe(NATIONAL_ONLY_PT);

        served.nationalEventsFail = false;
        await openFromAddButton();
        expect(nameCell()?.textContent).toBe(NATIONAL_ONLY_PT);
        closePrompt();
    });

    it('keeps a new row\'s starting grade on offer, and forgets a removed row\'s', async () => {
        // StAgnes loaded at grade 2, which its catalog grade (3) is not.
        served.rows = () => [...servedRows(), {
            liturgical_event: { event_key: 'StAgnes', grade: 2 },
            metadata:         { action: 'makePatron', form_rownum: 3, since_year: 1980 }
        }];
        await loadRome();
        const gradeValues = key => [...patronRow(key).querySelector('[data-field="grade"]').options].map(o => o.value);
        expect(gradeValues('StAgnes')).toEqual(['2', '3', '4', '6']);
        patronRow('StAgnes').querySelector('.removePatronRow').dispatchEvent(new Event('click', { bubbles: true }));
        await addThroughPrompt('StAgnes');
        // Designated again, it starts at its catalog grade, and the grade it was loaded with is gone.
        expect(patronRow('StAgnes').querySelector('[data-field="grade"]').value).toBe('3');
        expect(gradeValues('StAgnes')).toEqual(['3', '4', '6']);

        // Added at a grade outside the patron grades, a row keeps it on offer once changed and redrawn.
        await addThroughPrompt('Transfiguration');
        expect(gradeValues('Transfiguration')).toEqual(['3', '4', '5', '6']);
        const grade = patronRow('Transfiguration').querySelector('[data-field="grade"]');
        grade.value = '6';
        grade.dispatchEvent(new Event('input', { bubbles: true }));
        document.dispatchEvent(new Event('auth:logout'));
        expect(gradeValues('Transfiguration')).toEqual(['3', '4', '5', '6']);
        expect(patronRow('Transfiguration').querySelector('[data-field="grade"]').value).toBe('6');
    });

    it('falls back to the General Roman Calendar when the national catalog fails', async () => {
        const chooseLocale = async locale => {
            const localeSelect = document.getElementById('currentLocalizationDiocesan');
            localeSelect.value = locale;
            localeSelect.dispatchEvent(new Event('change', { bubbles: true }));
            await settle();
        };
        // es_ES, which no test before has loaded a national catalog in.
        await loadRome();
        const localeSelect = document.getElementById('currentLocalizationDiocesan');
        localeSelect.append(new Option('Spanish (Spain)', 'es_ES'));
        onTestFinished(async () => {
            served.nationalEventsFail = false;
            await chooseLocale('it_IT');
            localeSelect.querySelector('option[value="es_ES"]')?.remove();
        });
        served.nationalEventsRequests = [];
        served.nationalEventsFail = true;
        await chooseLocale('es_ES');
        expect(localeSelect.value).toBe('es_ES');
        // The prefetch, on choosing the locale, failed: it is not tried again on each redraw, and
        // the pop-up asks again.
        expect(served.nationalEventsRequests).toEqual(['es-ES']);
        toastr.warning.mockClear();
        await openFromAddButton();
        expect(served.nationalEventsRequests).toEqual(['es-ES', 'es-ES']);
        expect(toastr.warning).toHaveBeenCalledWith(Messages['Patron candidates national unavailable'], Messages.Warning);
        expect(candidates()).toContain('StAgnes');
        expect(candidates()).not.toContain(NATIONAL_ONLY.event_key);
        closePrompt();

        // A failure is not kept: the next open asks again, and the button waits for the answer.
        served.nationalEventsFail = false;
        modalEvent('show.bs.modal', document.getElementById('addDiocesanPatron'));
        expect(promptInput().getAttribute('aria-busy')).toBe('true');
        expect(promptInput().placeholder).toBe(Messages['Loading celebrations']);
        choose('StAgnes');
        expect(document.getElementById('designatePatronButton').disabled).toBe(true);
        await settle();
        expect(promptInput().hasAttribute('aria-busy')).toBe(false);
        expect(promptInput().placeholder).toBe('');
        expect(candidates()).toContain(NATIONAL_ONLY.event_key);
        expect(document.getElementById('designatePatronButton').disabled).toBe(false);
        closePrompt();
    });

    it('words the pop-up for a patron, without offering to create one, and gives the national wording back', async () => {
        await loadRome();
        const label = () => modal().querySelector('label[for="existingLiturgicalEventName_0"]');
        const warning = modal().querySelector('.text-warning');
        await openFromAddButton();
        expect(label().textContent).toBe(Messages['Choose a patron celebration']);
        choose('StMartinPope');
        expect(promptInput().classList.contains('is-invalid')).toBe(true);
        const feedback = modal().querySelector('.invalid-feedback');
        expect(feedback?.textContent).toBe(Messages['Patron celebration not in list']);
        expect(promptInput().nextElementSibling).toBe(feedback);
        // Told to assistive technology: the input is invalid, and the error describes it.
        expect(promptInput().getAttribute('aria-invalid')).toBe('true');
        expect(document.getElementById(promptInput().getAttribute('aria-describedby'))).toBe(feedback);
        expect(warning.classList.contains('d-none')).toBe(true);
        expect(warning.classList.contains('d-block')).toBe(false);
        closePrompt();

        expect(label().textContent).toBe(NATIONAL_PROMPT_LABEL);
        expect(modal().querySelector('.invalid-feedback')).toBeNull();
        expect(promptInput().hasAttribute('aria-busy')).toBe(false);
        expect(promptInput().hasAttribute('placeholder')).toBe(false);
        expect(Object.keys(label().dataset)).toEqual([]);
        expect(promptInput().hasAttribute('aria-invalid')).toBe(false);
        expect(promptInput().hasAttribute('aria-describedby')).toBe(false);
        expect(promptInput().dataset.nationalDescribedby).toBeUndefined();
    });

    it('draws the add button again once the auth state is known', async () => {
        await loadRome();
        globalThis.Auth = { isAuthenticated: () => false, refreshToken: vi.fn() };
        document.dispatchEvent(new Event('auth:logout'));
        expect(document.getElementById('addDiocesanPatron').disabled).toBe(true);
        // The page learns the state from /auth/me after the editor was drawn, and marks the body.
        globalThis.Auth = { isAuthenticated: () => true, refreshToken: vi.fn() };
        document.body.classList.add('auth-ready');
        await settle();
        expect(document.getElementById('addDiocesanPatron').disabled).toBe(false);
        expect(document.getElementById('addDiocesanPatron').classList.contains('d-none')).toBe(false);
    });

    it('heads the first column "Celebration"', async () => {
        await loadRome();
        expect(document.querySelector('#diocesanPatronCelebrations thead th').textContent).toBe(Messages.Celebration);
    });
});

describe('extending.js — adding a change to a Roman diocese\'s celebrations through the pop-up', () => {
    const prompt = () => document.getElementById('diocesanPropertyPrompt');
    const promptEvent = type => {
        const ev = new Event(type, { bubbles: true });
        Object.defineProperty(ev, 'relatedTarget', { value: type === 'show.bs.modal' ? document.getElementById('addDiocesanPropertyChange') : null });
        prompt().dispatchEvent(ev);
    };
    const candidates = () => Array.from(document.querySelectorAll('#diocesanPropertyCandidatesList option'), option => option.value);

    it('offers the nation\'s celebrations, as the patron pop-up does, but the diocese\'s dated and patron ones', async () => {
        const input = document.getElementById('diocesanCalendarDioceseName');
        input.value = 'Nowhere';
        input.dispatchEvent(new Event('change', { bubbles: true }));
        await settle();
        await loadDiocese();
        promptEvent('show.bs.modal');
        await settle();

        expect(candidates()).toContain(NATIONAL_ONLY.event_key);
        expect(candidates()).toContain('StAgnes');
        for (const row of servedRows()) {
            expect(candidates()).not.toContain(row.liturgical_event.event_key);
        }
        promptEvent('hidden.bs.modal');
    });

    it('keeps a dated row\'s name when renaming it as a celebration with property lines is refused', async () => {
        const metadataBefore = structuredClone(LitCalMetadata);
        onTestFinished(() => {
            globalThis.LitCalMetadata = metadataBefore;
        });
        LitCalMetadata.diocesan_calendars = LitCalMetadata.diocesan_calendars.filter(el => el.calendar_id !== OTHER_ID);
        LitCalMetadata.diocesan_calendars_keys = LitCalMetadata.diocesan_calendars_keys.filter(el => el !== OTHER_ID);
        for (const name of ['Nowhere', OTHER_NAME]) {
            const dioceseInput = document.getElementById('diocesanCalendarDioceseName');
            dioceseInput.value = name;
            dioceseInput.dispatchEvent(new Event('change', { bubbles: true }));
            await settle();
        }
        const nameInput = document.querySelector('.carousel-item .litEventName');
        nameInput.value = 'Local Feast';
        nameInput.dispatchEvent(new Event('change', { bubbles: true }));
        await settle();
        promptEvent('show.bs.modal');
        await settle();
        const celebration = document.getElementById('diocesanPropertyCelebration');
        celebration.value = 'StAgnes';
        celebration.dispatchEvent(new Event('input', { bubbles: true }));
        document.getElementById('diocesanPropertyToChange').value = 'grade';
        document.getElementById('diocesanPropertyPromptAdd').dispatchEvent(new Event('click', { bubbles: true }));
        promptEvent('hidden.bs.modal');
        await settle();
        expect(document.querySelector('#diocesanPropertyRows tr[data-event-key="StAgnes"]')).not.toBeNull();
        toastr.error.mockClear();

        nameInput.value = 'St Agnes';
        nameInput.dispatchEvent(new Event('change', { bubbles: true }));
        await settle();
        expect(toastr.error).toHaveBeenLastCalledWith(Messages['Event key has property changes'], 'Error');
        expect(nameInput.value).toBe('Local Feast');
        expect(nameInput.classList.contains('is-invalid')).toBe(false);
        expect(nameInput.dataset.valuewas).toBe('LocalFeast');
    });
});
