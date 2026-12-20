/**
 * The patron rows of a diocesan calendar (issue #702): which rows they are, which own titles
 * they carry, how those titles reach a save's `i18n`, and how the read-only list shows them.
 */

import { describe, it, expect } from 'vitest';
import {
    isPatronRow, ownTitlesOf, addPatronTitles, patronCelebrationsHtml, patronStateFromLoad, titleOf, addPatron, clampGrade,
    updatePatron, removePatron, patronRowErrors, patronPayloadRows, patronCandidates
} from '../diocesanPatronRows.js';

const patron = (event_key, grade, extra = {}, metadata = {}) => ({
    liturgical_event: { event_key, grade, ...extra },
    metadata:         { action: 'makePatron', since_year: 1973, form_rownum: 0, ...metadata }
});

const MARTIN = patron('StMartinPope', 3, {}, { until_year: 2023 });
const PETER  = patron('StsPeterPaulAp', 6, { name: 'Santi Pietro e Paolo, patroni di Roma' });
const LATERAN = patron('DedicationLateran', 5, { name: '' });

describe('isPatronRow', () => {
    it('is true only for a makePatron row', () => {
        expect(isPatronRow(MARTIN)).toBe(true);
        expect(isPatronRow({ liturgical_event: { event_key: 'X' }, metadata: { since_year: 1970 } })).toBe(false);
        expect(isPatronRow({ liturgical_event: { event_key: 'X' }, metadata: { action: 'createNew' } })).toBe(false);
        expect(isPatronRow(undefined)).toBe(false);
    });
});

describe('ownTitlesOf', () => {
    it('keeps only the rows with a title of their own', () => {
        expect(ownTitlesOf([MARTIN, PETER, LATERAN])).toEqual({ StsPeterPaulAp: 'Santi Pietro e Paolo, patroni di Roma' });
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
    it('adds once per key, clamps the grade into 2..6, and starts with no titles', () => {
        let s = addPatron([], { event_key: 'Willibrord', grade: 7, year: 2026 });
        s = addPatron(s, { event_key: 'Willibrord', grade: 3, year: 2026 });
        expect(s).toEqual([{ event_key: 'Willibrord', grade: 6, since_year: 2026, until_year: null, titles: {} }]);
        expect(addPatron([], { event_key: 'X', grade: 0, year: 2026 })[0].grade).toBe(2);
        expect(clampGrade(4)).toBe(4);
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
    const row = y => ({ event_key: 'K', grade: 3, titles: {}, ...y });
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

describe('patronCelebrationsHtml', () => {
    const messages = {
        'Patronal celebrations':      'Patronal celebrations',
        'Patronal celebrations help': 'Kept as they are.',
        Name:                         'Name',
        Grade:                        'Grade',
        Since:                        'Since',
        Until:                        'Until',
        GradeNames:                   { 3: 'Memorial', 5: 'FEAST OF THE LORD', 6: 'SOLEMNITY' }
    };
    const render = rows => {
        const div = document.createElement('div');
        div.innerHTML = patronCelebrationsHtml(rows, {
            titles:      ownTitlesOf(rows),
            catalogName: key => ({ StMartinPope: 'San Martino I, papa e martire' })[key],
            messages
        });
        return div;
    };

    it('is empty without patron rows', () => {
        expect(patronCelebrationsHtml([], { titles: {}, catalogName: () => undefined, messages })).toBe('');
    });

    it('shows the own title, else the catalog name, else the event key, with grade and years', () => {
        const cells = [...render([MARTIN, PETER, LATERAN]).querySelectorAll('tbody tr')]
            .map(tr => [...tr.cells].map(td => td.textContent));
        expect(cells).toEqual([
            ['San Martino I, papa e martire', 'Memorial', '1973', '2023'],
            ['Santi Pietro e Paolo, patroni di Roma', 'SOLEMNITY', '1973', ''],
            ['DedicationLateran', 'FEAST OF THE LORD', '1973', '']
        ]);
    });

    it('escapes what it shows', () => {
        const div = render([patron('X', 3, { name: '<img src=x onerror=alert(1)>' })]);
        expect(div.querySelector('img')).toBeNull();
        expect(div.querySelector('tbody td').textContent).toBe('<img src=x onerror=alert(1)>');
    });
});
