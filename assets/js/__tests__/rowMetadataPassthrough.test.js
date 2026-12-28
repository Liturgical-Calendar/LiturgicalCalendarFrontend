/**
 * A calendar row's `metadata` may carry a `decree` and a `reason` (API #1256): a `makePatron` row and a grade
 * `setProperty` row must have a `reason`, and a `moveEvent` row rests on a `missal` or a `decree`. The editor has
 * no control for the decree, so loading a calendar and saving it unchanged must hand both back as they were.
 */
import { describe, it, expect } from 'vitest';

import { NationalCalendarPayload } from '../NationalCalendarPayload.js';
import { patronStateFromLoad, patronPayloadRows } from '../diocesanPatronRows.js';
import { rememberRowMetadata, saveRowMetadata, formRowProblem } from '../rowMetadata.js';
import { payloadProperties, metadataProperties } from '../FormControls.js';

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
        metadata: {
            action: 'moveEvent', since_year: 2004, missal: 'EDITIO_TYPICA_TERTIA_2002', reason: 'Moved', decree: DECREE,
            makes_room_for: 'StLidwina'
        }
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

/** The reason and decree inputs of a national or wider region row (API #1256). */
describe('the reason and decree typed in a national or wider region row', () => {
    const formRow = ({ eventKey, action, property, reason, decree, missal }) => {
        const row = document.createElement('div');
        row.dataset.action = action;
        if (property !== undefined) {
            row.dataset.prop = property;
        }
        row.innerHTML = `<input class="litEventEventKey" value="${eventKey}">`
            + (reason === undefined ? '' : '<input class="litEventReason">')
            + (missal === undefined ? '' : `<select class="litEventMissal"><option value=""></option><option value="EDITIO_TYPICA_TERTIA_2002"></option></select>`)
            + '<select class="litEventDecreeAuthority"><option value=""></option><option value="dicastery"></option>'
            + '<option value="bishops_conference"></option><option value="local_ordinary"></option></select>'
            + '<input class="litEventDecreeProtocol"><input class="litEventDecreeDate">';
        if (reason !== undefined) {
            row.querySelector('.litEventReason').value = reason;
        }
        if (missal !== undefined) {
            row.querySelector('.litEventMissal').value = missal;
        }
        row.querySelector('.litEventDecreeAuthority').value = decree?.authority ?? '';
        row.querySelector('.litEventDecreeProtocol').value = decree?.protocol ?? '';
        row.querySelector('.litEventDecreeDate').value = decree?.date ?? '';
        return row;
    };

    it.each([
        ['makePatron', undefined],
        ['setProperty', 'grade'],
        ['moveEvent', undefined]
    ])('reads the reason of a %s %s row into its metadata', (action, property) => {
        const row = formRow({ eventKey: 'StWillibrord', action, property, reason: '  Patron of the Netherlands. ' });
        const metadata = { action, since_year: 1970 };

        saveRowMetadata(row, metadata);

        expect(metadata.reason).toBe('Patron of the Netherlands.');
    });

    it.each([['makePatron'], ['setProperty'], ['moveEvent']])('has the form read the reason of a %s row', action => {
        expect(payloadProperties[action]).toContain('reason');
        expect(metadataProperties).toContain('reason');
    });

    it('builds the decree from its inputs, leaving out the empty ones', () => {
        const row = formRow({ eventKey: 'StWillibrord', action: 'makePatron', reason: 'Patron', decree: { authority: 'dicastery', protocol: '291/15' } });
        const metadata = { action: 'makePatron', since_year: 1970 };

        saveRowMetadata(row, metadata);

        expect(metadata.decree).toEqual({ authority: 'dicastery', protocol: '291/15' });
    });

    it('keeps the loaded decree\'s fields that have no input, while the inputs win', () => {
        const row = formRow({ eventKey: 'StWillibrord', action: 'makePatron', reason: 'Patron', decree: { authority: 'local_ordinary', date: '2016' } });
        rememberRowMetadata(row, ROWS[0]);
        const metadata = { action: 'makePatron', since_year: 1970 };

        saveRowMetadata(row, metadata);

        expect(metadata.decree).toEqual({ url: DECREE.url, register_id: DECREE.register_id, decree_id: DECREE.decree_id, authority: 'local_ordinary', date: '2016' });
    });

    it('sends no decree once its authority is emptied', () => {
        const row = formRow({ eventKey: 'StWillibrord', action: 'makePatron', reason: 'Patron', decree: { protocol: '291/15' } });
        rememberRowMetadata(row, ROWS[0]);
        const metadata = { action: 'makePatron', since_year: 1970 };

        saveRowMetadata(row, metadata);

        expect(metadata).not.toHaveProperty('decree');
    });

    it('drops the loaded decree\'s other fields once the row names another event', () => {
        const row = formRow({ eventKey: 'StBoniface', action: 'makePatron', reason: 'Patron', decree: { authority: 'dicastery', protocol: '1/16' } });
        rememberRowMetadata(row, ROWS[0]);
        const metadata = { action: 'makePatron', since_year: 1970 };

        saveRowMetadata(row, metadata);

        expect(metadata.decree).toEqual({ authority: 'dicastery', protocol: '1/16' });
    });

    it('keeps the loaded reason of a row that has no reason field', () => {
        const row = formRow({ eventKey: 'StLidwina', action: 'createNew', decree: DECREE });
        rememberRowMetadata(row, ROWS[4]);
        const metadata = { action: 'createNew', since_year: 1970 };

        saveRowMetadata(row, metadata);

        expect(metadata).toEqual(ROWS[4].metadata);
    });

    it('saves a move that rests on a decree without a missal', () => {
        const row = formRow({ eventKey: 'StBenedict', action: 'moveEvent', reason: 'Moved by decree', missal: '', decree: { authority: 'dicastery', protocol: '291/15' } });
        const metadata = { action: 'moveEvent', since_year: 2016, missal: '' };

        saveRowMetadata(row, metadata);

        expect(metadata).toEqual({ action: 'moveEvent', since_year: 2016, reason: 'Moved by decree', decree: { authority: 'dicastery', protocol: '291/15' } });
        expect(save([{ liturgical_event: { event_key: 'StBenedict', day: 12, month: 7 }, metadata }]).litcal[0].metadata).toEqual(metadata);
    });

    describe('formRowProblem', () => {
        it('finds nothing in a valid row', () => {
            expect(formRowProblem(formRow({ eventKey: 'StWillibrord', action: 'makePatron', reason: 'Patron' }))).toBeNull();
            expect(formRowProblem(formRow({
                eventKey: 'StBenedict', action: 'moveEvent', reason: 'Moved', missal: '', decree: { authority: 'dicastery', date: '2016-02' }
            }))).toBeNull();
        });

        it('refuses an authority with nothing else', () => {
            const row = formRow({ eventKey: 'StBoniface', action: 'makePatron', reason: 'Patron', decree: { authority: 'dicastery' } });

            expect(formRowProblem(row)).toEqual({ field: 'authority', message: 'Decree reference required' });
        });

        it('takes a kept url as the decree\'s reference', () => {
            const row = formRow({ eventKey: 'StWillibrord', action: 'makePatron', reason: 'Patron', decree: { authority: 'dicastery' } });
            rememberRowMetadata(row, ROWS[0]);

            expect(formRowProblem(row)).toBeNull();
        });

        it('says the decree was loaded for another celebration when the row no longer names it', () => {
            const row = formRow({ eventKey: 'StWillibrord', action: 'makePatron', reason: 'Patron', decree: { authority: 'dicastery' } });
            rememberRowMetadata(row, ROWS[0]);
            row.querySelector('.litEventEventKey').value = 'StBoniface';

            expect(formRowProblem(row)).toEqual({ field: 'authority', message: 'Decree reference of another celebration' });
        });

        it('refuses a protocol that starts with "Prot"', () => {
            const row = formRow({ eventKey: 'StWillibrord', action: 'makePatron', reason: 'Patron', decree: { authority: 'dicastery', protocol: 'Prot. N. 291/15' } });

            expect(formRowProblem(row)).toEqual({ field: 'protocol', message: 'Decree protocol invalid' });
        });

        it('refuses a move with neither missal nor decree', () => {
            const row = formRow({ eventKey: 'StBenedict', action: 'moveEvent', reason: 'Moved', missal: '' });

            expect(formRowProblem(row)).toEqual({ field: 'missal', message: 'Move missal or decree required' });
        });

        it.each([['makePatron', undefined], ['setProperty', 'grade'], ['moveEvent', undefined]])('refuses a %s %s row without a reason', (action, property) => {
            const row = formRow({ eventKey: 'StBenedict', action, property, reason: ' ', missal: 'EDITIO_TYPICA_TERTIA_2002' });

            expect(formRowProblem(row)).toEqual({ field: 'reason', message: 'Reason required' });
        });

        it('asks no reason of a change of name', () => {
            expect(formRowProblem(formRow({ eventKey: 'StWillibrord', action: 'setProperty', property: 'name' }))).toBeNull();
        });
    });
});

/** A move names the key of the celebration it makes room for in `makes_room_for` (API #1312). */
describe('the celebration a national move makes room for', () => {
    const formRow = (eventKey, makesRoomFor) => {
        const row = document.createElement('div');
        row.innerHTML = `<input class="litEventEventKey" value="${eventKey}">`
            + (makesRoomFor === undefined ? '' : '<input class="litEventMakesRoomFor">');
        if (makesRoomFor !== undefined) {
            row.querySelector('.litEventMakesRoomFor').value = makesRoomFor;
        }
        return row;
    };
    const base = () => ({ action: 'moveEvent', since_year: 2004, missal: 'EDITIO_TYPICA_TERTIA_2002', reason: 'Moved' });

    it('keeps the key a row without its field was loaded with', () => {
        const row = formRow('StBoniface');
        rememberRowMetadata(row, ROWS[2]);

        const metadata = base();
        saveRowMetadata(row, metadata);

        expect(metadata.makes_room_for).toBe('StLidwina');
    });

    it('saves the key typed in its field', () => {
        const row = formRow('StBoniface', '  StWillibrord ');
        rememberRowMetadata(row, ROWS[2]);

        const metadata = base();
        saveRowMetadata(row, metadata);

        expect(metadata.makes_room_for).toBe('StWillibrord');
    });

    it('sends none when its field is cleared', () => {
        const row = formRow('StBoniface', '');
        rememberRowMetadata(row, ROWS[2]);

        const metadata = base();
        saveRowMetadata(row, metadata);

        expect(metadata).not.toHaveProperty('makes_room_for');
    });

    it('gives the key back only while the row names the same event', () => {
        const row = formRow('StBoniface');
        rememberRowMetadata(row, ROWS[2]);
        row.querySelector('.litEventEventKey').value = 'StBenedict';

        const metadata = base();
        saveRowMetadata(row, metadata);

        expect(metadata).not.toHaveProperty('makes_room_for');
    });
});
