/**
 * The `setProperty` rows of a diocesan calendar: which rows they are, the state kept of them from a
 * load, the rows a save sends back unchanged, their names in each locale, and their read-only table.
 */

import { describe, it, expect } from 'vitest';
import { isPropertyRow, propertyStateFromLoad, propertyPayloadRows, propertyNames, propertyRowsHtml } from '../diocesanPropertyRows.js';

/** Lugano's calendar as the API serves it in it_IT: two dated rows and five `setProperty` rows, named. */
const luganoRows = () => [
    {
        liturgical_event: { event_key: 'BeatoManfredoSettala', name: 'B. Manfredo Settala, presbitero', color: ['white'], grade: 3, common: ['Proper'], day: 27, month: 1 },
        metadata:         { since_year: 2024, form_rownum: 0 }
    },
    { liturgical_event: { event_key: 'StsProtaseGervase', name: 'Ss. Protaso e Gervaso, martiri', grade: 3 }, metadata: { action: 'setProperty', property: 'grade', since_year: 2024, form_rownum: 1 } },
    { liturgical_event: { event_key: 'StsProtaseGervase', name: 'Ss. Protaso e Gervaso, martiri', common: ['Proper'] }, metadata: { action: 'setProperty', property: 'common', since_year: 2024, form_rownum: 2 } },
    { liturgical_event: { event_key: 'StFrancisOfAssisi', name: 'S. Francesco d\'Assisi', grade: 3 }, metadata: { action: 'setProperty', property: 'grade', since_year: 2024, form_rownum: 3 } },
    { liturgical_event: { event_key: 'StFrancisOfAssisi', name: 'S. Francesco d\'Assisi', common: ['Proper'] }, metadata: { action: 'setProperty', property: 'common', since_year: 2024, form_rownum: 4 } },
    { liturgical_event: { event_key: 'StFrancisOfAssisi', name: 'S. Francesco d\'Assisi' }, metadata: { action: 'setProperty', property: 'name', since_year: 2024, form_rownum: 5 } },
    {
        liturgical_event: { event_key: 'SanLuigiGuanella', name: 'S. Luigi Guanella, presbitero', color: ['white'], grade: 6, common: ['Proper'], day: 24, month: 10 },
        metadata:         { since_year: 2024, form_rownum: 6 }
    }
];

const PROPERTY_ROWS = luganoRows().slice(1, 6);

/** The calendar's translation files, which name its dated rows too. */
const NAMES = {
    it_IT: {
        BeatoManfredoSettala: 'B. Manfredo Settala, presbitero',
        StsProtaseGervase:    'Ss. Protaso e Gervaso, martiri',
        StFrancisOfAssisi:    'S. Francesco d\'Assisi',
        SanLuigiGuanella:     'S. Luigi Guanella, presbitero'
    },
    la_VA: {
        BeatoManfredoSettala: 'Beati Manfredi Settala, presbyteri',
        StsProtaseGervase:    'Sanctorum Protasii et Gervasii, martyrum',
        StFrancisOfAssisi:    'Sancti Francisci Assisiensis',
        SanLuigiGuanella:     'Sancti Aloisii Guanella, presbyteri'
    }
};

const withoutName = row => {
    const copy = structuredClone(row);
    delete copy.liturgical_event.name;
    return copy;
};

const MESSAGES = {
    Celebration:              'Celebration',
    Since:                    'Since',
    Until:                    'Until',
    Name:                     'Name',
    Grade:                    'Grade',
    'Common (or Proper)':     'Common (or Proper)',
    'Diocesan property':      'Property',
    'Diocesan property value': 'Value',
    'Diocesan property changes': 'Changes to existing celebrations',
    'Diocesan property changes read-only': 'These changes cannot be edited here yet: they are saved as they are.',
    GradeNames:               { 3: 'Memorial', 6: 'Solemnity' }
};

describe('isPropertyRow', () => {
    it('is true only for a setProperty row', () => {
        expect(isPropertyRow(PROPERTY_ROWS[0])).toBe(true);
        expect(isPropertyRow(luganoRows()[0])).toBe(false);
        expect(isPropertyRow({ liturgical_event: { event_key: 'X' }, metadata: { action: 'makePatron' } })).toBe(false);
        expect(isPropertyRow(undefined)).toBe(false);
    });
});

describe('propertyStateFromLoad', () => {
    it('keeps exactly the setProperty rows, in order, without their names', () => {
        expect(propertyStateFromLoad(luganoRows())).toEqual(PROPERTY_ROWS.map(withoutName));
    });

    it('does not change the rows it is given', () => {
        const litcal = luganoRows();
        const state = propertyStateFromLoad(litcal);
        state[0].liturgical_event.grade = 6;
        state[1].liturgical_event.common.push('Martyrs');
        state[2].metadata.since_year = 1970;

        expect(litcal).toEqual(luganoRows());
    });
});

describe('propertyPayloadRows', () => {
    it('numbers the rows from the given form_rownum, and changes nothing else', () => {
        const rows = propertyPayloadRows(propertyStateFromLoad(luganoRows()), 3);

        expect(rows.map(({ metadata }) => metadata.form_rownum)).toEqual([3, 4, 5, 6, 7]);
        rows.forEach((row, i) => {
            const loaded = withoutName(PROPERTY_ROWS[i]);
            expect(row).toEqual({ ...loaded, metadata: { ...loaded.metadata, form_rownum: 3 + i } });
        });
    });

    it('does not change the state', () => {
        const state = propertyStateFromLoad(luganoRows());
        const rows = propertyPayloadRows(state, 3);
        rows[1].liturgical_event.common.push('Martyrs');

        expect(state).toEqual(PROPERTY_ROWS.map(withoutName));
    });
});

describe('propertyNames', () => {
    it('keeps, in each locale, the names of the rows\' celebrations only', () => {
        expect(propertyNames(propertyStateFromLoad(luganoRows()), NAMES)).toEqual({
            it_IT: { StsProtaseGervase: NAMES.it_IT.StsProtaseGervase, StFrancisOfAssisi: NAMES.it_IT.StFrancisOfAssisi },
            la_VA: { StsProtaseGervase: NAMES.la_VA.StsProtaseGervase, StFrancisOfAssisi: NAMES.la_VA.StFrancisOfAssisi }
        });
    });

    it('leaves out a name a locale lacks, or that is empty', () => {
        const names = { it_IT: { StsProtaseGervase: '' }, la_VA: { StFrancisOfAssisi: 'Sancti Francisci Assisiensis' } };

        expect(propertyNames(propertyStateFromLoad(luganoRows()), names)).toEqual({
            it_IT: {},
            la_VA: { StFrancisOfAssisi: 'Sancti Francisci Assisiensis' }
        });
    });
});

describe('propertyRowsHtml', () => {
    const html = state => propertyRowsHtml(state, { eventName: key => NAMES.it_IT[key] ?? key, messages: MESSAGES });
    const table = state => {
        const container = document.createElement('div');
        container.innerHTML = html(state);
        return container;
    };

    it('labels each common with the label it is given', () => {
        const labels = { Proper: 'Proprio', Martyrs: 'Comune dei martiri' };
        const state = propertyStateFromLoad(luganoRows());
        state[1].liturgical_event.common = ['Proper', 'Martyrs'];
        const container = document.createElement('div');
        container.innerHTML = propertyRowsHtml(state, {
            eventName: key => NAMES.it_IT[key] ?? key, messages: MESSAGES, commonLabel: common => labels[common] ?? common
        });
        const commonRow = container.querySelectorAll('tbody tr')[1];
        expect(commonRow.children[2].textContent).toBe('Proprio, Comune dei martiri');
    });

    it('shows a common without a label as it is', () => {
        const container = document.createElement('div');
        container.innerHTML = propertyRowsHtml(propertyStateFromLoad(luganoRows()), {
            eventName: key => key, messages: MESSAGES, commonLabel: () => undefined
        });
        expect(container.querySelectorAll('tbody tr')[1].children[2].textContent).toBe('Proper');
    });

    it('is empty without rows', () => {
        expect(propertyRowsHtml([], { eventName: key => key, messages: MESSAGES })).toBe('');
    });

    it('lists each row read-only: celebration, property, value, since, until', () => {
        const container = table(propertyStateFromLoad(luganoRows()));
        const rows = [...container.querySelectorAll('tbody tr')].map(tr => [...tr.cells].map(td => td.textContent));

        expect(rows).toEqual([
            ['Ss. Protaso e Gervaso, martiri', 'Grade', 'Memorial', '2024', ''],
            ['Ss. Protaso e Gervaso, martiri', 'Common (or Proper)', 'Proper', '2024', ''],
            ['S. Francesco d\'Assisi', 'Grade', 'Memorial', '2024', ''],
            ['S. Francesco d\'Assisi', 'Common (or Proper)', 'Proper', '2024', ''],
            ['S. Francesco d\'Assisi', 'Name', 'S. Francesco d\'Assisi', '2024', '']
        ]);
        expect(container.querySelectorAll('input, select, textarea, button')).toHaveLength(0);
        expect(container.textContent).toContain(MESSAGES['Diocesan property changes read-only']);
    });

    it('escapes the data', () => {
        const state = [{ liturgical_event: { event_key: 'X', grade: 3 }, metadata: { action: 'setProperty', property: 'grade', since_year: 2024, until_year: 2030 } }];
        const out = propertyRowsHtml(state, { eventName: () => '<b>"Evil"</b>', messages: MESSAGES });

        expect(out).not.toContain('<b>');
        expect(out).toContain('&lt;b&gt;&quot;Evil&quot;&lt;/b&gt;');
    });
});
