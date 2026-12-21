/**
 * Characterization tests for two pieces of extending.js that were refactored
 * without a change in behaviour:
 *
 * - the `set` trap of `sanitizeProxiedAPI`, which validates and derives every
 *   field of the proxied API object (category, key, path, locale, method);
 * - the reset of the diocesan carousel forms, which both a change of nation and
 *   an applied diocesan delete perform.
 *
 * The page module is loaded the same way as in extendingDiocesanDeleteDisposition.test.js.
 */

import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';

vi.hoisted(() => {
    globalThis.EventsUrl       = 'http://localhost:8000/events';
    globalThis.MissalsUrl      = 'http://localhost:8000/missals';
    globalThis.RegionalDataUrl = 'http://localhost:8000/data';
    globalThis.LiturgicalEventCollection = [];
});

const DIOCESE_NAME = 'Diocese of Testville';
const DIOCESE_ID   = 'testville_us';

/** A diocesan carousel form: three header rows, then a titled data row and a plain one. */
const CAROUSEL_FORM = n => `
    <div class="carousel-item"><form id="carouselForm${n}">
        <div class="row" id="header${n}a"><div><input class="litEventName" id="name${n}a" data-valuewas="Old ${n}a" value="Saint ${n}a"></div></div>
        <div class="row" id="header${n}b"><select class="litEventCommon" id="common${n}b"></select><select class="litEventColor" id="color${n}b"></select></div>
        <div class="row" id="header${n}c"><div><input class="litEventName" id="name${n}c" data-valuewas="Old ${n}c" value=""></div></div>
        <div class="mt-4 d-flex data-group-title" id="title${n}"><h4 class="data-group-title">Title ${n}</h4></div>
        <div class="row" id="data${n}a"><select class="litEventCommon" id="common${n}d"></select><select class="litEventColor" id="color${n}d"></select></div>
        <div class="row" id="data${n}b"><div><input class="litEventName" id="name${n}e" data-valuewas="Old ${n}e" value="x"></div></div>
    </form></div>`;

const FIXTURE_HTML = `
    <div id="overlay" class="hidden"></div>

    <select id="diocesanCalendarNationalDependency">
        <option value="">--</option>
        <option value="US" selected>United States</option>
    </select>
    <input type="text" id="diocesanCalendarDioceseName" list="DiocesesList" value="${DIOCESE_NAME}">
    <small id="diocesanCalendarDioceseNameHelp" class="form-text d-none"></small>
    <datalist id="DiocesesList">
        <option value="${DIOCESE_NAME}" data-value="${DIOCESE_ID}"></option>
    </datalist>

    <ul id="diocesanCalendarDefinitionCardLinks"></ul>
    <div id="carouselExampleIndicators">${CAROUSEL_FORM(1)}${CAROUSEL_FORM(2)}</div>
    <div id="diocesanOverridesContainer"></div>

    <input list="DiocesanGroupsList" id="diocesanCalendarGroup" value="">
    <select class="form-select currentLocalizationChoices" id="currentLocalizationDiocesan">
        <option value="en_US" selected>English (United States)</option>
    </select>
    <select class="calendarLocales" id="diocesanCalendarLocales" multiple>
        <option value="en_US" selected>English (United States)</option>
    </select>
    <select id="diocesanCalendarTimezone"><option value="America/New_York" selected>America/New_York</option></select>
    <form id="diocesanOverridesForm"></form>

    <div class="modal" id="removeDiocesanCalendarPrompt">
        <button type="button" id="deleteDiocesanCalendarConfirm">Delete calendar</button>
    </div>
`;

const TZDATA = [{
    name:            'America/New_York',
    alternativeName: 'Eastern Time',
    mainCities:      ['New York'],
    abbreviation:    'EST',
    countryCode:     'US'
}];

/** Every multiselect call, as `#id: args`, in order. */
let multiselectCalls;

function installGlobals() {
    document.body.innerHTML = FIXTURE_HTML;

    globalThis.LitCalMetadata = {
        diocesan_calendars:      [{ calendar_id: DIOCESE_ID, diocese: DIOCESE_NAME, nation: 'US' }],
        diocesan_calendars_keys: [DIOCESE_ID],
        national_calendars:      [{ calendar_id: 'US', dioceses: [DIOCESE_ID], locales: ['en_US'] }],
        national_calendars_keys: ['US'],
        wider_regions:           [{ name: 'europe' }],
        wider_regions_keys:      ['europe']
    };
    globalThis.Messages = {
        LOCALE:                        'en_US',
        LOCALE_WITH_REGION:            'en_US',
        AvailableLocales:              { en: 'English', it: 'Italian' },
        AvailableLocalesWithRegion:    { en_US: 'English (United States)', it_IT: 'Italian (Italy)' },
        CountriesWithCatholicDioceses: { US: 'United States', IT: 'Italy' },
        DiocesesList:                  [{ country_iso: 'US', dioceses: [{ diocese_id: DIOCESE_ID, diocese_name: DIOCESE_NAME, province: 'Testland' }] }],
        Success:                       'Success',
        Error:                         'Error',
        'Pending Review':              'Pending review',
        'Diocesan calendar deleted':   'Diocesan Calendar \'%s\' was deleted successfully',
        writeSubmitted:                'Submitted for review as batch %s.',
        writeApproved:                 'Approved as batch %s, queued for publication.',
        writeSuperseded:               'Folded in: %s',
        writeUnknown:                  'Unrecognized outcome (%s).'
    };

    globalThis.toastr = { options: {}, success: vi.fn(), info: vi.fn(), warning: vi.fn(), error: vi.fn() };
    globalThis.Auth = { isAuthenticated: () => true, refreshToken: vi.fn() };
    globalThis.bootstrap = {
        Carousel: class { static getInstance() { return { to() {} }; } },
        Modal:    {
            getInstance:         () => ({ show() {}, hide() {}, toggle() {} }),
            getOrCreateInstance: () => ({ show() {}, hide() {}, toggle() {} })
        }
    };
    multiselectCalls = [];
    const jqStub = el => {
        const chain = {
            multiselect: (...args) => {
                multiselectCalls.push(`#${el?.id}: ${args.join(', ')}`);
                return chain;
            },
            prop: () => chain,
            val:  () => chain
        };
        return chain;
    };
    globalThis.$ = jqStub;
    globalThis.jQuery = jqStub;

    globalThis.fetch = vi.fn(async (input) => {
        const request = input instanceof Request ? input : new Request(input);
        if (request.method === 'GET') {
            const isTimezones = request.url.includes('raw-time-zones');
            return { ok: true, status: 200, json: async () => ( isTimezones ? TZDATA : {} ) };
        }
        return { ok: true, status: 200, json: async () => ({ success: 'deleted', disposition: 'applied' }) };
    });
}

const settle = () => new Promise(resolve => setTimeout(resolve, 0));

/** What a carousel reset leaves behind, form by form. */
const carouselState = () => Array.from(document.querySelectorAll('.carousel-item form')).map(form => ({
    children: Array.from(form.children).map(el => el.id),
    names:    Array.from(form.querySelectorAll('.litEventName')).map(el => `${el.id}=${el.value}|${el.getAttribute('data-valuewas')}`)
}));

let sanitizeProxiedAPI;

beforeAll(async () => {
    window.history.replaceState({}, '', '/extending.php?choice=diocesan');
    installGlobals();
    ({ sanitizeProxiedAPI } = await import('../extending.js'));
    await settle();
});

beforeEach(() => {
    vi.clearAllMocks();
    installGlobals();
});

describe('sanitizeProxiedAPI', () => {
    let consoleCalls;
    beforeEach(() => {
        consoleCalls = [];
        for (const level of ['log', 'info', 'warn', 'error']) {
            vi.spyOn(console, level).mockImplementation((...args) => consoleCalls.push(`${level}: ${args.join(' ')}`));
        }
    });
    afterEach(() => vi.restoreAllMocks());

    /**
     * Applies assignments in order to a fresh proxied API object, recording after each
     * one whether it threw (a falsish trap return throws in strict mode), the target and
     * what was logged.
     */
    const run = (assignments, initial = {}) => {
        const target = { category: '', key: '', path: '', locale: '', method: '', ...initial };
        const api = new Proxy(target, sanitizeProxiedAPI);
        return assignments.map(([prop, value]) => {
            consoleCalls = [];
            let threw = false;
            try {
                api[prop] = value;
            } catch (error) {
                threw = `${error.name}`;
            }
            return { assign: `${prop}=${String(value)}`, threw, target: { ...target }, console: consoleCalls };
        });
    };

    const SCENARIOS = {
        'non-string value':              [['category', 5]],
        'unexpected property':           [['foo', 'bar']],
        'path is always derived':        [['path', '/whatever'], ['category', 'nation'], ['path', '/whatever'], ['key', 'US'], ['path', '']],
        'invalid category':              [['category', 'parish']],
        'key without category':          [['key', 'US']],
        'nation keys':                   [['category', 'nation'], ['key', 'US'], ['key', 'IT'], ['key', 'ZZ']],
        'wider region keys':             [['category', 'widerregion'], ['key', 'europe'], ['key', 'Europe'], ['key', 'Middle East'], ['key', 'asia - it_IT'], ['key', 'Bad_Id!'], ['key', 'new-region']],
        'diocese keys':                  [['category', 'diocese'], ['key', DIOCESE_ID], ['key', 'unknown_xx'], ['key', 'a<b']],
        'locales':                       [['locale', 'en'], ['locale', 'it_IT'], ['locale', 'xx'], ['locale', '']],
        'methods':                       [['method', 'PATCH'], ['category', 'diocese'], ['key', DIOCESE_ID], ['method', 'DELETE'], ['method', 'FETCH']],
        'category change keeps the key': [['category', 'nation'], ['key', 'US'], ['category', 'widerregion'], ['category', '']]
    };

    for (const [name, assignments] of Object.entries(SCENARIOS)) {
        it(name, () => {
            expect(run(assignments)).toMatchSnapshot();
        });
    }

    it('clear() resets every field', () => {
        const target = { category: 'nation', key: 'US', path: 'p', locale: 'en', method: 'PUT' };
        new Proxy(target, sanitizeProxiedAPI).clear();
        expect(target).toEqual({ category: '', key: '', path: '', locale: '', method: '', rite: 'roman' });
    });

    describe('rite', () => {
        const base = 'http://localhost:8000/data';
        const proxied = () => {
            const target = { category: '', key: '', path: '', locale: '', method: '', rite: 'roman' };
            return { target, api: new Proxy(target, sanitizeProxiedAPI) };
        };

        it('derives the Ambrosian diocesan path from the rite', () => {
            const { target, api } = proxied();
            api.category = 'diocese';
            api.key = 'lugano_ch';
            api.rite = 'ambrosian';
            expect(target.path).toBe(`${base}/ambrosian/diocese/lugano_ch`);
            api.rite = 'roman';
            expect(target.path).toBe(`${base}/diocese/lugano_ch`);
        });

        it('rejects an unknown rite', () => {
            const { target, api } = proxied();
            api.category = 'diocese';
            api.key = 'lugano_ch';
            const before = { ...target };
            expect(() => { api.rite = 'byzantine'; }).toThrow();
            expect(target).toEqual(before);
            expect(consoleCalls.some(c => c.startsWith('error:'))).toBe(true);
        });

        it('clear() resets the rite to roman', () => {
            const { target, api } = proxied();
            api.rite = 'ambrosian';
            api.clear();
            expect(target.rite).toBe('roman');
        });

        it('gives the same path whichever order category, key and rite are set in', () => {
            const orders = [['category', 'key', 'rite'], ['rite', 'category', 'key'], ['key', 'rite', 'category'], ['rite', 'key', 'category']];
            const values = { category: 'diocese', key: 'lugano_ch', rite: 'ambrosian' };
            for (const order of orders) {
                const { target, api } = proxied();
                for (const prop of order) {
                    // a key needs its category first (sanitizeApiKey rejects it otherwise)
                    if (prop === 'key' && target.category === '') api.category = 'diocese';
                    api[prop] = values[prop];
                }
                expect(target.path, order.join()).toBe(`${base}/ambrosian/diocese/lugano_ch`);
            }
        });
    });
});

describe('diocesan carousel form reset', () => {
    it('on a change of nation', () => {
        const nationSelect = document.getElementById('diocesanCalendarNationalDependency');
        nationSelect.value = 'US';
        nationSelect.dispatchEvent(new Event('change', { bubbles: true }));
        expect({ carousel: carouselState(), multiselectCalls }).toMatchSnapshot();
    });

    it('after an applied delete', async () => {
        document.getElementById('deleteDiocesanCalendarConfirm').dispatchEvent(new Event('click', { bubbles: true }));
        await settle();
        await settle();
        expect(globalThis.toastr.success).toHaveBeenCalled();
        expect({ carousel: carouselState(), multiselectCalls }).toMatchSnapshot();
    });
});
