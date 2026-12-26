/**
 * The decree a calendar row rests on (`metadata.decree`, schema `RowDecree`), as the editors build it from their
 * inputs, and the rows that must give a `reason` (API #1256).
 */
import { describe, it, expect } from 'vitest';

import {
    DECREE_AUTHORITIES, DECREE_DATE_PATTERN, DECREE_PROTOCOL_PATTERN,
    savedDecree, decreeErrors, withDecreeField, reasonRequired
} from '../rowDecree.js';

describe('savedDecree', () => {
    it('is no decree while no authority is chosen', () => {
        expect(savedDecree(undefined)).toBeUndefined();
        expect(savedDecree({ authority: '', protocol: '291/15' })).toBeUndefined();
    });

    it('leaves out the empty fields and trims the others', () => {
        expect(savedDecree({ authority: 'dicastery', protocol: ' 291/15 ', date: '' }))
            .toEqual({ authority: 'dicastery', protocol: '291/15' });
    });

    it('keeps the fields that have no input', () => {
        const draft = { authority: 'bishops_conference', date: '2015-03', url: 'https://example.org/d', register_id: 'N2015-1', decree_id: 'd-1' };

        expect(savedDecree(draft)).toEqual(draft);
    });
});

describe('decreeErrors', () => {
    it('finds nothing in no decree', () => {
        expect(decreeErrors(undefined)).toEqual({});
        expect(decreeErrors({ authority: '', protocol: '', date: '' })).toEqual({});
    });

    it('refuses an authority alone', () => {
        expect(decreeErrors({ authority: 'dicastery', protocol: '', date: '' })).toEqual({ authority: 'Decree reference required' });
    });

    it('takes a kept url, register or decree id as the reference', () => {
        expect(decreeErrors({ authority: 'dicastery', url: 'https://example.org/d' })).toEqual({});
        expect(decreeErrors({ authority: 'dicastery', register_id: 'N2015-1' })).toEqual({});
    });

    it('refuses a protocol or date typed without an authority', () => {
        expect(decreeErrors({ authority: '', protocol: '291/15' })).toEqual({ authority: 'Decree authority required' });
    });

    it.each(['Prot. N. 291/15', 'prot 291/15', 'PROT.291/15', ' Prot 291/15'])('refuses the protocol %j', protocol => {
        expect(decreeErrors({ authority: 'dicastery', protocol })).toEqual({ protocol: 'Decree protocol invalid' });
    });

    it.each(['291/15', 'CD 199/81', 'Protocollo 5'])('takes the protocol %j', protocol => {
        expect(decreeErrors({ authority: 'dicastery', protocol })).toEqual({});
    });

    it.each(['15-03', '2015-13', '2015-3', '2015-03-32', '2015/03'])('refuses the date %j', date => {
        expect(decreeErrors({ authority: 'dicastery', date })).toEqual({ date: 'Decree date invalid' });
    });

    it.each(['2015-02-30', '2015-04-31', '2015-02-29'])('refuses the day that is not in its month, %j', date => {
        expect(decreeErrors({ authority: 'dicastery', date })).toEqual({ date: 'Decree date invalid' });
    });

    it('takes 29 February in a leap year', () => {
        expect(decreeErrors({ authority: 'dicastery', date: '2016-02-29' })).toEqual({});
    });

    it.each(['2015', '2015-03', '2015-03-31'])('takes the date %j', date => {
        expect(decreeErrors({ authority: 'dicastery', date })).toEqual({});
    });
});

describe('the HTML patterns', () => {
    // A browser anchors a pattern attribute at both ends, and compiles it with the v flag.
    const matches = (pattern, value) => new RegExp(`^(?:${pattern})$`, 'v').test(value);

    it('match the dates the schema takes', () => {
        expect(['2015', '2015-03', '2015-03-31'].every(date => matches(DECREE_DATE_PATTERN, date))).toBe(true);
        expect(['2015-13', '15', '2015-03-32'].some(date => matches(DECREE_DATE_PATTERN, date))).toBe(false);
    });

    it('match the protocols the schema takes', () => {
        expect(matches(DECREE_PROTOCOL_PATTERN, 'CD 199/81')).toBe(true);
        expect(matches(DECREE_PROTOCOL_PATTERN, 'Prot. 199/81')).toBe(false);
    });

    it('accepts the spaces around a value, which the save trims, as the check before it does', () => {
        expect(matches(DECREE_DATE_PATTERN, ' 2015-03 ')).toBe(true);
        expect(matches(DECREE_PROTOCOL_PATTERN, ' 291/15 ')).toBe(true);
        expect(matches(DECREE_PROTOCOL_PATTERN, ' Prot. 199/81')).toBe(false);
        expect(decreeErrors({ authority: 'dicastery', protocol: ' 291/15 ', date: ' 2015-03 ' })).toEqual({});
    });

    it('accept a field of spaces only, which the save leaves out, and still refuse what is not a value', () => {
        expect(matches(DECREE_PROTOCOL_PATTERN, '   ')).toBe(true);
        expect(matches(DECREE_DATE_PATTERN, '   ')).toBe(true);
        expect(decreeErrors({ authority: 'dicastery', date: '2015', protocol: ' ' })).toEqual({});
        expect(matches(DECREE_DATE_PATTERN, ' 2015-3 ')).toBe(false);
        expect(matches(DECREE_PROTOCOL_PATTERN, '  prot 1/15')).toBe(false);
    });
});

describe('withDecreeField', () => {
    it('changes one input of the draft and keeps the rest', () => {
        const loaded = { authority: 'dicastery', protocol: '291/15', url: 'https://example.org/d' };

        expect(withDecreeField(loaded, 'decree_date', '2015')).toEqual({ ...loaded, date: '2015' });
        expect(loaded).not.toHaveProperty('date');
    });

    it('starts a draft for a row without a decree', () => {
        expect(withDecreeField(undefined, 'decree_authority', 'local_ordinary')).toEqual({ authority: 'local_ordinary' });
    });
});

describe('reasonRequired', () => {
    it.each([
        ['makePatron', undefined, true],
        ['setProperty', 'grade', true],
        ['setProperty', 'name', false],
        ['moveEvent', undefined, true],
        ['createNew', undefined, false]
    ])('%s %s: %s', (action, property, required) => {
        expect(reasonRequired(action, property)).toBe(required);
    });
});

it('offers the three authorities of the schema', () => {
    expect(DECREE_AUTHORITIES).toEqual(['dicastery', 'bishops_conference', 'local_ordinary']);
});
