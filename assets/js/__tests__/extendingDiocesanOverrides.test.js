/**
 * The diocesan overrides of the national settings (PR #743): a diocese chosen after another one
 * does not inherit the other's overrides, and an override cleared is removed on save, even the
 * last one. Same fixture and harness as extendingDiocesanDisposition.test.js.
 */

import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';

// extending.js reads all of these at MODULE level (the Messages destructure, the
// EventsCollection seeding, the /missals fetch), so they must exist before the
// dynamic import in beforeAll resolves. In the browser they are `const`
// declarations in classic scripts emitted by layout/footer.php and extending.php.
vi.hoisted(() => {
    globalThis.EventsUrl       = 'http://localhost:8000/events';
    globalThis.MissalsUrl      = 'http://localhost:8000/missals';
    globalThis.RegionalDataUrl = 'http://localhost:8000/data';
    globalThis.LiturgicalEventCollection = [];
});

/** The stored diocese, with an override of its own, and another one without a calendar. */
const DIOCESE_NAME = 'Diocese of Testville';
const DIOCESE_ID   = 'testville_us';
const OTHER_NAME   = 'Diocese of Otherville';
const OTHER_ID     = 'otherville_us';

/** Fixture mirroring the ids extending.php?choice=diocesan renders. */
const FIXTURE_HTML = `
    <div id="overlay" class="hidden"></div>

    <select id="diocesanCalendarNationalDependency"><option value="US" selected>United States</option></select>
    <input type="text" id="diocesanCalendarDioceseName" list="DiocesesList" value="">
    <datalist id="DiocesesList">
        <option value="${DIOCESE_NAME}" data-value="${DIOCESE_ID}"></option>
        <option value="${OTHER_NAME}" data-value="${OTHER_ID}"></option>
    </datalist>

    <ul id="diocesanCalendarDefinitionCardLinks" class="diocesan-disabled"></ul>
    <div id="carouselExampleIndicators" class="diocesan-disabled"></div>
    <div id="diocesanOverridesContainer" class="diocesan-disabled"></div>

    <select class="calendarLocales currentLocalizationChoices" id="currentLocalizationChoices">
        <option value="en_US" selected>English (United States)</option>
    </select>
    <select class="calendarLocales" id="diocesanCalendarLocales" multiple>
        <option value="en_US" selected>English (United States)</option>
    </select>
    <select id="diocesanCalendarTimezone"><option value="America/New_York" selected>America/New_York</option></select>
    <input type="text" id="diocesanCalendarGroup" value="">

    <div class="carousel-item"><form><div class="row"><input class="litEventName" value="Saint Testville" data-valuewas=""></div></form></div>

    <form id="diocesanOverridesForm">
        <select id="diocesanCalendarOverrideEpiphany"><option value="" selected></option><option value="HOLY_MONDAY">Holy Monday</option><option value="JAN6">Jan 6</option></select>
        <select id="diocesanCalendarOverrideAscension"><option value="" selected></option><option value="HOLY_MONDAY">Holy Monday</option><option value="JAN6">Jan 6</option></select>
        <select id="diocesanCalendarOverrideCorpusChristi"><option value="" selected></option><option value="HOLY_MONDAY">Holy Monday</option><option value="JAN6">Jan 6</option></select>
        <select id="diocesanCalendarOverrideAssumption"><option value="" selected></option><option value="HOLY_MONDAY">Holy Monday</option><option value="JAN6">Jan 6</option></select>
        <select id="diocesanCalendarOverrideAllSaints"><option value="" selected></option><option value="HOLY_MONDAY">Holy Monday</option><option value="JAN6">Jan 6</option></select>
        <select id="diocesanCalendarOverrideChrismMass"><option value="" selected></option><option value="HOLY_MONDAY">Holy Monday</option><option value="JAN6">Jan 6</option></select>
    </form>

    <button type="button" id="saveDiocesanCalendar_btn" disabled>Save</button>
    <button type="button" id="removeExistingDiocesanDataBtn" disabled>Remove</button>
`;


const freshMetadata = () => ({
    diocesan_calendars:      [{ calendar_id: DIOCESE_ID, diocese: DIOCESE_NAME, nation: 'US', locales: ['en_US'], timezone: 'America/New_York' }],
    diocesan_calendars_keys: [DIOCESE_ID],
    national_calendars:      [{ calendar_id: 'US', dioceses: [DIOCESE_ID] }],
    national_calendars_keys: ['US'],
    wider_regions:           [],
    wider_regions_keys:      []
});

/** The stored calendar the GET answers with. */
const storedCalendar = () => ({
    litcal:   [],
    settings: { chrism_mass: 'HOLY_MONDAY' },
    metadata: { diocese_id: DIOCESE_ID, diocese_name: DIOCESE_NAME, nation: 'US', locales: ['en_US'], timezone: 'America/New_York' }
});

let toastr;
let writeRequest;
/** Set by a test: the stored diocese's next GET answers 404, as after someone else deleted it. */
let storedGone;

function installGlobals() {
    document.body.innerHTML = FIXTURE_HTML;
    globalThis.LitCalMetadata = freshMetadata();
    globalThis.Messages = {
        LOCALE:                        'en_US',
        LOCALE_WITH_REGION:            'en_US',
        AvailableLocales:              { en: 'English' },
        AvailableLocalesWithRegion:    { en_US: 'English (United States)' },
        CountriesWithCatholicDioceses: { US: 'United States' },
        DiocesesList:                  [{ country_iso: 'US', dioceses: [
            { diocese_id: DIOCESE_ID, diocese_name: DIOCESE_NAME, province: 'Testland' },
            { diocese_id: OTHER_ID, diocese_name: OTHER_NAME, province: 'Testland' }
        ] }],
        Success:                       'Success',
        Error:                         'Error',
        Warning:                       'Warning',
        'Modal - Delete diocesan calendar': 'Delete diocesan calendar',
        'If you choose':               'If you choose to delete this calendar…',
        CancelButton:                  'Cancel',
        DeleteCalendarButton:          'Delete calendar'
    };
    toastr = { options: {}, success: vi.fn(), info: vi.fn(), warning: vi.fn(() => ({ attr() {} })), error: vi.fn() };
    globalThis.toastr = toastr;
    globalThis.Auth = { isAuthenticated: () => true, refreshToken: vi.fn() };
    globalThis.bootstrap = {
        Carousel: class { static getInstance() { return { to() {} }; } },
        Modal:    { getInstance: () => null, getOrCreateInstance: () => ({ show() {}, hide() {} }) }
    };
    const jqStub = () => {
        const chain = { multiselect: () => chain, prop: () => chain, val: () => chain };
        return chain;
    };
    globalThis.$ = jqStub;
    globalThis.jQuery = jqStub;

    writeRequest = undefined;
    storedGone = false;
    globalThis.fetch = vi.fn(async (input) => {
        const request = input instanceof Request ? input : new Request(input);
        if (request.method === 'GET') {
            if (request.url.includes(`/data/diocese/${DIOCESE_ID}`) && storedGone) {
                return { ok: false, status: 404, statusText: 'Not Found', url: request.url, json: async () => ({}) };
            }
            if (request.url.includes(`/data/diocese/${DIOCESE_ID}`)) {
                return { ok: true, status: 200, json: async () => storedCalendar() };
            }
            if (request.url.includes(`/data/diocese/${OTHER_ID}`)) {
                return { ok: false, status: 404, statusText: 'Not Found', url: request.url, json: async () => ({}) };
            }
            return { ok: true, status: 200, json: async () => ({}) };
        }
        writeRequest = request;
        return { ok: true, status: 200, json: async () => ({ success: 'saved', disposition: 'applied', data: storedCalendar() }) };
    });
}

const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const settleAll = async () => { for (let i = 0; i < 6; i++) { await settle(); } };

async function chooseDiocese(name) {
    const dioceseInput = document.getElementById('diocesanCalendarDioceseName');
    dioceseInput.value = name;
    dioceseInput.dispatchEvent(new Event('change', { bubbles: true }));
    await settleAll();
}

const chrismMass = () => document.getElementById('diocesanCalendarOverrideChrismMass');

describe('extending.js — diocesan overrides of the national settings', () => {
    beforeAll(async () => {
        installGlobals();
        await import('../extending.js');
        await settle();
    });

    beforeEach(() => {
        vi.clearAllMocks();
        installGlobals();
    });

    it('fills the stored override when the diocese loads', async () => {
        await chooseDiocese(DIOCESE_NAME);
        expect(chrismMass().value).toBe('HOLY_MONDAY');
    });

    it('does not carry one diocese\'s overrides into the next diocese chosen', async () => {
        await chooseDiocese(DIOCESE_NAME);
        expect(chrismMass().value).toBe('HOLY_MONDAY');
        await chooseDiocese(OTHER_NAME);
        expect(chrismMass().value).toBe('');
    });

    it('forgets the overrides of a diocese that a reload finds deleted', async () => {
        await chooseDiocese(DIOCESE_NAME);
        expect(chrismMass().value).toBe('HOLY_MONDAY');
        storedGone = true;
        const locale = document.getElementById('currentLocalizationChoices');
        locale.dispatchEvent(new Event('change', { bubbles: true }));
        await settleAll();
        expect(chrismMass().value).toBe('');
    });

    it('removes the last override when it is cleared and saved', async () => {
        await chooseDiocese(DIOCESE_NAME);
        chrismMass().value = '';
        document.getElementById('saveDiocesanCalendar_btn').dispatchEvent(new Event('click', { bubbles: true }));
        await settleAll();
        expect(writeRequest?.method).toBe('PATCH');
        const body = JSON.parse(await writeRequest.clone().text());
        expect(body.settings?.chrism_mass).toBeUndefined();
    });
});
