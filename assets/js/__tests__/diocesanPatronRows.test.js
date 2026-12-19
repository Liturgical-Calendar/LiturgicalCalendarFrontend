/**
 * The patron rows of a diocesan calendar (issue #702): which rows they are, which own titles
 * they carry, how those titles reach a save's `i18n`, and how the read-only list shows them.
 */

import { describe, it, expect } from 'vitest';
import { isPatronRow, ownTitlesOf, addPatronTitles, patronCelebrationsHtml } from '../diocesanPatronRows.js';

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
    const titles = {
        it_IT: { StsPeterPaulAp: 'Santi Pietro e Paolo, patroni di Roma' },
        en_US: { StsPeterPaulAp: 'Saints Peter and Paul, patrons of Rome', StMartinPope: '' }
    };

    it('adds every known title in every locale, and nothing for a row without one', () => {
        const i18n = { it_IT: { Other: 'Altro' }, en_US: { Other: 'Other' } };
        addPatronTitles(i18n, [MARTIN, PETER, LATERAN], ['it_IT', 'en_US'], locale => titles[locale]);
        expect(i18n).toEqual({
            it_IT: { Other: 'Altro', StsPeterPaulAp: 'Santi Pietro e Paolo, patroni di Roma' },
            en_US: { Other: 'Other', StsPeterPaulAp: 'Saints Peter and Paul, patrons of Rome' }
        });
    });

    it('never writes the text "undefined", and survives a locale with no titles loaded', () => {
        const i18n = { it_IT: {} };
        addPatronTitles(i18n, [MARTIN, LATERAN], ['it_IT', 'fr_FR'], () => undefined);
        expect(i18n).toEqual({ it_IT: {}, fr_FR: {} });
        expect(JSON.stringify(i18n)).not.toContain('undefined');
    });

    it('gives every announced locale a map, even without titles: the API refuses a missing locale', () => {
        // A calendar of patron rows alone has no other rows to create the maps.
        const i18n = {};
        addPatronTitles(i18n, [MARTIN], ['it_IT', 'en_US'], locale => titles[locale]);
        expect(i18n).toEqual({ it_IT: {}, en_US: {} });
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
