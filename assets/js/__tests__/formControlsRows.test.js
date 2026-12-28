/**
 * Characterization tests for FormControls.CreateRegionalFormRow and
 * FormControls.CreateDoctorRow: they pin the exact markup each builds, for every
 * settings preset the extending page uses and for each shape of `element` they
 * accept, so that splitting the two methods into helpers cannot change a single
 * attribute, option or console message.
 */
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { FormControls, RowAction, setFormSettings, setFormSettingsForProperty } from '../FormControls.js';
import { LiturgicalEvent } from '../LiturgicalEvent.js';

const DEFAULT_SETTINGS = Object.freeze({ ...FormControls.settings });

const KNOWN_EVENT = Object.freeze({
    event_key: 'KnownSaint',
    name:      'Saint Known',
    day:       15,
    month:     2,
    grade:     4,
    color:     ['white', 'red']
});

beforeAll(() => {
    // The page gets this from common.js, which also wires jQuery handlers at load.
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
        EventKey:           'Event key',
        Reason:             'Reason',
        'Row reason':       'Why',
        'Row reason info':  'One English sentence on why the row exists.',
        'Move reason info': 'The celebration the move makes room for.',
        'Makes room for':   'Makes room for',
        'Makes room for info': 'The event key of the celebration the move makes room for.',
        Missal:             'Missal',
        'Decree URL':       'Decree URL',
        'Decree Langs':     'Decree Langs',
        white:              'white',
        red:                'red',
        'New liturgical event': 'New liturgical event',
        'Designate Doctor': 'Designate Doctor',
        PatronButton:       'Patron',
        gradeTemplate:      '<div class="form-group col-sm-{colWidth}"><select id="onTheFly{uniqid}Grade"></select></div>',
        commonsTemplate:    '<div class="form-group col-sm-{colWidth}"><select id="onTheFly{uniqid}Common"></select></div>'
    };
    globalThis.LiturgicalEventCollection = [KNOWN_EVENT];
    globalThis.LiturgicalEventCollectionKeys = [KNOWN_EVENT.event_key];
    FormControls.jsLocale = 'en';
    FormControls.weekdayFormatter = new Intl.DateTimeFormat('en', { weekday: 'long', timeZone: 'UTC' });
    FormControls.missals = [
        { missal_id: 'EDITIO_TYPICA_2002', name: 'Editio typica 2002' },
        { missal_id: 'US_2011', name: 'US 2011' }
    ];
});

let logs;
beforeEach(() => {
    logs = [];
    vi.spyOn(console, 'log').mockImplementation((...args) => logs.push(args.join(' ')));
});
afterEach(() => {
    vi.restoreAllMocks();
});

const allSettings = value => Object.fromEntries(Object.keys(DEFAULT_SETTINGS).map(key => [key, value]));

/** Each preset starts from the defaults, then applies its overrides. */
const PRESETS = {
    'defaults, no title':   { settings: {}, title: null, action: null },
    'all fields on':        { settings: allSettings(true), title: 'All on', action: RowAction.CreateNew },
    'all fields off':       { settings: allSettings(false), title: 'All off', action: RowAction.MakePatron },
    'decree fields on':     { settings: { decreeUrlFieldShow: true, decreeLangMapFieldShow: true }, title: null, action: null },
    makeDoctor:             { formAction: RowAction.MakeDoctor },
    makePatron:             { formAction: RowAction.MakePatron },
    setProperty:            { formAction: RowAction.SetProperty },
    moveEvent:              { formAction: RowAction.MoveEvent },
    createNewFromExisting:  { formAction: RowAction.CreateNewFromExisting },
    createNew:              { formAction: RowAction.CreateNew }
};

const applyPreset = ({ settings = {}, title = null, action = null, formAction = null }) => {
    Object.assign(FormControls.settings, DEFAULT_SETTINGS, settings);
    FormControls.title = title;
    FormControls.action = action;
    if (formAction !== null) {
        setFormSettings(formAction);
    }
    FormControls.uniqid = 7;
};

/** Element shapes, built fresh for every call since the methods may spread them. */
const ELEMENTS = {
    null:                () => null,
    'known key':         () => KNOWN_EVENT.event_key,
    'unknown key':       () => 'NoSuchEvent',
    'LiturgicalEvent':   () => new LiturgicalEvent({
        event_key: 'KnownSaint', name: 'Instance', color: ['red'], common: ['Proper'],
        readings: { first_reading: 'Gen 1:1', gospel: 'Jn 1:1' }
    }),
    'known, sparse':     () => ({ liturgical_event: { event_key: 'KnownSaint' }, metadata: { since_year: 1990 } }),
    'known, strtotime':  () => ({
        liturgical_event: { event_key: 'KnownSaint', strtotime: 'fourth thursday of november', name: 'Mobile' },
        metadata: {
            since_year: 2000, until_year: 2010, url: 'https://example.org/%s/decree', url_lang_map: { EN: 'en', DE: 'ge' },
            reason: 'moved', missal: 'US_2011'
        }
    }),
    'doctor strtotime':  () => ({
        liturgical_event: {
            event_key: 'NewDoctor', name: 'Doctor <b>', color: ['white'],
            strtotime: { day_of_the_week: 'Monday', relative_time: 'after', event_key: 'Easter' }
        },
        metadata: { since_year: 1999 }
    }),
    'unknown, full':     () => ({
        liturgical_event: {
            event_key: 'NewOne', name: 'New "one"', day: 30, month: 4, grade: 3, color: ['white'],
            common: ['Martyrs', 'Proper'], readings: { first_reading: 'Acts 7', responsorial_psalm: 'Ps 31' }
        },
        metadata: { since_year: 1970, url_lang_map: { IT: 'it' } }
    }),
    'object, no keys':   () => ({ foo: 'bar' })
};

/**
 * The live state of every control: `value`, `selected`, `checked` and
 * `disabled` set as properties do not all reflect to attributes, so the markup
 * alone would not show them. One JSON line per control keeps the snapshots short.
 * @param {ParentNode} root
 */
const controlState = root => Array.from(root.querySelectorAll('input, select')).map(el => JSON.stringify({
    id:       el.id,
    class:    el.className,
    value:    el.value,
    selected: el.tagName === 'SELECT' ? Array.from(el.selectedOptions).map(o => o.value) : undefined,
    checked:  el.type === 'radio' || el.type === 'checkbox' ? el.checked : undefined,
    disabled: el.disabled
}));

/**
 * Every fixed-date row lists the twelve months; folding them keeps the snapshots
 * readable. Which month is selected is still recorded, by controlState.
 * @param {string} html
 */
const foldMonths = html => html.replace(/(<option value="\d{1,2}"[^>]*>[^<]+<\/option>){12}/g, '<!-- 12 months -->');

/**
 * Every element shape for the presets that show all fields or none; for the
 * presets in between, which differ only in the fields they show, the fullest one.
 */
const elementsFor = presetName => presetName.startsWith('all fields')
    ? Object.entries(ELEMENTS)
    : Object.entries(ELEMENTS).filter(([name]) => name === 'unknown, full');

/** Run fn, returning its result or the error it threw, plus what it logged. */
const capture = fn => {
    try {
        return { result: fn(), logs };
    } catch (error) {
        return { error: `${error.name}: ${error.message}`, logs };
    }
};

describe('FormControls.CreateRegionalFormRow', () => {
    for (const [presetName, preset] of Object.entries(PRESETS)) {
        for (const [elementName, makeElement] of elementsFor(presetName)) {
            it(`${presetName} / ${elementName}`, () => {
                applyPreset(preset);
                const outcome = capture(() => FormControls.CreateRegionalFormRow(makeElement()));
                if (outcome.result) {
                    const { fragment, controlsRow } = outcome.result;
                    expect(controlsRow.parentNode).toBe(fragment);
                    const container = document.createElement('div');
                    container.appendChild(fragment);
                    outcome.state = controlState(container);
                    outcome.result = foldMonths(container.innerHTML);
                }
                outcome.uniqidAfter = FormControls.uniqid;
                expect(outcome).toMatchSnapshot();
            });
        }
    }

    it('removes the title row and its controls row when the close button is clicked', () => {
        applyPreset(PRESETS.createNew);
        const host = document.createElement('div');
        host.appendChild(document.createElement('span'));
        host.appendChild(FormControls.CreateRegionalFormRow(KNOWN_EVENT.event_key).fragment);
        host.appendChild(document.createElement('em'));
        expect(host.children.length).toBe(4);
        host.querySelector('button.btn-danger i').click();
        expect(Array.from(host.children).map(el => el.tagName)).toEqual(['SPAN', 'EM']);
    });
});

describe('FormControls.CreateDoctorRow', () => {
    for (const [presetName, preset] of Object.entries(PRESETS)) {
        for (const [elementName, makeElement] of elementsFor(presetName)) {
            it(`${presetName} / ${elementName}`, () => {
                applyPreset(preset);
                const outcome = capture(() => FormControls.CreateDoctorRow(makeElement()));
                if (typeof outcome.result === 'string') {
                    const template = document.createElement('template');
                    template.innerHTML = outcome.result;
                    outcome.state = controlState(template.content);
                    outcome.result = foldMonths(outcome.result);
                }
                outcome.uniqidAfter = FormControls.uniqid;
                expect(outcome).toMatchSnapshot();
            });
        }
    }
});

/** The reason and decree of a national or wider region row (API #1256). */
describe('the reason and decree controls of a regional row', () => {
    const DECREE = { authority: 'bishops_conference', protocol: '291/15', date: '2015-03', url: 'https://example.org/d' };

    const rowFor = (action, property = null, element = null) => {
        applyPreset({ formAction: action });
        if (property !== null) {
            setFormSettingsForProperty(property);
        }
        return FormControls.CreateRegionalFormRow(element).controlsRow;
    };

    it.each([
        [RowAction.MakePatron, null],
        [RowAction.SetProperty, 'grade'],
        [RowAction.MoveEvent, null]
    ])('%s %s asks for a reason', (action, property) => {
        const reason = rowFor(action, property).querySelector('.litEventReason');

        expect(reason).not.toBeNull();
        expect(reason.required).toBe(true);
        expect(reason.closest('.form-group').querySelector('label i.fa-info-circle')?.title).toBeTruthy();
    });

    it.each([
        [RowAction.SetProperty, 'name'],
        [RowAction.CreateNew, null],
        [RowAction.CreateNewFromExisting, null]
    ])('%s %s has no reason field', (action, property) => {
        expect(rowFor(action, property).querySelector('.litEventReason')).toBeNull();
    });

    it('asks a move for the key of the celebration it makes room for, from the list of events', () => {
        const element = {
            liturgical_event: { event_key: 'KnownSaint', day: 16, month: 2 },
            metadata: { action: 'moveEvent', since_year: 2016, missal: 'EDITIO_TYPICA_2002', reason: 'Saint Other', makes_room_for: 'OtherSaint' }
        };
        const input = rowFor(RowAction.MoveEvent, null, element).querySelector('.litEventMakesRoomFor');

        expect(input).not.toBeNull();
        expect(input.getAttribute('list')).toBe('existingLiturgicalEventsList');
        expect(input.required).toBe(false);
        expect(input.value).toBe('OtherSaint');
        expect(input.closest('.form-group').querySelector('label i.fa-info-circle')?.title).toBe(Messages['Makes room for info']);
    });

    it.each([
        [RowAction.MakePatron, null],
        [RowAction.SetProperty, 'grade'],
        [RowAction.CreateNew, null]
    ])('%s %s has no field for the celebration a move makes room for', (action, property) => {
        expect(rowFor(action, property).querySelector('.litEventMakesRoomFor')).toBeNull();
    });

    it('tells a patron reason from the celebration a move makes room for', () => {
        const patron = rowFor(RowAction.MakePatron).querySelector('.litEventReason').closest('.form-group');
        const move = rowFor(RowAction.MoveEvent).querySelector('.litEventReason').closest('.form-group');

        expect(patron.querySelector('i').title).toBe(Messages['Row reason info']);
        expect(move.querySelector('i').title).toBe(Messages['Move reason info']);
    });

    it.each([RowAction.MakePatron, RowAction.SetProperty, RowAction.MoveEvent, RowAction.CreateNew, RowAction.CreateNewFromExisting])('%s has the decree inputs', action => {
        const row = rowFor(action);
        const authority = row.querySelector('select.litEventDecreeAuthority');

        expect(Array.from(authority.options, ({ value }) => value)).toEqual(['', 'dicastery', 'bishops_conference', 'local_ordinary']);
        expect(authority.value).toBe('');
        expect(row.querySelector('input.litEventDecreeProtocol').pattern).toBeTruthy();
        expect(row.querySelector('input.litEventDecreeDate').pattern).toBeTruthy();
    });

    it('fills the reason and decree a row was loaded with', () => {
        const row = rowFor(RowAction.MakePatron, null, {
            liturgical_event: { event_key: 'KnownSaint', grade: 4 },
            metadata: { action: 'makePatron', since_year: 1970, reason: 'Patron of the nation', decree: DECREE }
        });

        expect(row.querySelector('.litEventReason').value).toBe('Patron of the nation');
        expect(row.querySelector('.litEventDecreeAuthority').value).toBe('bishops_conference');
        expect(row.querySelector('.litEventDecreeProtocol').value).toBe('291/15');
        expect(row.querySelector('.litEventDecreeDate').value).toBe('2015-03');
    });

    it('offers a move no missal, for one that rests on a decree', () => {
        const missal = rowFor(RowAction.MoveEvent).querySelector('.litEventMissal');

        expect(missal.options[0].value).toBe('');
        expect(Array.from(missal.options).slice(1).map(({ value }) => value)).toEqual(['EDITIO_TYPICA_2002', 'US_2011']);
    });
});
