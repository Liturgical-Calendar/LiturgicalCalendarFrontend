/**
 * A calendar row's `metadata` may carry a `decree` and a `reason` (API #1256): a `makePatron` row and a grade
 * `setProperty` row must have a `reason`, and a `moveEvent` row rests on a `missal` or a `decree`. The editor has
 * no control for the decree, so loading a calendar and saving it unchanged must hand both back as they were.
 */
import { describe, it, expect } from 'vitest';

import { NationalCalendarPayload } from '../NationalCalendarPayload.js';
import { patronStateFromLoad, patronPayloadRows } from '../diocesanPatronRows.js';
import { rememberRowMetadata, saveRowMetadata } from '../rowMetadata.js';

const SETTINGS = {
    epiphany: 'JAN6',
    ascension: 'THURSDAY',
    corpus_christi: 'THURSDAY',
    eternal_high_priest: false
};

const METADATA = { nation: 'NL', locales: ['nl_NL'], wider_regions: [], missals: [] };

const DECREE = {
    authority: 'dicastery',
    protocol: '291/15',
    date: '2015-03',
    url: 'https://example.org/decree',
    register_id: 'r-1',
    decree_id: 'd-1'
};

const ROWS = [
    {
        liturgical_event: { event_key: 'StWillibrord', grade: 4 },
        metadata: { action: 'makePatron', since_year: 1970, url: 'https://example.org/patron', reason: 'Patron', decree: DECREE }
    },
    {
        liturgical_event: { event_key: 'StThereseChildJesus', grade: 4 },
        metadata: {
            action: 'setProperty', property: 'grade', since_year: 1997,
            url: 'https://example.org/grade', reason: 'Raised in rank', decree: DECREE
        }
    },
    {
        liturgical_event: { event_key: 'StBoniface', day: 5, month: 6 },
        metadata: { action: 'moveEvent', since_year: 2004, missal: 'EDITIO_TYPICA_TERTIA_2002', reason: 'Moved', decree: DECREE }
    },
    {
        liturgical_event: { event_key: 'StBenedict', day: 12, month: 7 },
        metadata: { action: 'moveEvent', since_year: 2016, reason: 'Moved by decree', decree: DECREE }
    },
    {
        liturgical_event: { event_key: 'StLidwina', day: 14, month: 4, color: ['white'], grade: 2, common: [] },
        metadata: { action: 'createNew', since_year: 1970, reason: 'Local saint', decree: DECREE }
    }
];

const I18N = { nl_NL: { StWillibrord: 'Willibrord', StLidwina: 'Liduina' } };

const save = (litcal) => JSON.parse(JSON.stringify(new NationalCalendarPayload(litcal, SETTINGS, { ...METADATA }, I18N)));

describe('the metadata of a saved row', () => {
    it('keeps reason and decree when a loaded calendar is saved unchanged', () => {
        const saved = save(structuredClone(ROWS));

        expect(saved.litcal.map(({ metadata }) => metadata)).toEqual(ROWS.map(({ metadata }) => metadata));
    });

    it.each([['makePatron', ROWS[0]], ['setProperty', ROWS[1]]])('sends no url_lang_map on a %s row, which only a wider region takes', (action, loaded) => {
        const row = structuredClone(loaded);
        row.metadata.url_lang_map = { NL: 'nl' };

        expect(save([row]).litcal[0].metadata).toEqual(loaded.metadata);
    });

    it.each([['moveEvent', ROWS[3]], ['createNew', ROWS[4]]])('sends no url on a %s row, whose act is in decree.url', (action, loaded) => {
        const row = structuredClone(loaded);
        row.metadata.url = 'https://example.org/typed';
        row.metadata.url_lang_map = { NL: 'nl' };

        expect(save([row]).litcal[0].metadata).toEqual(loaded.metadata);
    });

    it('adds neither reason nor decree to a row without them', () => {
        const row = { liturgical_event: { event_key: 'StWillibrord', grade: 4 }, metadata: { action: 'makePatron', since_year: 1970 } };

        expect(save([row]).litcal[0].metadata).toEqual(row.metadata);
    });

    it('refuses a moveEvent row with neither missal nor decree', () => {
        const row = { liturgical_event: { event_key: 'StBoniface', day: 5, month: 6 }, metadata: { action: 'moveEvent', since_year: 2004, reason: 'Moved' } };

        expect(() => save([row])).toThrow('since_year, reason, and either missal or decree parameters are required');
    });

    it('refuses a moveEvent row without a reason', () => {
        const row = structuredClone(ROWS[3]);
        delete row.metadata.reason;

        expect(() => save([row])).toThrow('since_year, reason, and either missal or decree parameters are required');
    });

    it('keeps reason and decree of a diocesan makePatron row', () => {
        const loaded = {
            liturgical_event: { event_key: 'StBavo', grade: 6 },
            metadata: { action: 'makePatron', since_year: 1970, form_rownum: 0, reason: 'Patron of the diocese', decree: DECREE }
        };

        const [saved] = patronPayloadRows(patronStateFromLoad([loaded], 'nl_NL'));

        expect(saved.metadata).toEqual(loaded.metadata);
    });
});

/** The national and wider region forms rebuild each row from its controls: what has no control is kept aside. */
describe('a form row of a national or wider region calendar', () => {
    const formRow = (eventKey) => {
        const row = document.createElement('div');
        row.innerHTML = `<input class="litEventEventKey" value="${eventKey}">`;
        return row;
    };

    it('gives back the reason and decree it was loaded with', () => {
        const row = formRow('StWillibrord');
        rememberRowMetadata(row, ROWS[0]);

        const metadata = { action: 'makePatron', since_year: 1970 };
        saveRowMetadata(row, metadata);

        expect(metadata).toEqual({ action: 'makePatron', since_year: 1970, reason: 'Patron', decree: DECREE });
    });

    it('gives nothing once the row names another event', () => {
        const row = formRow('StWillibrord');
        rememberRowMetadata(row, ROWS[0]);
        row.querySelector('.litEventEventKey').value = 'StBoniface';

        const metadata = { action: 'makePatron', since_year: 1970 };
        saveRowMetadata(row, metadata);

        expect(metadata).toEqual({ action: 'makePatron', since_year: 1970 });
    });

    it('sends no empty missal for a moveEvent that rests on a decree', () => {
        const row = formRow('StBenedict');
        rememberRowMetadata(row, ROWS[3]);

        const metadata = { action: 'moveEvent', since_year: 2016, missal: '', reason: 'Moved by decree' };
        saveRowMetadata(row, metadata);

        expect(metadata).toEqual(ROWS[3].metadata);
    });

    it('does not restore a reason the user cleared in its field', () => {
        const row = formRow('StBoniface');
        rememberRowMetadata(row, ROWS[2]);

        const metadata = { action: 'moveEvent', since_year: 2004, missal: 'EDITIO_TYPICA_TERTIA_2002', reason: '' };
        saveRowMetadata(row, metadata);

        expect(metadata).not.toHaveProperty('reason');
        expect(metadata.decree).toEqual(DECREE);
    });
});
