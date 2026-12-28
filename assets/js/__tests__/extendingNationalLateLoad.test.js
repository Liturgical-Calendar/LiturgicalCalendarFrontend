/**
 * A national calendar's GET that answers after another nation was chosen must not fill the
 * form, nor leave its stored settings to be merged into the other nation's save (PR #743).
 * Same harness as extendingDiocesanDisposition.test.js: the real module in jsdom.
 */

import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';

vi.hoisted(() => {
    globalThis.EventsUrl       = 'http://localhost:8000/events';
    globalThis.MissalsUrl      = 'http://localhost:8000/missals';
    globalThis.RegionalDataUrl = 'http://localhost:8000/data';
    globalThis.LiturgicalEventCollection = [];
});

const settingSelect = (id, values) => `<select id="${id}"><option value=""></option>${values.map(v => `<option value="${v}">${v}</option>`).join('')}</select>`;

const FIXTURE_HTML = `
    <div id="overlay" class="hidden"></div>
    <input type="text" class="regionalNationalCalendarName" data-category="nation" id="nationalCalendarName" value="">
    <form id="nationalCalendarSettingsForm" class="regionalNationalSettingsForm">
        ${settingSelect('nationalCalendarSettingEpiphany', ['JAN6', 'SUNDAY_JAN2_JAN8'])}
        ${settingSelect('nationalCalendarSettingAscension', ['THURSDAY', 'SUNDAY'])}
        ${settingSelect('nationalCalendarSettingCorpusChristi', ['THURSDAY', 'SUNDAY'])}
        ${settingSelect('nationalCalendarSettingAssumption', ['FIXED_DATE', 'SUNDAY_AFTER'])}
        ${settingSelect('nationalCalendarSettingAllSaints', ['FIXED_DATE', 'SUNDAY_AFTER'])}
        ${settingSelect('nationalCalendarSettingImpededSolemnityTransfer', ['MONDAY_AFTER', 'SATURDAY_BEFORE'])}
        ${settingSelect('nationalCalendarSettingChrismMass', ['HOLY_THURSDAY', 'HOLY_WEDNESDAY', 'HOLY_TUESDAY', 'HOLY_MONDAY'])}
        <select id="nationalCalendarSettingHolydays" multiple></select>
        <input type="checkbox" id="nationalCalendarSettingHighPriest">
    </form>
    <ul id="publishedRomanMissalList"></ul>
    <select id="associatedWiderRegions" multiple></select>
    <select class="calendarLocales" id="nationalCalendarLocales" multiple></select>
    <select class="currentLocalizationChoices" id="currentLocalizationNational"></select>
    <div class="regionalNationalDataForm"></div>
    <button type="button" id="removeExistingCalendarDataBtn" disabled>Remove</button>
    <button type="button" class="serializeRegionalNationalData" disabled>Save</button>
`;

const calendarOf = (nation, chrismMass) => ({
    litcal:   [],
    settings: { epiphany: 'JAN6', ascension: 'THURSDAY', corpus_christi: 'THURSDAY', chrism_mass: chrismMass },
    metadata: { nation, locales: ['en_US'], wider_region: '', missals: [] },
    i18n:     {}
});

/** The answer to the first nation's GET, held until the test releases it. */
let releaseUS;

function installGlobals() {
    document.body.innerHTML = FIXTURE_HTML;
    globalThis.LitCalMetadata = {
        diocesan_calendars: [], diocesan_calendars_keys: [],
        national_calendars: [
            { calendar_id: 'US', locales: ['en_US'], missals: [], dioceses: [] },
            { calendar_id: 'CA', locales: ['en_US'], missals: [], dioceses: [] }
        ],
        national_calendars_keys: ['US', 'CA'],
        wider_regions: [], wider_regions_keys: []
    };
    globalThis.Messages = {
        LOCALE: 'en_US', LOCALE_WITH_REGION: 'en_US',
        AvailableLocales: { en: 'English' },
        AvailableLocalesWithRegion: { en_US: 'English (United States)' },
        CountriesWithCatholicDioceses: { US: 'United States', CA: 'Canada' },
        DiocesesList: [],
        Success: 'Success', Error: 'Error', Warning: 'Warning'
    };
    globalThis.toastr = { options: {}, success: vi.fn(), info: vi.fn(), warning: vi.fn(() => ({ attr() {} })), error: vi.fn(() => ({ attr() {} })) };
    globalThis.Auth = { isAuthenticated: () => true, refreshToken: vi.fn() };
    globalThis.bootstrap = {
        Carousel: class { static getInstance() { return { to() {} }; } },
        Modal:    { getInstance: () => null, getOrCreateInstance: () => ({ show() {}, hide() {} }) }
    };
    const jqStub = () => {
        const chain = { multiselect: () => chain, prop: () => chain, val: () => chain, data: () => ({}) };
        return chain;
    };
    globalThis.$ = jqStub;
    globalThis.jQuery = jqStub;

    globalThis.fetch = vi.fn(async (input) => {
        const request = input instanceof Request ? input : new Request(input);
        const ok = (body) => ({ ok: true, status: 200, json: async () => body });
        if (request.url.includes('/data/nation/US')) {
            return new Promise(resolve => { releaseUS = () => resolve(ok(calendarOf('US', 'HOLY_MONDAY'))); });
        }
        if (request.url.includes('/data/nation/CA')) {
            return ok(calendarOf('CA', 'HOLY_TUESDAY'));
        }
        return ok(request.url.includes('/events') ? { litcal_events: [] } : {});
    });
}

const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const settleAll = async () => { for (let i = 0; i < 8; i++) { await settle(); } };

async function chooseNation(id) {
    const input = document.getElementById('nationalCalendarName');
    input.value = id;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await settleAll();
}

describe('extending.js — a late national load', () => {
    beforeAll(async () => {
        installGlobals();
        await import('../extending.js');
        await settle();
    });

    beforeEach(() => {
        vi.clearAllMocks();
        installGlobals();
    });

    it('does not fill the form of the nation chosen since', async () => {
        await chooseNation('US');
        await chooseNation('CA');
        expect(document.getElementById('nationalCalendarSettingChrismMass').value).toBe('HOLY_TUESDAY');
        releaseUS();
        await settleAll();
        expect(document.getElementById('nationalCalendarSettingChrismMass').value).toBe('HOLY_TUESDAY');
    });
});
