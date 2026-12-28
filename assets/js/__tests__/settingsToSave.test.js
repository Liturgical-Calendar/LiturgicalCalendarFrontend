/**
 * The settings a national or diocesan save sends. The API writes the `settings` it is
 * given as they are, so a stored setting the form has no field for must still be sent,
 * or the save deletes it (South Africa's `assumption` and `all_saints`).
 */
import { describe, it, expect } from 'vitest';
import { CalendarSettings, settingsToSave } from '../Settings.js';

const BASE = { epiphany: 'JAN6', ascension: 'SUNDAY', corpus_christi: 'SUNDAY', eternal_high_priest: false };
const OPTIONAL = {
    assumption: 'SUNDAY_AFTER',
    all_saints: 'SUNDAY_AFTER',
    impeded_solemnity_transfer: 'SATURDAY_BEFORE',
    chrism_mass: 'HOLY_TUESDAY'
};

describe('CalendarSettings', () => {
    it('carries assumption, all_saints, impeded_solemnity_transfer and chrism_mass through', () => {
        const json = JSON.parse(JSON.stringify(new CalendarSettings({ ...BASE, ...OPTIONAL })));
        expect(json).toEqual({ ...BASE, ...OPTIONAL });
    });

    it('keeps them optional', () => {
        expect(JSON.parse(JSON.stringify(new CalendarSettings(BASE)))).toEqual(BASE);
    });

    it.each([
        ['assumption', 'MONDAY_AFTER'],
        ['all_saints', 'sunday_after'],
        ['impeded_solemnity_transfer', 'SUNDAY_AFTER'],
        ['chrism_mass', 'GOOD_FRIDAY'],
        ['chrism_mass', 3]
    ])('rejects %s = %j', (setting, value) => {
        expect(() => new CalendarSettings({ ...BASE, [setting]: value })).toThrow();
    });
});

describe('settingsToSave', () => {
    it('keeps a stored setting the form has no field for', () => {
        const stored = { ...BASE, assumption: 'SUNDAY_AFTER', all_saints: 'SUNDAY_AFTER' };
        expect(settingsToSave(stored, { ...BASE, ascension: 'THURSDAY' })).toEqual({
            ...BASE,
            ascension: 'THURSDAY',
            assumption: 'SUNDAY_AFTER',
            all_saints: 'SUNDAY_AFTER'
        });
    });

    it("lets the form's value replace the stored one", () => {
        expect(settingsToSave({ chrism_mass: 'HOLY_MONDAY' }, { chrism_mass: 'HOLY_WEDNESDAY' }))
            .toEqual({ chrism_mass: 'HOLY_WEDNESDAY' });
    });

    it('drops a setting whose field is left empty, so it can be cleared', () => {
        expect(settingsToSave({ epiphany: 'JAN6', chrism_mass: 'HOLY_MONDAY' }, { chrism_mass: '' }))
            .toEqual({ epiphany: 'JAN6' });
    });

    it('drops a setting the form gives as undefined', () => {
        expect(settingsToSave({ holydays_of_obligation: { Christmas: true } }, { holydays_of_obligation: undefined }))
            .toEqual({});
    });

    it('starts from nothing when no calendar was loaded', () => {
        expect(settingsToSave(null, { epiphany: 'JAN6', chrism_mass: '' })).toEqual({ epiphany: 'JAN6' });
    });

    it('does not change the stored object', () => {
        const stored = Object.freeze({ chrism_mass: 'HOLY_MONDAY' });
        settingsToSave(stored, { chrism_mass: '' });
        expect(stored).toEqual({ chrism_mass: 'HOLY_MONDAY' });
    });
});
