/**
 * The `setProperty` rows of a diocesan calendar: which rows they are, the state kept of them from a
 * load, the rows a save sends back unchanged, their names in each locale, and their editor.
 */

import { describe, it, expect } from 'vitest';
import {
    isPropertyRow, PROPERTY_GRADES, propertyLinesFromLoad, addPropertyLine, updatePropertyLine, removePropertyLine,
    propertyLineErrors, propertyPayloadRows, propertySaveNames, propertyKeys, propertyEditorHtml, propertyErrorId
} from '../diocesanPropertyRows.js';
import { withDecreeField } from '../rowDecree.js';

/** Lugano's calendar as the API serves it in it_IT: two dated rows and five `setProperty` rows, named. */
const luganoRows = () => [
    {
        liturgical_event: { event_key: 'BeatoManfredoSettala', name: 'B. Manfredo Settala, presbitero', color: ['white'], grade: 3, common: ['Proper'], day: 27, month: 1 },
        metadata:         { since_year: 2024, form_rownum: 0 }
    },
    { liturgical_event: { event_key: 'StsProtaseGervase', name: 'Ss. Protaso e Gervaso, martiri', grade: 3 }, metadata: { action: 'setProperty', property: 'grade', since_year: 2024, form_rownum: 1, reason: 'Kept as a memorial in the Ambrosian rite.' } },
    { liturgical_event: { event_key: 'StsProtaseGervase', name: 'Ss. Protaso e Gervaso, martiri', common: ['Proper'] }, metadata: { action: 'setProperty', property: 'common', since_year: 2024, form_rownum: 2 } },
    { liturgical_event: { event_key: 'StFrancisOfAssisi', name: 'S. Francesco d\'Assisi', grade: 3 }, metadata: { action: 'setProperty', property: 'grade', since_year: 2024, form_rownum: 3, reason: 'Kept as a memorial in the Ambrosian rite.' } },
    { liturgical_event: { event_key: 'StFrancisOfAssisi', name: 'S. Francesco d\'Assisi', common: ['Proper'] }, metadata: { action: 'setProperty', property: 'common', since_year: 2024, form_rownum: 4 } },
    { liturgical_event: { event_key: 'StFrancisOfAssisi', name: 'S. Francesco d\'Assisi' }, metadata: { action: 'setProperty', property: 'name', since_year: 2024, url: 'https://example.org/d', form_rownum: 5 } },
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

const loadedLines = () => propertyLinesFromLoad(luganoRows());
const rowsOf = lines => lines.map(line => line.row);
const namesFor = (locale, key) => NAMES[locale]?.[key];

describe('property lines', () => {
    describe('propertyLinesFromLoad', () => {
        it('keeps the reason and decree of a grade row through to the saved row (API #1256)', () => {
            const loaded = {
                liturgical_event: { event_key: 'StBavo', grade: 6 },
                metadata: {
                    action: 'setProperty', property: 'grade', since_year: 1970, form_rownum: 0,
                    reason: 'Raised for the diocese', decree: { authority: 'local_ordinary', date: '1970' }
                }
            };

            const [saved] = propertyPayloadRows(propertyLinesFromLoad([loaded]), 0);

            expect(saved).toEqual(loaded);
        });

        it('keeps exactly the setProperty rows, in order, with every field but their names', () => {
            const lines = loadedLines();

            expect(rowsOf(lines)).toEqual(PROPERTY_ROWS.map(withoutName));
            expect(lines[4].row.metadata.url).toBe('https://example.org/d');
            expect(lines.map(({ id, touched, added, titles }) => ({ id, touched, added, titles }))).toEqual(
                ['p0', 'p1', 'p2', 'p3', 'p4'].map(id => ({ id, touched: false, added: false, titles: null }))
            );
        });

        it('does not change the rows it is given', () => {
            const litcal = luganoRows();
            const lines = propertyLinesFromLoad(litcal);
            lines[0].row.liturgical_event.grade = 6;
            lines[1].row.liturgical_event.common.push('Martyrs');
            lines[2].row.metadata.since_year = 1970;

            expect(litcal).toEqual(luganoRows());
        });
    });

    it('offers optional memorial, memorial, feast and solemnity as grades', () => {
        expect(PROPERTY_GRADES).toEqual([2, 3, 4, 6]);
    });

    describe('addPropertyLine', () => {
        it('adds a grade line with no since_year', () => {
            const lines = addPropertyLine(loadedLines(), { event_key: 'StAmbrose', property: 'grade', value: 4 });
            const added = lines.at(-1);

            expect(lines).toHaveLength(6);
            expect(added.added).toBe(true);
            expect(added.touched).toBe(false);
            expect(added.row).toEqual({
                liturgical_event: { event_key: 'StAmbrose', grade: 4 },
                metadata:         { action: 'setProperty', property: 'grade', since_year: null }
            });
        });

        it('adds a common line with a copy of the commons, and a name line with its titles', () => {
            const commons = ['Pastors'];
            let lines = addPropertyLine([], { event_key: 'StAmbrose', property: 'common', value: commons });
            lines = addPropertyLine(lines, { event_key: 'StAmbrose', property: 'name', titles: { it_IT: 'S. Ambrogio' } });
            commons.push('Doctors');

            expect(lines[0].row.liturgical_event).toEqual({ event_key: 'StAmbrose', common: ['Pastors'] });
            expect(lines[0].titles).toBeNull();
            expect(lines[1].row.liturgical_event).toEqual({ event_key: 'StAmbrose' });
            expect(lines[1].row.metadata.property).toBe('name');
            expect(lines[1].titles).toEqual({ it_IT: 'S. Ambrogio' });
        });

        it('gives each added line a fresh id', () => {
            let lines = addPropertyLine(loadedLines(), { event_key: 'StAmbrose', property: 'grade', value: 4 });
            lines = addPropertyLine(lines, { event_key: 'StAmbrose', property: 'common', value: ['Pastors'] });
            const ids = lines.map(({ id }) => id);

            expect(ids.slice(5)).toEqual(['n0', 'n1']);
            expect(new Set(ids).size).toBe(ids.length);
        });
    });

    describe('updatePropertyLine', () => {
        it('changes a common line\'s commons and marks it touched, leaving the other lines as they were', () => {
            const before = loadedLines();
            const after = updatePropertyLine(before, 'p1', { value: ['Martyrs'] });

            expect(after[1].row.liturgical_event.common).toEqual(['Martyrs']);
            expect(after[1].touched).toBe(true);
            expect(after.filter((_, i) => i !== 1)).toEqual(loadedLines().filter((_, i) => i !== 1));
            expect(before).toEqual(loadedLines());
        });

        it('sets and removes until_year, and sets since_year', () => {
            let lines = updatePropertyLine(loadedLines(), 'p0', { since_year: 1970, until_year: 2000 });
            expect(lines[0].row.metadata).toMatchObject({ since_year: 1970, until_year: 2000 });

            lines = updatePropertyLine(lines, 'p0', { until_year: null });
            expect(Object.hasOwn(lines[0].row.metadata, 'until_year')).toBe(false);
        });

        it('merges titles into a name line', () => {
            let lines = updatePropertyLine(loadedLines(), 'p4', { titles: { it_IT: 'S. Francesco' } });
            lines = updatePropertyLine(lines, 'p4', { titles: { la_VA: 'S. Franciscus' } });

            expect(lines[4].titles).toEqual({ it_IT: 'S. Francesco', la_VA: 'S. Franciscus' });
            expect(lines[4].row.liturgical_event).toEqual({ event_key: 'StFrancisOfAssisi' });
        });
    });

    it('removePropertyLine removes the line by id', () => {
        const lines = removePropertyLine(loadedLines(), 'p2');

        expect(lines.map(({ id }) => id)).toEqual(['p0', 'p1', 'p3', 'p4']);
    });

    it('propertyKeys gives the lines\' event keys', () => {
        expect(propertyKeys(loadedLines())).toEqual(new Set(['StsProtaseGervase', 'StFrancisOfAssisi']));
    });

    describe('propertyLineErrors', () => {
        const LOCALES = ['it_IT', 'la_VA'];
        const errorsOf = (lines, id, locales = LOCALES) => propertyLineErrors(lines.find(line => line.id === id), lines, locales, namesFor);

        it('finds nothing in a loaded line that was not touched', () => {
            const lines = loadedLines();
            lines.forEach(line => expect(propertyLineErrors(line, lines, LOCALES, namesFor)).toEqual({}));
        });

        it('requires since_year of an added line', () => {
            const lines = addPropertyLine(loadedLines(), { event_key: 'StAmbrose', property: 'grade', value: 4 });

            // And its reason: a change of grade says why it exists (API #1256).
            expect(errorsOf(lines, 'n0')).toEqual({ since_year: 'Property since year invalid', reason: 'Property reason required' });
        });

        it('refuses a since_year out of range', () => {
            expect(errorsOf(updatePropertyLine(loadedLines(), 'p0', { since_year: 1969 }), 'p0'))
                .toEqual({ since_year: 'Property since year invalid' });
            expect(errorsOf(updatePropertyLine(loadedLines(), 'p0', { since_year: 10000 }), 'p0'))
                .toEqual({ since_year: 'Property since year invalid' });
        });

        it('refuses an until_year not after since_year', () => {
            const lines = updatePropertyLine(loadedLines(), 'p0', { since_year: 2005, until_year: 2000 });

            expect(errorsOf(lines, 'p0')).toEqual({ until_year: 'Property until year invalid' });
            expect(errorsOf(updatePropertyLine(lines, 'p0', { until_year: 2005 }), 'p0')).toEqual({ until_year: 'Property until year invalid' });
            expect(errorsOf(updatePropertyLine(lines, 'p0', { until_year: 2006 }), 'p0')).toEqual({});
        });

        it('requires at least one common', () => {
            const lines = updatePropertyLine(loadedLines(), 'p1', { value: [] });

            expect(errorsOf(lines, 'p1')).toEqual({ value: 'Property common required' });
        });

        it('refuses a change of the same property whose years overlap another\'s', () => {
            const PG = 'StsProtaseGervase';
            const base = updatePropertyLine(loadedLines(), 'p0', { since_year: 1970 });
            const overlapping = updatePropertyLine(
                addPropertyLine(base, { event_key: PG, property: 'grade', value: 4 }), 'n0', { since_year: 2000, reason: 'Raised to a feast.' }
            );

            expect(errorsOf(overlapping, 'n0')).toEqual({ overlap: 'Property change overlaps' });

            const sequential = updatePropertyLine(overlapping, 'p0', { until_year: 2000 });
            expect(errorsOf(sequential, 'n0')).toEqual({});
            expect(errorsOf(sequential, 'p0')).toEqual({});
        });

        it('refuses a second name change for a celebration, whatever its years', () => {
            // p4 renames Francis since 2024; n0 would rename him again from 1990 to 2000, years p4 does not cover.
            const lines = updatePropertyLine(
                addPropertyLine(loadedLines(), { event_key: 'StFrancisOfAssisi', property: 'name', titles: { it_IT: 'X', la_VA: 'Y' } }),
                'n0', { since_year: 1990, until_year: 2000 }
            );

            expect(errorsOf(lines, 'n0')).toEqual({ overlap: 'Property change overlaps' });
        });

        it('does not compare different properties of a celebration', () => {
            // n0 changes the common of Protase and Gervase from 2025; p0 their grade since 2024, p1 their common since 2024.
            const lines = updatePropertyLine(
                addPropertyLine(loadedLines(), { event_key: 'StsProtaseGervase', property: 'common', value: ['Martyrs'] }), 'n0', { since_year: 2025 }
            );

            expect(errorsOf(lines.filter(({ id }) => id === 'p0' || id === 'n0'), 'n0')).toEqual({});
            expect(errorsOf(lines.filter(({ id }) => id === 'p1' || id === 'n0'), 'n0')).toEqual({ overlap: 'Property change overlaps' });
        });

        it('does not compare the same property of different celebrations', () => {
            // n0 changes Protase and Gervase's common from 2025; p3 Francis's common since 2024, open-ended.
            const lines = updatePropertyLine(
                addPropertyLine(loadedLines(), { event_key: 'StsProtaseGervase', property: 'common', value: ['Martyrs'] }), 'n0', { since_year: 2025 }
            );
            const pair = lines.filter(({ id }) => id === 'p3' || id === 'n0');

            expect(pair[0].row.metadata.property).toBe('common');
            expect(errorsOf(pair, 'n0')).toEqual({});
        });

        it('requires a name line\'s title in every selected locale', () => {
            const lines = addPropertyLine(loadedLines(), { event_key: 'StAmbrose', property: 'name', titles: { it_IT: 'X' } });
            const named = updatePropertyLine(lines, 'n0', { since_year: 2025 });

            expect(errorsOf(named, 'n0')).toEqual({ 'title:la_VA': 'Property title required' });
            expect(errorsOf(updatePropertyLine(named, 'n0', { titles: { la_VA: '' } }), 'n0')).toEqual({ 'title:la_VA': 'Property title required' });
            expect(errorsOf(updatePropertyLine(named, 'n0', { titles: { la_VA: 'Y' } }), 'n0')).toEqual({});
        });

        it('requires the title of an untouched name line in a locale selected after the load', () => {
            const lines = loadedLines();

            expect(errorsOf(lines, 'p4')).toEqual({});
            expect(errorsOf(lines, 'p4', ['it_IT', 'la_VA', 'de_DE'])).toEqual({ 'title:de_DE': 'Property title required' });
        });
    });

    describe('propertySaveNames', () => {
        const LOCALES = ['it_IT', 'la_VA'];
        const noCatalog = () => undefined;

        it('sends, for untouched lines, the loaded names of their celebrations only', () => {
            expect(propertySaveNames(loadedLines(), NAMES, LOCALES, noCatalog)).toEqual({
                it_IT: { StsProtaseGervase: NAMES.it_IT.StsProtaseGervase, StFrancisOfAssisi: NAMES.it_IT.StFrancisOfAssisi },
                la_VA: { StsProtaseGervase: NAMES.la_VA.StsProtaseGervase, StFrancisOfAssisi: NAMES.la_VA.StFrancisOfAssisi }
            });
        });

        it('leaves out a loaded name that is missing or empty', () => {
            const names = { it_IT: { StsProtaseGervase: '' }, la_VA: { StFrancisOfAssisi: 'Sancti Francisci Assisiensis' } };

            expect(propertySaveNames(loadedLines(), names, LOCALES, noCatalog)).toEqual({
                it_IT: {},
                la_VA: { StFrancisOfAssisi: 'Sancti Francisci Assisiensis' }
            });
        });

        it('sends a touched name line\'s titles for its celebration', () => {
            const lines = updatePropertyLine(loadedLines(), 'p4', { titles: { it_IT: 'S. Francesco, patrono' } });
            const names = propertySaveNames(lines, NAMES, LOCALES, noCatalog);

            expect(names.it_IT.StFrancisOfAssisi).toBe('S. Francesco, patrono');
            expect(names.la_VA.StFrancisOfAssisi).toBe(NAMES.la_VA.StFrancisOfAssisi);
        });

        it('sends the catalog\'s name for a celebration added this session without a name line', () => {
            const catalog = { it_IT: { StAmbrose: 'S. Ambrogio' }, la_VA: {} };
            const lines = addPropertyLine(loadedLines(), { event_key: 'StAmbrose', property: 'grade', value: 4 });
            const names = propertySaveNames(lines, NAMES, LOCALES, (locale, key) => catalog[locale]?.[key]);

            expect(names.it_IT.StAmbrose).toBe('S. Ambrogio');
            expect(Object.hasOwn(names.la_VA, 'StAmbrose')).toBe(false);
        });

        it('does not send the catalog\'s name for a loaded celebration', () => {
            const names = propertySaveNames(loadedLines(), { it_IT: {}, la_VA: {} }, LOCALES, () => 'Catalog');

            expect(names).toEqual({ it_IT: {}, la_VA: {} });
        });

        it('sends no name for a celebration whose lines were all removed', () => {
            const lines = removePropertyLine(removePropertyLine(loadedLines(), 'p0'), 'p1');
            const names = propertySaveNames(lines, NAMES, LOCALES, noCatalog);

            expect(Object.hasOwn(names.it_IT, 'StsProtaseGervase')).toBe(false);
            expect(Object.hasOwn(names.la_VA, 'StsProtaseGervase')).toBe(false);
        });
    });
});

describe('propertyPayloadRows', () => {
    it('numbers the rows from the given form_rownum, and changes nothing else', () => {
        const rows = propertyPayloadRows(loadedLines(), 3);

        expect(rows.map(({ metadata }) => metadata.form_rownum)).toEqual([3, 4, 5, 6, 7]);
        rows.forEach((row, i) => {
            const loaded = withoutName(PROPERTY_ROWS[i]);
            expect(row).toEqual({ ...loaded, metadata: { ...loaded.metadata, form_rownum: 3 + i } });
        });
    });

    it('does not change the lines', () => {
        const lines = loadedLines();
        const rows = propertyPayloadRows(lines, 3);
        rows[1].liturgical_event.common.push('Martyrs');
        rows[4].metadata.url = 'changed';

        expect(lines).toEqual(loadedLines());
    });
});

describe('propertyEditorHtml', () => {
    const LOCALES = ['it_IT', 'la_VA'];
    const EDITOR_MESSAGES = {
        ...MESSAGES,
        'Diocesan property changes help': 'Change the grade, common or name of a celebration.',
        'Add a property change':          'Add a change',
        'Remove property change (property)': 'Remove this change to %1$s (%2$s)',
        'Property since year invalid':    'A year from 1970 to 9999 is required.',
        GradeNames:                       { 2: 'Optional memorial', 3: 'Memorial', 4: 'Feast', 6: 'Solemnity', 7: 'Feast of the Lord' }
    };
    const COMMONS = ['Proper', 'Martyrs', 'Pastors'];
    const commonOptionsHtml = selected => COMMONS
        .map(common => `<option value="${common}"${selected.includes(common) ? ' selected' : ''}>${common}</option>`).join('');
    const options = (extra = {}) => ({
        locales:     LOCALES,
        eventName:   key => NAMES.it_IT[key] ?? key,
        messages:    EDITOR_MESSAGES,
        commonOptionsHtml,
        loadedValue: () => undefined,
        namesFor,
        ...extra
    });
    const parse = (lines, extra) => {
        const template = document.createElement('template');
        template.innerHTML = propertyEditorHtml(lines, options(extra));
        return template.content;
    };

    it('groups Lugano\'s lines by celebration, naming each celebration on its first line only', () => {
        // Loaded out of order: the editor puts grade, then common, then name, within each celebration.
        const loaded = loadedLines();
        const lines = [loaded[1], loaded[0], loaded[4], loaded[2], loaded[3]];
        const rows = [...parse(lines).querySelectorAll('tr[data-line-id]')];

        expect(rows).toHaveLength(5);
        expect(rows.map(tr => tr.dataset.lineId)).toEqual(['p0', 'p1', 'p2', 'p3', 'p4']);
        expect(rows.map(tr => tr.dataset.eventKey)).toEqual([
            'StsProtaseGervase', 'StsProtaseGervase', 'StFrancisOfAssisi', 'StFrancisOfAssisi', 'StFrancisOfAssisi'
        ]);
        expect(rows.map(tr => tr.cells[0].textContent)).toEqual([
            NAMES.it_IT.StsProtaseGervase, '', NAMES.it_IT.StFrancisOfAssisi, '', ''
        ]);
        expect(rows.map(tr => tr.cells[1].textContent)).toEqual(['Grade', 'Common (or Proper)', 'Grade', 'Common (or Proper)', 'Name']);
    });

    it('offers the property grades and the loaded grade, with the current one selected', () => {
        const lines = updatePropertyLine(loadedLines(), 'p0', { value: 7 });
        const select = parse(lines, { loadedValue: id => (id === 'p0' ? 7 : undefined) })
            .querySelector('tr[data-line-id="p0"] select[data-field="value"]');

        expect([...select.options].map(option => option.value)).toEqual(['2', '3', '4', '6', '7']);
        expect(select.value).toBe('7');
        expect(select.selectedOptions[0].textContent).toBe('Feast of the Lord');
    });

    it('offers a common line the commons, with its own selected', () => {
        const lines = updatePropertyLine(loadedLines(), 'p1', { value: ['Proper', 'Martyrs'] });
        const select = parse(lines).querySelector('tr[data-line-id="p1"] select[data-field="value"]');

        expect(select.multiple).toBe(true);
        expect([...select.selectedOptions].map(option => option.value)).toEqual(['Proper', 'Martyrs']);
    });

    it('gives a name line one title input per locale, current locale first', () => {
        const lines = updatePropertyLine(loadedLines(), 'p4', { titles: { la_VA: 'S. Franciscus' } });
        const inputs = [...parse(lines).querySelectorAll('tr[data-line-id="p4"] input[data-field="title"]')];

        expect(inputs.map(input => input.dataset.locale)).toEqual(LOCALES);
        expect(inputs.map(input => input.value)).toEqual([NAMES.it_IT.StFrancisOfAssisi, 'S. Franciscus']);
    });

    it('gives each line its years and a remove button', () => {
        const lines = updatePropertyLine(loadedLines(), 'p0', { until_year: 2030 });
        const row = parse(lines).querySelector('tr[data-line-id="p0"]');

        expect(row.querySelector('input[data-field="since_year"]').value).toBe('2024');
        expect(row.querySelector('input[data-field="until_year"]').value).toBe('2030');
        expect(row.querySelector('[data-property-action="remove"]').getAttribute('aria-label')).toBe(`Remove this change to ${NAMES.it_IT.StsProtaseGervase} (Grade)`);
        expect(parse(loadedLines()).querySelector('tr[data-line-id="p1"] input[data-field="until_year"]').value).toBe('');
    });

    it('labels each line\'s value and years by the property they change', () => {
        const content = parse(loadedLines());
        const label = (id, field) => content.querySelector(`tr[data-line-id="${id}"] [data-field="${field}"]`).getAttribute('aria-label');

        expect(label('p0', 'value')).toBe('Grade');
        expect(label('p1', 'value')).toBe('Common (or Proper)');
        expect(['since_year', 'until_year'].map(field => label('p0', field))).toEqual(['Grade, Since', 'Grade, Until']);
        expect(['since_year', 'until_year'].map(field => label('p4', field))).toEqual(['Name, Since', 'Name, Until']);
    });

    it('labels each title by its locale\'s name, or by its code without one', () => {
        const titles = content => [...content.querySelectorAll('tr[data-line-id="p4"] input[data-field="title"]')]
            .map(input => input.getAttribute('aria-label'));
        const languages = { it_IT: 'Italian', la_VA: 'Latin' };

        expect(titles(parse(loadedLines(), { localeName: locale => languages[locale] }))).toEqual(['Title in Italian', 'Title in Latin']);
        expect(titles(parse(loadedLines()))).toEqual(['Title in it_IT', 'Title in la_VA']);
    });

    it('disables, empties and does not check a title in a locale whose names have not loaded', () => {
        const messages = { ...EDITOR_MESSAGES, 'Calendar not loaded in this language': 'Not loaded in this language.' };
        const content = parse(loadedLines(), { messages, namesFor: (locale, key) => (locale === 'la_VA' ? undefined : namesFor(locale, key)), unloadedLocales: new Set(['la_VA']) });
        const latin = content.querySelector('tr[data-line-id="p4"] input[data-locale="la_VA"]');
        const italian = content.querySelector('tr[data-line-id="p4"] input[data-locale="it_IT"]');

        expect(latin.disabled).toBe(true);
        expect(latin.value).toBe('');
        expect(latin.title).toBe('Not loaded in this language.');
        expect(latin.classList.contains('is-invalid')).toBe(false);
        expect(italian.disabled).toBe(false);
        expect(italian.hasAttribute('title')).toBe(false);
    });

    it('names the property in each remove button of a celebration\'s lines', () => {
        const labels = [...parse(loadedLines()).querySelectorAll('tr[data-event-key="StFrancisOfAssisi"] [data-property-action="remove"]')]
            .map(button => button.getAttribute('aria-label'));

        expect(labels).toEqual(['Grade', 'Common (or Proper)', 'Name']
            .map(property => `Remove this change to ${NAMES.it_IT.StFrancisOfAssisi} (${property})`));
    });

    it('disables, without checking them, the titles of a celebration whose name is saved from elsewhere, and says why', () => {
        const messages = { ...EDITOR_MESSAGES, 'Property name kept elsewhere': 'Its patronal or dated celebration names it.' };
        // A Latin title left empty would be an error, but for this line.
        const lines = updatePropertyLine(loadedLines(), 'p4', { titles: { la_VA: '' } });
        const content = parse(lines, { messages, namedElsewhere: new Set(['StFrancisOfAssisi']) });
        const titles = [...content.querySelectorAll('tr[data-line-id="p4"] input[data-field="title"]')];

        expect(titles.map(input => input.disabled)).toEqual([true, true]);
        expect(titles.map(input => input.title)).toEqual(Array(2).fill('Its patronal or dated celebration names it.'));
        expect(titles.some(input => input.classList.contains('is-invalid'))).toBe(false);
        expect(content.querySelector('tr[data-line-id="p4"]').textContent).toContain('Its patronal or dated celebration names it.');
        expect(parse(lines).querySelector('tr[data-line-id="p4"] input[data-locale="la_VA"]').classList.contains('is-invalid')).toBe(true);
    });

    it('marks an added line\'s missing since_year invalid, with its error', () => {
        const lines = addPropertyLine(loadedLines(), { event_key: 'StAmbrose', property: 'grade', value: 4 });
        const content = parse(lines);
        const since = content.querySelector('tr[data-line-id="n0"] input[data-field="since_year"]');
        const feedback = content.getElementById(propertyErrorId('n0', 'since_year'));

        expect(since.classList.contains('is-invalid')).toBe(true);
        expect(since.getAttribute('aria-invalid')).toBe('true');
        expect(since.getAttribute('aria-describedby')).toBe(propertyErrorId('n0', 'since_year'));
        expect(feedback.classList.contains('invalid-feedback')).toBe(true);
        expect(feedback.textContent).toBe(EDITOR_MESSAGES['Property since year invalid']);
        expect(content.querySelector('tr[data-line-id="p0"] input[data-field="since_year"]').classList.contains('is-invalid')).toBe(false);
    });

    it('marks a missing title, an empty common and an overlap, falling back to the message key', () => {
        let lines = addPropertyLine(loadedLines(), { event_key: 'StAmbrose', property: 'name', titles: { it_IT: 'S. Ambrogio' } });
        lines = updatePropertyLine(lines, 'n0', { since_year: 2025 });
        lines = updatePropertyLine(lines, 'p1', { value: [] });
        lines = updatePropertyLine(addPropertyLine(lines, { event_key: 'StsProtaseGervase', property: 'grade', value: 4 }), 'n1', { since_year: 2025 });
        const content = parse(lines);

        const title = content.querySelector('tr[data-line-id="n0"] input[data-locale="la_VA"]');
        expect(title.classList.contains('is-invalid')).toBe(true);
        expect(title.getAttribute('aria-describedby')).toBe(propertyErrorId('n0', 'title:la_VA'));
        expect(content.getElementById(propertyErrorId('n0', 'title:la_VA')).textContent).toBe('Property title required');
        expect(content.querySelector('tr[data-line-id="n0"] input[data-locale="it_IT"]').classList.contains('is-invalid')).toBe(false);

        const common = content.querySelector('tr[data-line-id="p1"] select[data-field="value"]');
        expect(common.getAttribute('aria-describedby')).toBe(propertyErrorId('p1', 'value'));

        const since = content.querySelector('tr[data-line-id="n1"] input[data-field="since_year"]');
        expect(since.getAttribute('aria-describedby')).toBe(propertyErrorId('n1', 'overlap'));
        expect(content.getElementById(propertyErrorId('n1', 'overlap')).textContent).toBe('Property change overlaps');
    });

    it('uses the errors it is given', () => {
        const content = parse(loadedLines(), { rowErrors: line => (line.id === 'p2' ? { until_year: 'Property until year invalid' } : {}) });

        expect(content.querySelectorAll('.is-invalid')).toHaveLength(1);
        expect(content.querySelector('tr[data-line-id="p2"] input[data-field="until_year"]').classList.contains('is-invalid')).toBe(true);
    });

    it('has a heading, help and the add button, but no table, without lines', () => {
        const content = parse([]);
        const add = content.getElementById('addDiocesanPropertyChange');

        expect(content.querySelector('table')).toBeNull();
        expect(content.querySelector('h5').textContent).toBe(EDITOR_MESSAGES['Diocesan property changes']);
        expect(content.textContent).toContain(EDITOR_MESSAGES['Diocesan property changes help']);
        expect(add.type).toBe('button');
        expect(add.dataset.bsToggle).toBe('modal');
        expect(add.dataset.bsTarget).toBe('#diocesanPropertyPrompt');
        expect(add.textContent).toBe('Add a change');
    });

    it('escapes every string it shows', () => {
        const lines = updatePropertyLine(loadedLines(), 'p4', { titles: { it_IT: '"><i>x</i>' } });
        const html = propertyEditorHtml(lines, options({ eventName: () => '<b>"Evil"</b>' }));
        const content = parse(lines, { eventName: () => '<b>"Evil"</b>' });

        expect(html).not.toContain('<b>');
        expect(html).not.toContain('<i>');
        expect(content.querySelector('tr[data-line-id="p0"]').cells[0].textContent).toBe('<b>"Evil"</b>');
        expect(content.querySelector('tr[data-line-id="p4"] input[data-locale="it_IT"]').value).toBe('"><i>x</i>');
    });
});

/** A change of grade says why it exists, and any change may name the decree it rests on (API #1256). */
describe('the reason and decree of a property line', () => {
    const LOCALES = ['it_IT', 'la_VA'];
    const DECREE = { authority: 'local_ordinary', protocol: '7/2024', register_id: 'N2024-1' };
    const errorsOf = (lines, id) => propertyLineErrors(lines.find(line => line.id === id), lines, LOCALES, namesFor);

    it('refuses a grade line without a reason, even a loaded one', () => {
        const lines = loadedLines();
        delete lines[0].row.metadata.reason;

        expect(errorsOf(lines, 'p0')).toEqual({ reason: 'Property reason required' });
        expect(errorsOf(updatePropertyLine(loadedLines(), 'p2', { reason: ' ' }), 'p2')).toEqual({ reason: 'Property reason required' });
    });

    it('asks no reason of a common or name line', () => {
        expect(errorsOf(loadedLines(), 'p1')).toEqual({});
        expect(errorsOf(loadedLines(), 'p4')).toEqual({});
    });

    it('refuses a decree with an authority alone, or a protocol that starts with "Prot"', () => {
        expect(errorsOf(updatePropertyLine(loadedLines(), 'p1', { decree: { authority: 'dicastery' } }), 'p1'))
            .toEqual({ decree_authority: 'Decree reference required' });
        expect(errorsOf(updatePropertyLine(loadedLines(), 'p1', { decree: { authority: 'dicastery', protocol: 'Prot. 7/24' } }), 'p1'))
            .toEqual({ decree_protocol: 'Decree protocol invalid' });
    });

    it('merges a decree input into the line\'s decree', () => {
        let lines = updatePropertyLine(loadedLines(), 'p0', { decree: withDecreeField(undefined, 'decree_authority', 'dicastery') });
        lines = updatePropertyLine(lines, 'p0', { decree: withDecreeField(undefined, 'decree_date', '2024-05') });

        expect(lines[0].row.metadata.decree).toEqual({ authority: 'dicastery', date: '2024-05' });
        expect(lines[0].touched).toBe(true);
    });

    it('saves the reason and decree typed, keeping the loaded decree\'s other fields, and no decree without an authority', () => {
        const loaded = luganoRows();
        loaded[1].metadata.decree = DECREE;
        let lines = propertyLinesFromLoad(loaded);
        lines = updatePropertyLine(lines, 'p0', { reason: ' Raised to a feast. ', decree: { protocol: '', date: '2024' } });
        lines = updatePropertyLine(lines, 'p2', { decree: { authority: '' , protocol: '1/24' } });

        const rows = propertyPayloadRows(lines, 0);

        expect(rows[0].metadata).toMatchObject({ reason: 'Raised to a feast.', decree: { authority: 'local_ordinary', date: '2024', register_id: 'N2024-1' } });
        expect(rows[0].metadata.decree).not.toHaveProperty('protocol');
        expect(rows[2].metadata).not.toHaveProperty('decree');
    });

    it('draws a required reason input on grade lines only, and the decree inputs on every line', () => {
        const template = document.createElement('template');
        template.innerHTML = propertyEditorHtml(loadedLines(), {
            locales: LOCALES, eventName: key => key, messages: {}, commonOptionsHtml: () => '', namesFor
        });
        const line = id => template.content.querySelector(`tr[data-line-id="${id}"]`);

        expect(line('p0').querySelector('[data-field="reason"]').required).toBe(true);
        expect(line('p0').querySelector('[data-field="reason"]').value).toBe('Kept as a memorial in the Ambrosian rite.');
        expect(line('p1').querySelector('[data-field="reason"]')).toBeNull();
        for (const id of ['p0', 'p1', 'p4']) {
            expect(Array.from(line(id).querySelector('select[data-field="decree_authority"]').options, ({ value }) => value))
                .toEqual(['', 'dicastery', 'bishops_conference', 'local_ordinary']);
            expect(line(id).querySelector('[data-field="decree_protocol"]')).not.toBeNull();
            expect(line(id).querySelector('[data-field="decree_date"]')).not.toBeNull();
        }
    });

    it('marks a missing reason', () => {
        const lines = updatePropertyLine(loadedLines(), 'p0', { reason: '' });
        const template = document.createElement('template');
        template.innerHTML = propertyEditorHtml(lines, {
            locales: LOCALES, eventName: key => key, messages: {}, commonOptionsHtml: () => '', namesFor
        });
        const reason = template.content.querySelector('tr[data-line-id="p0"] [data-field="reason"]');

        expect(reason.classList.contains('is-invalid')).toBe(true);
        expect(reason.getAttribute('aria-describedby')).toBe(propertyErrorId('p0', 'reason'));
    });
});
