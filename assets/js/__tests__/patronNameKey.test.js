/**
 * A national calendar's `makePatron` row may name itself from an i18n key of its own (`name_key`, API #1112), so that
 * two rows for one event carry different names in different years: Italy's St Catherine of Siena is "vergine, patrona
 * d'Italia" until 1970 and "vergine e dottore della Chiesa, patrona d'Italia" from 1971.
 *
 * The editor has no control for the key, so a load and save must carry it through untouched; dropping it would give
 * both rows the second row's name, silently restoring the Doctor title to 1970.
 */

import { describe, it, expect } from 'vitest';
import { NationalCalendarPayload, nameKeyOf } from '../NationalCalendarPayload.js';
import { rememberNameKey, rowNameKey, saveNameKey } from '../patronNameKey.js';

const URL_1939 = 'https://www.vatican.va/content/pius-xii/it/briefs/documents/hf_p-xii_brief_19390618_patroni-italia.html';

/** Italy's two St Catherine rows, as stored in the API's IT.json. */
const catherineRows = () => [
    {
        liturgical_event: { event_key: 'StCatherineSiena', grade: 4, name_key: 'StCatherineSiena_1970' },
        metadata: { action: 'makePatron', since_year: 1939, until_year: 1971, url: URL_1939 }
    },
    {
        liturgical_event: { event_key: 'StCatherineSiena', grade: 4 },
        metadata: { action: 'makePatron', since_year: 1971, until_year: 1999, url: URL_1939 }
    }
];

const i18n = () => ({
    it_IT: {
        StCatherineSiena: "Santa Caterina da Siena, vergine e dottore della Chiesa, patrona d'Italia",
        StCatherineSiena_1970: "Santa Caterina da Siena, vergine, patrona d'Italia"
    }
});

/**
 * One of the US calendar's `setProperty` name rows (API #1333): St Elizabeth Ann Seton is named a saint from her
 * canonization until the 1985 Sacramentary prints her name so. Her createNew row keeps its name under the event_key.
 */
const setonNameRow = () => ({
    liturgical_event: {
        event_key: 'StElizabethSeton',
        name_key: 'StElizabethSeton_1976',
        name: 'Saint Elizabeth Ann Seton, Religious'
    },
    metadata: { action: 'setProperty', property: 'name', since_year: 1976, until_year: 1986 }
});

const settings = { epiphany: 'JAN6', ascension: 'SUNDAY', corpus_christi: 'SUNDAY', eternal_high_priest: false };
const metadata = { nation: 'IT', locales: ['it_IT'], wider_regions: ['europe'], missals: ['IT_1983', 'IT_2020'] };

describe('NationalCalendarPayload and name_key', () => {
    const usMetadata = { nation: 'US', locales: ['en_US'], wider_regions: ['americas'], missals: ['US_2011'] };
    const usI18n = () => ({
        en_US: {
            StElizabethSeton: 'Saint Elizabeth Ann Seton, Religious',
            StElizabethSeton_1976: 'Saint Elizabeth Ann Seton, Religious'
        }
    });

    it('keeps a setProperty name row\'s name and name_key', () => {
        const payload = new NationalCalendarPayload([setonNameRow()], settings, usMetadata, usI18n());
        const saved = JSON.parse(JSON.stringify(payload)).litcal[0].liturgical_event;
        expect(saved).toEqual({
            event_key: 'StElizabethSeton',
            name_key: 'StElizabethSeton_1976',
            name: 'Saint Elizabeth Ann Seton, Religious'
        });
    });

    it('requires a setProperty name row\'s name under its name_key in every locale', () => {
        const translations = usI18n();
        delete translations.en_US.StElizabethSeton_1976;
        expect(() => new NationalCalendarPayload([setonNameRow()], settings, usMetadata, translations)).toThrow(/StElizabethSeton_1976/);
    });

    it('keeps a makePatron row\'s name_key', () => {
        const payload = new NationalCalendarPayload(catherineRows(), settings, metadata, i18n());
        expect(payload.litcal[0].liturgical_event.name_key).toBe('StCatherineSiena_1970');
        expect(payload.litcal[1].liturgical_event).not.toHaveProperty('name_key');
        expect(JSON.parse(JSON.stringify(payload)).litcal[0].liturgical_event.name_key).toBe('StCatherineSiena_1970');
    });

    it('requires the name under the name_key in every locale', () => {
        const translations = i18n();
        delete translations.it_IT.StCatherineSiena_1970;
        expect(() => new NationalCalendarPayload(catherineRows(), settings, metadata, translations)).toThrow(/StCatherineSiena_1970/);
    });

    it('rejects a name_key that is not a non-empty string', () => {
        const rows = catherineRows();
        rows[0].liturgical_event.name_key = '';
        expect(() => new NationalCalendarPayload(rows, settings, metadata, i18n())).toThrow(/name_key/);
    });

    it('names a row by its event_key when it has no name_key', () => {
        expect(nameKeyOf({ event_key: 'StFrancisAssisi' })).toBe('StFrancisAssisi');
        expect(nameKeyOf({ event_key: 'StCatherineSiena', name_key: 'StCatherineSiena_1970' })).toBe('StCatherineSiena_1970');
    });
});

describe('the editor row keeps its name_key', () => {
    const rowFor = (item) => {
        const row = document.createElement('div');
        row.className = 'row';
        rememberNameKey(row, item);
        return row;
    };

    it('reads and saves a loaded row\'s name under its name_key', () => {
        const [first, second] = catherineRows();
        expect(rowNameKey(rowFor(first), 'StCatherineSiena')).toBe('StCatherineSiena_1970');
        expect(rowNameKey(rowFor(second), 'StCatherineSiena')).toBe('StCatherineSiena');
    });

    it('drops the name_key once the row names another event', () => {
        expect(rowNameKey(rowFor(catherineRows()[0]), 'StFrancisAssisi')).toBe('StFrancisAssisi');
    });

    it('keeps the name_key of a setProperty row that renames the event', () => {
        expect(rowNameKey(rowFor(setonNameRow()), 'StElizabethSeton')).toBe('StElizabethSeton_1976');
    });

    it('keeps no name_key for other rows', () => {
        const gradeRow = rowFor({
            liturgical_event: { event_key: 'StCatherineSiena', name_key: 'StCatherineSiena_1970', grade: 3 },
            metadata: { action: 'setProperty', property: 'grade', since_year: 1970 }
        });
        expect(rowNameKey(gradeRow, 'StCatherineSiena')).toBe('StCatherineSiena');
        const moveRow = rowFor({
            liturgical_event: { event_key: 'StCatherineSiena', name_key: 'StCatherineSiena_1970', day: 29, month: 4 },
            metadata: { action: 'moveEvent', since_year: 1970 }
        });
        expect(rowNameKey(moveRow, 'StCatherineSiena')).toBe('StCatherineSiena');
    });
});

describe('saving a row puts its name_key back on the liturgical_event', () => {
    const savedFrom = (item, action, eventKey) => {
        const row = document.createElement('div');
        row.className = 'row';
        rememberNameKey(row, item);
        const input = document.createElement('input');
        input.className = 'litEventEventKey';
        input.value = eventKey;
        row.appendChild(input);
        const liturgicalEvent = { event_key: eventKey };
        saveNameKey(row, action, liturgicalEvent, item.metadata.property);
        return liturgicalEvent;
    };

    it('saves the kept name_key of a makePatron row', () => {
        const [first, second] = catherineRows();
        expect(savedFrom(first, 'makePatron', 'StCatherineSiena').name_key).toBe('StCatherineSiena_1970');
        expect(savedFrom(second, 'makePatron', 'StCatherineSiena')).not.toHaveProperty('name_key');
    });

    it('saves none once the row names another event', () => {
        expect(savedFrom(catherineRows()[0], 'makePatron', 'StFrancisAssisi')).not.toHaveProperty('name_key');
    });

    it('saves the kept name_key of a setProperty row that renames the event', () => {
        expect(savedFrom(setonNameRow(), 'setProperty', 'StElizabethSeton').name_key).toBe('StElizabethSeton_1976');
    });

    it('saves none for another action', () => {
        expect(savedFrom(catherineRows()[0], 'setProperty', 'StCatherineSiena')).not.toHaveProperty('name_key');
        expect(savedFrom(catherineRows()[0], 'moveEvent', 'StCatherineSiena')).not.toHaveProperty('name_key');
    });
});
