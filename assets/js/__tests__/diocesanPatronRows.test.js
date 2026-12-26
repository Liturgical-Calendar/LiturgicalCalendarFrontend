/**
 * The patron rows of a diocesan calendar (issue #702): which rows they are, how the editor's state
 * of them changes, how their titles reach a save's `i18n`, and how the editor shows them.
 */

import { describe, it, expect } from 'vitest';
import {
    isPatronRow, addPatronTitles, patronEditorHtml, patronStateFromLoad, titleOf, addPatron, clampGrade,
    updatePatron, removePatron, patronRowErrors, patronPayloadRows, patronCandidates, patronErrorId, PATRON_GRADES, PATRON_GRADE_GUIDANCE_ID
} from '../diocesanPatronRows.js';
import { withDecreeField } from '../rowDecree.js';

const patron = (event_key, grade, extra = {}, metadata = {}) => ({
    liturgical_event: { event_key, grade, ...extra },
    metadata:         { action: 'makePatron', since_year: 1973, form_rownum: 0, ...metadata }
});

const MARTIN = patron('StMartinPope', 3, {}, { until_year: 2023 });

describe('isPatronRow', () => {
    it('is true only for a makePatron row', () => {
        expect(isPatronRow(MARTIN)).toBe(true);
        expect(isPatronRow({ liturgical_event: { event_key: 'X' }, metadata: { since_year: 1970 } })).toBe(false);
        expect(isPatronRow({ liturgical_event: { event_key: 'X' }, metadata: { action: 'createNew' } })).toBe(false);
        expect(isPatronRow(undefined)).toBe(false);
    });
});

describe('addPatronTitles', () => {
    const state = [
        { event_key: 'StsPeterPaulAp', grade: 6, since_year: 1973, until_year: null, titles: { it_IT: 'Santi Pietro e Paolo, patroni di Roma' } },
        { event_key: 'StMartinPope', grade: 3, since_year: 1973, until_year: 2023, titles: { en_US: '' } },
        { event_key: 'DedicationLateran', grade: 5, since_year: 1973, until_year: null, titles: {} }
    ];
    const cached = { en_US: { StMartinPope: 'Pope Martin', DedicationLateran: 'Lateran' } };

    it('writes a typed title, a cached title, and not an explicit empty one over a cached title', () => {
        const i18n = { it_IT: { Other: 'Altro' }, en_US: {} };
        addPatronTitles(i18n, state, ['it_IT', 'en_US'], locale => cached[locale]);
        expect(i18n).toEqual({
            it_IT: { Other: 'Altro', StsPeterPaulAp: 'Santi Pietro e Paolo, patroni di Roma' },
            en_US: { DedicationLateran: 'Lateran' }
        });
    });

    it('never writes the text "undefined", and gives every locale a map', () => {
        const i18n = {};
        addPatronTitles(i18n, state, ['fr_FR', 'it_IT'], () => undefined);
        expect(i18n).toEqual({ fr_FR: {}, it_IT: { StsPeterPaulAp: 'Santi Pietro e Paolo, patroni di Roma' } });
        expect(JSON.stringify(i18n)).not.toContain('undefined');
    });
});

describe('patronStateFromLoad', () => {
    it('keeps the key, grade, years, url, and the current locale\'s own title', () => {
        const rows = [
            { liturgical_event: { event_key: 'StsPeterPaulAp', grade: 6, name: 'Santi Pietro e Paolo, patroni' },
              metadata: { action: 'makePatron', since_year: 1970, form_rownum: 0, url: 'https://example.org/%s' } },
            { liturgical_event: { event_key: 'StPiusV', grade: 3 },
              metadata: { action: 'makePatron', since_year: 1980, until_year: 2030, form_rownum: 1 } },
        ];
        expect(patronStateFromLoad(rows, 'it_IT')).toEqual([
            { event_key: 'StsPeterPaulAp', grade: 6, since_year: 1970, until_year: null, url: 'https://example.org/%s',
              titles: { it_IT: 'Santi Pietro e Paolo, patroni' } },
            { event_key: 'StPiusV', grade: 3, since_year: 1980, until_year: 2030, titles: {} },
        ]);
    });
});

describe('titleOf', () => {
    const row = { event_key: 'StPiusV', titles: { en_US: '' } };
    it('an explicit empty title wins over the cache', () => {
        expect(titleOf(row, 'en_US', { StPiusV: 'Saint Pius V, patron' })).toBe('');
    });
    it('falls back to the cache, else empty', () => {
        expect(titleOf(row, 'de_DE', { StPiusV: 'Hl. Pius V.' })).toBe('Hl. Pius V.');
        expect(titleOf(row, 'de_DE', undefined)).toBe('');
    });
});

describe('addPatron / updatePatron / removePatron', () => {
    it('adds once per key, clamps the grade into 3..6, and starts with no titles', () => {
        let s = addPatron([], { event_key: 'Willibrord', grade: 7, year: 2026 });
        s = addPatron(s, { event_key: 'Willibrord', grade: 3, year: 2026 });
        expect(s).toEqual([{ event_key: 'Willibrord', grade: 6, since_year: 2026, until_year: null, titles: {} }]);
        expect(addPatron([], { event_key: 'X', grade: 0, year: 2026 })[0].grade).toBe(3);
        // An optional memorial becomes a memorial: a patron is kept at least as a memorial.
        expect(clampGrade(2)).toBe(3);
        expect(clampGrade(4)).toBe(4);
        expect(clampGrade(5)).toBe(5);
    });
    it('merges titles on update and removes by key, without mutating', () => {
        const s0 = addPatron([], { event_key: 'Willibrord', grade: 6, year: 2026 });
        let s = updatePatron(s0, 'Willibrord', { titles: { nl_NL: 'Willibrord, patroon' } });
        s = updatePatron(s, 'Willibrord', { titles: { en_US: '' }, until_year: 2040 });
        expect(s0[0].titles).toEqual({});
        expect(s[0].titles).toEqual({ nl_NL: 'Willibrord, patroon', en_US: '' });
        expect(s[0].until_year).toBe(2040);
        expect(removePatron(s, 'Willibrord')).toEqual([]);
    });
});

describe('patronRowErrors', () => {
    const row = y => ({ event_key: 'K', grade: 3, titles: {}, reason: 'Patron', ...y });
    it.each([
        [{ since_year: null, until_year: null }, { since_year: 'Patron since year invalid' }],
        [{ since_year: 1969, until_year: null }, { since_year: 'Patron since year invalid' }],
        [{ since_year: 1970.5, until_year: null }, { since_year: 'Patron since year invalid' }],
        [{ since_year: 2000, until_year: 2000 }, { until_year: 'Patron until year invalid' }],
        [{ since_year: 2000, until_year: 10000 }, { until_year: 'Patron until year invalid' }],
        [{ since_year: 1970, until_year: 9999 }, {}],
        [{ since_year: 1970, until_year: null }, {}],
    ])('%o gives %o', (years, errors) => expect(patronRowErrors(row(years))).toEqual(errors));
});

describe('patronPayloadRows', () => {
    it('writes the saved shape, numbered by position, with until_year and url only when present', () => {
        const s = [
            { event_key: 'A', grade: 5, since_year: 1970, until_year: null, url: 'https://e.org', titles: { it_IT: 'x' } },
            { event_key: 'B', grade: 3, since_year: 1990, until_year: 2001, titles: {} },
        ];
        expect(patronPayloadRows(s)).toEqual([
            { liturgical_event: { event_key: 'A', grade: 5 }, metadata: { action: 'makePatron', since_year: 1970, form_rownum: 0, url: 'https://e.org' } },
            { liturgical_event: { event_key: 'B', grade: 3 }, metadata: { action: 'makePatron', since_year: 1990, form_rownum: 1, until_year: 2001 } },
        ]);
    });
});

describe('patronCandidates', () => {
    it('drops the excluded keys and keeps the catalog order', () => {
        const catalog = [{ event_key: 'A', name: 'a' }, { event_key: 'B', name: 'b' }, { event_key: 'C', name: 'c' }];
        expect(patronCandidates(catalog, new Set(['B']))).toEqual([catalog[0], catalog[2]]);
    });
});

describe('patronEditorHtml', () => {
    const messages = {
        'Patronal celebrations':               'Patronal celebrations',
        'Patronal celebrations help':          'Kept as they are.',
        'Patron grade guidance':          'Which grade to choose:',
        'Patron grade principal diocese': 'principal patron of the diocese: feast;',
        'Patron grade principal place':   'principal patron of a place: solemnity;',
        'Patron grade secondary':         'secondary patron: memorial.',
        'Add patronal celebration':            'Add patronal celebration',
        'Remove patronal celebration':         'Remove',
        'Calendar not loaded in this language': 'Not loaded',
        'Title in %1$s':                       'Title in %1$s',
        'Patron since year invalid':           'Since year is invalid',
        'Patron until year invalid':           'Until year is invalid',
        Celebration:                           'Celebration',
        Grade:                                 'Grade',
        Since:                                 'Since',
        Until:                                 'Until',
        GradeNames:                            { 1: 'Commemoration', 2: 'Optional', 3: 'Memorial', 4: 'Feast', 5: 'Feast of the Lord', 6: 'Solemnity' }
    };
    const row = (event_key, extra = {}) => ({
        event_key, grade: 3, since_year: 1973, until_year: null, titles: {}, ...extra
    });
    const render = (state, extra = {}) => {
        const div = document.createElement('div');
        div.innerHTML = patronEditorHtml(state, {
            locales:         ['it_IT', 'en_US'],
            currentLocale:   'it_IT',
            unloadedLocales: new Set(),
            cachedFor:       locale => (locale === 'en_US' ? { A: 'English A' } : undefined),
            catalogName:     key => ({ A: 'Catalog A' })[key],
            messages,
            localeName:      locale => ({ it_IT: 'Italian', en_US: 'English' })[locale] ?? locale,
            ...extra
        });
        return div;
    };

    it('has one title input per selected locale, current first, filled by titleOf', () => {
        const div = render([row('A', { titles: { it_IT: 'Titolo A' } })]);
        const inputs = [...div.querySelectorAll('tbody tr input[data-field="title"]')];
        expect(inputs.map(i => i.dataset.locale)).toEqual(['it_IT', 'en_US']);
        expect(inputs.map(i => i.value)).toEqual(['Titolo A', 'English A']);
        expect([...div.querySelectorAll('thead th')].map(th => th.textContent)).toContain('Title in English');
        expect(div.querySelector('thead th').textContent).toBe('Celebration');
    });

    it('names the celebration by the catalog, else by its key, never by its own title', () => {
        const div = render([row('A', { titles: { it_IT: 'Titolo A' } }), row('B', { titles: { it_IT: 'Titolo B' } })]);
        expect([...div.querySelectorAll('tbody tr')].map(tr => tr.cells[0].textContent)).toEqual(['Catalog A', 'B']);
    });

    it('disables, empties and labels the title input of an unloaded locale', () => {
        const div = render([row('A', { titles: { en_US: 'typed' } })], { unloadedLocales: new Set(['en_US']) });
        const input = div.querySelector('input[data-locale="en_US"]');
        expect(input.disabled).toBe(true);
        expect(input.value).toBe('');
        expect(input.title).toBe('Not loaded');
    });

    it('selects the row\'s grade, and keeps one outside memorial, feast and solemnity as an extra option', () => {
        const normal = render([row('A', { grade: 4 })]).querySelector('select[data-field="grade"]');
        expect(normal.options).toHaveLength(3);
        expect(normal.value).toBe('4');
        const odd = render([row('A', { grade: 1 })]).querySelector('select[data-field="grade"]');
        expect(odd.options).toHaveLength(4);
        expect(odd.value).toBe('1');
    });

    it('marks year errors with feedback and sets the year input attributes', () => {
        const div = render([row('A', { since_year: 1969 })]);
        const since = div.querySelector('[data-field="since_year"]');
        expect(since.classList.contains('is-invalid')).toBe(true);
        expect(since.nextElementSibling.textContent).toBe('Since year is invalid');
        expect(since.required).toBe(true);
        expect(div.querySelector('[data-field="until_year"]').required).toBe(false);
        expect(div.querySelector('[data-field="until_year"]').classList.contains('is-invalid')).toBe(false);
    });

    it('tells assistive technology which year field is invalid, and by which error', () => {
        const div = render([row('A', {}), row('B', { since_year: 2000, until_year: 1990 })]);
        const until = div.querySelector('tr[data-event-key="B"] [data-field="until_year"]');
        expect(until.getAttribute('aria-invalid')).toBe('true');
        expect(until.getAttribute('aria-describedby')).toBe(patronErrorId(1, 'until_year'));
        expect(div.querySelector(`#${patronErrorId(1, 'until_year')}`).textContent).toBe('Until year is invalid');
        const valid = div.querySelector('tr[data-event-key="A"] [data-field="since_year"]');
        expect(valid.hasAttribute('aria-invalid')).toBe(false);
        expect(valid.hasAttribute('aria-describedby')).toBe(false);
    });

    it('takes the row errors it is given, beside the ones a row has', () => {
        const div = render([row('A', {})], { rowErrors: () => ({ until_year: 'Patron until year invalid' }) });
        expect(div.querySelector('[data-field="until_year"]').classList.contains('is-invalid')).toBe(true);
    });

    it('offers memorial, feast and solemnity, and keeps a loaded row\'s other grade as one more choice', () => {
        expect(PATRON_GRADES).toEqual([3, 4, 6]);
        const div = render([row('A', { grade: 4 }), row('B', { grade: 5 }), row('C', { grade: 2 })]);
        const offered = key => [...div.querySelectorAll(`tr[data-event-key="${key}"] [data-field="grade"] option`)].map(o => Number(o.value));
        expect(offered('A')).toEqual([3, 4, 6]);
        expect(offered('B')).toEqual([3, 4, 5, 6]);
        expect(offered('C')).toEqual([2, 3, 4, 6]);
        expect(div.querySelector('tr[data-event-key="B"] [data-field="grade"]').value).toBe('5');
    });

    it('gives the grade guidance of the Table of Liturgical Days, and points each grade list to it', () => {
        const div = render([row('A', { grade: 4 })]);
        const guidance = div.querySelector(`#${PATRON_GRADE_GUIDANCE_ID}`);
        expect(guidance.querySelector('p').textContent).toBe('Which grade to choose:');
        expect([...guidance.querySelectorAll('li')].map(li => li.textContent)).toEqual([
            'principal patron of the diocese: feast;', 'principal patron of a place: solemnity;', 'secondary patron: memorial.'
        ]);
        expect(div.querySelector('[data-field="grade"]').getAttribute('aria-describedby')).toBe(PATRON_GRADE_GUIDANCE_ID);
        expect(render([]).querySelector(`#${PATRON_GRADE_GUIDANCE_ID}`)).toBeNull();
    });

    it('keeps offering the grade a row was loaded with once it is changed', () => {
        const div = render([row('A', { grade: 4 })], { loadedGrade: key => (key === 'A' ? 5 : undefined) });
        const select = div.querySelector('[data-field="grade"]');
        expect([...select.options].map(o => Number(o.value))).toEqual([3, 4, 5, 6]);
        expect(select.value).toBe('4');
    });

    it('shows the add button and no table without rows', () => {
        const div = render([]);
        expect(div.querySelector('table')).toBeNull();
        expect(div.querySelector('h5').textContent).toBe('Patronal celebrations');
        const add = div.querySelector('#addDiocesanPatron');
        expect(add.textContent).toBe('Add patronal celebration');
        expect(add.dataset.requiresAuth).toBe('true');
    });

    it('has a remove button and the event key on each row', () => {
        const div = render([row('A')]);
        expect(div.querySelector('tbody tr').dataset.eventKey).toBe('A');
        expect(div.querySelector('button.removePatronRow').getAttribute('aria-label')).toBe('Remove');
    });

    it('escapes event keys, names and titles', () => {
        const div = render([row('X"<i>', { titles: { it_IT: '<b>"x"</b>' } })]);
        expect(div.querySelector('b')).toBeNull();
        expect(div.querySelector('input[data-locale="it_IT"]').value).toBe('<b>"x"</b>');
        expect(div.querySelector('tbody tr').dataset.eventKey).toBe('X"<i>');
        expect(div.querySelector('tbody td').querySelector('i')).toBeNull();
    });
});

/** A patron row says why it exists, and may name the decree it rests on (API #1256). */
describe('the reason and decree of a patron row', () => {
    const DECREE = { authority: 'local_ordinary', protocol: '12/2020', url: 'https://example.org/decree', register_id: 'N2020-1' };
    const row = (extra = {}) => ({ event_key: 'StBavo', grade: 6, since_year: 1970, until_year: null, titles: {}, reason: 'Patron of the diocese.', ...extra });
    const messages = { 'Calendar not loaded in this language': 'Not loaded', 'Title in %1$s': 'Title in %1$s', 'Decree authority dicastery': 'Dicastery' };
    const render = state => {
        const div = document.createElement('div');
        div.innerHTML = patronEditorHtml(state, {
            locales: ['nl_NL'], unloadedLocales: new Set(), cachedFor: () => undefined, catalogName: () => undefined,
            messages, localeName: locale => locale
        });
        return div;
    };

    it('refuses a row without a reason', () => {
        expect(patronRowErrors(row({ reason: '  ' }))).toEqual({ reason: 'Patron reason required' });
        expect(patronRowErrors(row({ reason: undefined }))).toEqual({ reason: 'Patron reason required' });
    });

    it('refuses a decree with an authority alone, or a protocol that starts with "Prot"', () => {
        expect(patronRowErrors(row({ decree: { authority: 'dicastery', protocol: '' } }))).toEqual({ decree_authority: 'Decree reference required' });
        expect(patronRowErrors(row({ decree: { authority: 'dicastery', protocol: 'Prot. 1/20' } }))).toEqual({ decree_protocol: 'Decree protocol invalid' });
        expect(patronRowErrors(row({ decree: { authority: 'dicastery', date: '2020-1' } }))).toEqual({ decree_date: 'Decree date invalid' });
    });

    it('saves the reason and the decree typed, keeping the loaded decree\'s other fields', () => {
        const [loaded] = patronStateFromLoad([patron('StBavo', 6, {}, { reason: 'Patron', decree: DECREE })], 'nl_NL');
        const state = updatePatron([loaded], 'StBavo', { reason: ' Principal patron of Haarlem. ', decree: withDecreeField(loaded.decree, 'decree_protocol', '') });

        expect(patronPayloadRows(state)[0].metadata).toEqual({
            action: 'makePatron', since_year: 1973, form_rownum: 0, reason: 'Principal patron of Haarlem.',
            decree: { authority: 'local_ordinary', url: DECREE.url, register_id: DECREE.register_id }
        });
    });

    it('saves no decree once its authority is emptied', () => {
        const state = [row({ decree: { ...DECREE, authority: '' } })];

        expect(patronPayloadRows(state)[0].metadata).not.toHaveProperty('decree');
    });

    it('has a required reason input and the decree inputs, filled from the row', () => {
        const div = render([row({ decree: DECREE })]);
        const reason = div.querySelector('[data-field="reason"]');
        const authority = div.querySelector('select[data-field="decree_authority"]');

        expect(reason.required).toBe(true);
        expect(reason.value).toBe('Patron of the diocese.');
        expect(Array.from(authority.options, ({ value }) => value)).toEqual(['', 'dicastery', 'bishops_conference', 'local_ordinary']);
        expect(authority.value).toBe('local_ordinary');
        expect(authority.options[1].textContent).toBe('Dicastery');
        expect(div.querySelector('[data-field="decree_protocol"]').value).toBe('12/2020');
        expect(div.querySelector('[data-field="decree_date"]').value).toBe('');
        expect(div.querySelector('[data-field="decree_date"]').getAttribute('pattern')).toBeTruthy();
    });

    it('marks a missing reason', () => {
        const reason = render([row({ reason: '' })]).querySelector('[data-field="reason"]');

        expect(reason.classList.contains('is-invalid')).toBe(true);
        expect(reason.getAttribute('aria-describedby')).toBe(patronErrorId(0, 'reason'));
    });
});
