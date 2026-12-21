/**
 * The colour palette FormControls offers is the rite's: the Roman one by default, the Ambrosian
 * one once `FormControls.setRite('ambrosian')` is called. Both builders of colour options, the
 * diocesan row's HTML and the regional row's colour group, follow it; an unknown rite is ignored.
 */
import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import { FormControls } from '../FormControls.js';

const ROMAN = ['white', 'red', 'purple', 'green', 'rose'];
const AMBROSIAN = ['white', 'red', 'green', 'morello', 'black'];

beforeAll(() => {
    String.prototype.formatUnicorn ??= function (args) {
        let str = this.toString();
        for (const key in args) {
            str = str.replace(new RegExp('\\{' + key + '\\}', 'gi'), args[key]);
        }
        return str;
    };
    globalThis.Messages = {
        Name:               'Name',
        Since:              'Since',
        Until:              'Until',
        Day:                'Day',
        Month:              'Month',
        'Liturgical color': 'Liturgical color',
        'New liturgical event': 'New liturgical event',
        morello:            'morello',
        black:              'black',
        gradeTemplate:      '<div class="form-group col-sm-{colWidth}"><select id="onTheFly{uniqid}Grade"></select></div>',
        commonsTemplate:    '<div class="form-group col-sm-{colWidth}"><select id="onTheFly{uniqid}Common"></select></div>'
    };
    globalThis.LiturgicalEventCollection = [];
    globalThis.LiturgicalEventCollectionKeys = [];
    FormControls.jsLocale = 'en';
    FormControls.weekdayFormatter = new Intl.DateTimeFormat('en', { weekday: 'long', timeZone: 'UTC' });
});

afterEach(() => {
    FormControls.setRite('roman');
});

/** The option values of the colour options HTML. */
const htmlValues = html => {
    const select = document.createElement('select');
    select.innerHTML = html;
    return Array.from(select.options, ({ value }) => value);
};

/** The option values of the colour select of a regional row. */
const regionalValues = () => {
    const { controlsRow } = FormControls.CreateRegionalFormRow();
    return Array.from(controlsRow.querySelector('.litEventColor').options, ({ value }) => value);
};

describe('FormControls colour palette', () => {
    it('offers the Roman palette by default', () => {
        expect(htmlValues(FormControls.generateColorOptionsHtml())).toEqual(ROMAN);
        expect(regionalValues()).toEqual(ROMAN);
    });

    it('offers the Ambrosian palette once the rite is Ambrosian', () => {
        FormControls.setRite('ambrosian');

        expect(htmlValues(FormControls.generateColorOptionsHtml(['morello']))).toEqual(AMBROSIAN);
        expect(FormControls.generateColorOptionsHtml(['morello'])).toContain('<option value="morello" selected>MORELLO</option>');
        expect(regionalValues()).toEqual(AMBROSIAN);
    });

    it('goes back to the Roman palette for the Roman rite', () => {
        FormControls.setRite('ambrosian');
        FormControls.setRite('roman');

        expect(htmlValues(FormControls.generateColorOptionsHtml())).toEqual(ROMAN);
        expect(regionalValues()).toEqual(ROMAN);
    });

    it('ignores a rite it does not know', () => {
        FormControls.setRite('ambrosian');
        FormControls.setRite('byzantine');

        expect(htmlValues(FormControls.generateColorOptionsHtml())).toEqual(AMBROSIAN);
        expect(FormControls.palette).toEqual(AMBROSIAN);
    });
});
