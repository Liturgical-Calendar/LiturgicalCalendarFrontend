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
    <datalist id="existingLiturgicalEventsList"></datalist>
    <button type="button" id="removeExistingCalendarDataBtn" disabled>Remove</button>
    <button type="button" class="serializeRegionalNationalData" data-category="nation" disabled>Save</button>
`;

const calendarOf = (nation, chrismMass, locales = ['en_US']) => ({
    litcal:   [],
    settings: { epiphany: 'JAN6', ascension: 'THURSDAY', corpus_christi: 'THURSDAY', chrism_mass: chrismMass },
    metadata: { nation, locales, wider_region: '', missals: [] },
    i18n:     {}
});

/** The answer to the first nation's GET, held until the test releases it. */
let releaseUS;
/** Answers held until the test releases them, by a part of their URL. */
let held;
/** The nations' declared locales; a second one makes the form load its translations. */
let localesOf;

function installGlobals() {
    document.body.innerHTML = FIXTURE_HTML;
    globalThis.LitCalMetadata = {
        diocesan_calendars: [], diocesan_calendars_keys: [],
        national_calendars: [
            { calendar_id: 'US', locales: ['en_US'], missals: [], dioceses: [] },
            { calendar_id: 'CA', locales: ['en_US'], missals: [], dioceses: [] },
            // Loaded by one test only: the module caches a nation's events for the rest of the file.
            { calendar_id: 'IE', locales: ['en_US'], missals: [], dioceses: [] },
            { calendar_id: 'GB', locales: ['en_US'], missals: [], dioceses: [] }
        ],
        national_calendars_keys: ['US', 'CA', 'IE', 'GB'],
        wider_regions: [], wider_regions_keys: []
    };
    globalThis.Messages = {
        LOCALE: 'en_US', LOCALE_WITH_REGION: 'en_US',
        AvailableLocales: { en: 'English' },
        AvailableLocalesWithRegion: { en_US: 'English (United States)', es_US: 'Spanish (United States)', en_CA: 'English (Canada)', fr_CA: 'French (Canada)' },
        CountriesWithCatholicDioceses: { US: 'United States', CA: 'Canada', IE: 'Ireland', GB: 'United Kingdom' },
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
        const url = new URL(request.url).pathname;
        const answer = () => {
            if (url.endsWith('/data/nation/US')) {
                return ok(calendarOf('US', 'HOLY_MONDAY', localesOf.US));
            }
            if (url.endsWith('/data/nation/CA')) {
                return ok(calendarOf('CA', 'HOLY_TUESDAY', localesOf.CA));
            }
            const other = url.match(/\/data\/nation\/(IE|GB)$/)?.[1];
            if (other !== undefined) {
                return ok(calendarOf(other, 'HOLY_THURSDAY'));
            }
            const nation = url.match(/\/events\/nation\/(\w+)$/)?.[1];
            if (nation !== undefined) {
                return ok({ litcal_events: [{ event_key: `${nation}_Patron`, name: `${nation} patron`, grade: 3, color: ['white'] }] });
            }
            return ok(url.includes('/events') ? { litcal_events: [] } : {});
        };
        const key = Object.keys(held).find(part => url.endsWith(part));
        if (key !== undefined) {
            return new Promise(resolve => { held[key] = () => resolve(answer()); });
        }
        if (url.endsWith('/data/nation/US')) {
            return new Promise(resolve => { releaseUS = () => resolve(answer()); });
        }
        return answer();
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
        held = {};
        localesOf = { US: ['en_US'], CA: ['en_US'] };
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

    it('does not fill the form once the selection is cleared', async () => {
        await chooseNation('US');
        await chooseNation('');
        expect(document.getElementById('overlay').classList.contains('hidden')).toBe(true);
        releaseUS();
        await settleAll();
        expect(document.getElementById('nationalCalendarSettingChrismMass').value).toBe('');
        expect(document.querySelector('.serializeRegionalNationalData').hasAttribute('disabled')).toBe(true);
    });

    it("does not offer Save for the nation chosen since when a translation answers late", async () => {
        localesOf = { US: ['en_US', 'es_US'], CA: ['en_CA', 'fr_CA'] };
        held = { '/data/nation/US/es_US': null, '/data/nation/CA/fr_CA': null };
        await chooseNation('US');
        releaseUS();
        await settleAll();
        await chooseNation('CA');
        const save = document.querySelector('.serializeRegionalNationalData');
        expect(save.hasAttribute('disabled')).toBe(true);
        held['/data/nation/US/es_US']();
        await settleAll();
        // Canada's French is still loading: its save would lack that locale.
        expect(save.hasAttribute('disabled')).toBe(true);
        held['/data/nation/CA/fr_CA']();
        await settleAll();
        expect(save.hasAttribute('disabled')).toBe(false);
    });

    it('keeps Save disabled until the nation chosen has loaded', async () => {
        await chooseNation('US');
        releaseUS();
        await settleAll();
        const save = document.querySelector('.serializeRegionalNationalData');
        expect(save.hasAttribute('disabled')).toBe(false);
        held = { '/data/nation/CA': null };
        await chooseNation('CA');
        // The form still shows the United States: a save now would write them into Canada.
        expect(save.hasAttribute('disabled')).toBe(true);
        save.removeAttribute('disabled');
        // A save that went ahead would also write nothing here: the GET still pending leaves
        // API.method at GET, whose request cannot carry a body, and the error is reported.
        // So the guard is told apart by the absence of that error as well as of a write.
        globalThis.toastr.error.mockClear();
        save.click();
        await settleAll();
        expect(globalThis.toastr.error).not.toHaveBeenCalled();
        const writes = globalThis.fetch.mock.calls
            .map(([input]) => (input instanceof Request ? input : new Request(input)))
            .filter(request => request.method !== 'GET');
        expect(writes).toEqual([]);
        held['/data/nation/CA']();
        await settleAll();
        expect(save.hasAttribute('disabled')).toBe(false);
    });

    it("does not list the events of the nation chosen before when they answer late", async () => {
        held = { '/events/nation/IE': null };
        await chooseNation('IE');
        await chooseNation('GB');
        held['/events/nation/IE']();
        await settleAll();
        const listed = document.getElementById('existingLiturgicalEventsList').innerHTML;
        expect(listed).toContain('GB_Patron');
        expect(listed).not.toContain('IE_Patron');
    });
});
