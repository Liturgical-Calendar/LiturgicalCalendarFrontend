import {
    LiturgicalEvent
} from './LiturgicalEvent.js';

import {
    escapeHtml
} from './templates.js';

import {
    DECREE_AUTHORITIES,
    DECREE_AUTHORITY_LABELS,
    DECREE_DATE_PATTERN,
    DECREE_PROTOCOL_PATTERN
} from './rowDecree.js';


/**
 * An enumeration of the months of the year.
 * @readonly
 * @enum {(1|2|3|4|5|6|7|8|9|10|11|12)}
 */
const Month = Object.freeze({
    JANUARY:    1,
    FEBRUARY:   2,
    MARCH:      3,
    APRIL:      4,
    MAY:        5,
    JUNE:       6,
    JULY:       7,
    AUGUST:     8,
    SEPTEMBER:  9,
    OCTOBER:    10,
    NOVEMBER:   11,
    DECEMBER:   12
});

/**
 * Thirty days hath September = 9, April = 4, June = 6, and November = 11. Useful for setting the limit on the day input.
 * @readonly
 * @type {[Month.SEPTEMBER, Month.APRIL, Month.JUNE, Month.NOVEMBER]}
 */
const MonthsOfThirty = Object.freeze([Month.SEPTEMBER, Month.APRIL, Month.JUNE, Month.NOVEMBER]);

/**
 * Gets the maximum number of days in a given month.
 * @param {Month} month
 * @returns {28|30|31} The maximum number of days in the given month.
 */
const getMonthMaxDay = (month) => month === Month.FEBRUARY ? 28 : (MonthsOfThirty.includes(month) ? 30 : 31);


/**
 * English names of the seven days of the week indexed from 0 to 7, used to check or set the value of the strtotime property in liturgical events.
 * @readonly
 * @type {['Sunday'|'Monday'|'Tuesday'|'Wednesday'|'Thursday'|'Friday'|'Saturday']}
 */
const DaysOfTheWeek = Object.freeze(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);

/**
 * The liturgical colors licit in the Roman Rite, in display order.
 *
 * Must hold every value of `RomanLitColor` in the API's CommonDef.json. This is
 * the only source of `<option>` values for every color multi-select this module
 * builds, and a browser submits only options the control actually has — so a
 * color missing from here is silently dropped from any event that already
 * carried it, the next time anyone saves that event (the issue #526 failure
 * mode; `rose` used to be missing).
 *
 * The Ambrosian colors (`morello`, `black`) are deliberately NOT here: those are
 * illicit in the Roman rite. They are in AMBROSIAN_LITURGICAL_COLORS, which
 * `FormControls.setRite('ambrosian')` makes the palette the builders offer.
 * @readonly
 * @type {readonly ['white', 'red', 'purple', 'green', 'rose']}
 */
const LITURGICAL_COLORS = Object.freeze(['white', 'red', 'purple', 'green', 'rose']);

/**
 * The liturgical colors licit in the Ambrosian Rite, in display order (as the PHP
 * `FormControls::AMBROSIAN_COLOR_ORDER`).
 *
 * Must hold every value of `AmbrosianLitColor` in the API's CommonDef.json, for the
 * same reason LITURGICAL_COLORS must hold every Roman one: a color missing from the
 * palette is dropped from an event that carried it the next time it is saved.
 * @readonly
 * @type {readonly ['white', 'red', 'green', 'morello', 'black']}
 */
const AMBROSIAN_LITURGICAL_COLORS = Object.freeze(['white', 'red', 'green', 'morello', 'black']);

/**
 * The palette of each rite FormControls knows, by the rite's path segment.
 * @readonly
 * @type {Readonly<Record<string, readonly string[]>>}
 */
const RITE_PALETTES = Object.freeze({ roman: LITURGICAL_COLORS, ambrosian: AMBROSIAN_LITURGICAL_COLORS });

/**
 * A mapping of liturgical event ranks to numerical values for sorting purposes.
 * @readonly
 * @enum {(0|1|2|3|4|5|6|7)}
 * @property {Number} WEEKDAY - Weekday (0)
 * @property {Number} COMMEMORATION - Commemoration (1)
 * @property {Number} OPTIONALMEMORIAL - Optional memorial (2)
 * @property {Number} MEMORIAL - Memorial (3)
 * @property {Number} FEAST - Feast (4)
 * @property {Number} FEASTLORD - Feast of the Lord (5)
 * @property {Number} SOLEMNITY - Solemnity (6)
 * @property {Number} HIGHERSOLEMNITY - Higher solemnity (7)
 */
const Rank = Object.freeze({
    WEEKDAY:          0,
    COMMEMORATION:    1,
    OPTIONALMEMORIAL: 2,
    MEMORIAL:         3,
    FEAST:            4,
    FEASTLORD:        5,
    SOLEMNITY:        6,
    HIGHERSOLEMNITY:  7
});


/**
 * An enumeration of possible actions that can be used to create a form row.
 * @readonly
 * @enum {('makePatron'|'makeDoctor'|'setProperty'|'moveEvent'|'createNew'|'createNewFromExisting')} RowAction
 * @property {String} MakePatron - Designate a liturgical event as a patron saint (makePatron)
 * @property {String} MakeDoctor - Designate a liturgical event as a doctor of the Church (makeDoctor)
 * @property {String} SetProperty - Set the name, grade, color, or readings of a liturgical event (setProperty)
 * @property {String} SetNameProperty - Set the name of a liturgical event (setNameProperty)
 * @property {String} SetGradeProperty - Set the grade of a liturgical event (setGradeProperty)
 * @property {String} MoveEvent - Move a liturgical event to a different date (moveEvent)
 * @property {String} CreateNew - Create a new liturgical event (createNew)
 * @property {String} CreateNewFromExisting - Create a new liturgical event using an existing one as a template (createNewFromExisting), only for diocesan calendars
 */
const RowAction = Object.freeze({
    MakePatron:            'makePatron',
    MakeDoctor:            'makeDoctor',
    SetProperty:           'setProperty',
    SetNameProperty:       'setNameProperty',
    SetGradeProperty:      'setGradeProperty',
    MoveEvent:             'moveEvent',
    CreateNew:             'createNew',
    CreateNewFromExisting: 'createNewFromExisting'
});

/**
 * An enumeration of possible form row titles based on the RowAction. Produces the string key for localization purposes.
 * @readonly
 * @enum {('PatronButton'|'Designate Doctor'|'Change name or grade'|'Move event'|'New event'|'New event')} RowActionTitle
 * @property {String} RowAction.MakePatron - Designate a liturgical event as a patron saint ('PatronButton')
 * @property {String} RowAction.MakeDoctor - Designate a liturgical event as a doctor of the Church ('Designate Doctor')
 * @property {String} RowAction.SetProperty - Set the name, grade, color, or readings of a liturgical event ('Change name or grade')
 * @property {String} RowAction.SetNameProperty - Set the name of a liturgical event ('Change name')
 * @property {String} RowAction.SetGradeProperty - Set the grade of a liturgical event ('Change grade')
 * @property {String} RowAction.MoveEvent - Move a liturgical event to a different date ('Move event')
 * @property {String} RowAction.CreateNew - Create a new liturgical event ('New event')
 * @property {String} RowAction.CreateNewFromExisting - Create a new liturgical event using an existing one as a template ('New event')
 */
const RowActionTitle = Object.freeze({
    [RowAction.MakePatron]:            'PatronButton',
    [RowAction.MakeDoctor]:            'Designate Doctor',
    [RowAction.SetProperty]:           'Change name or grade',
    [RowAction.SetNameProperty]:       'Change name',
    [RowAction.SetGradeProperty]:      'Change grade',
    [RowAction.MoveEvent]:             'Move liturgical event',
    [RowAction.CreateNew]:             'New liturgical event',
    [RowAction.CreateNewFromExisting]: 'New liturgical event',
});

/**
 * Properties that are relevant for Mass readings.
 * @readonly
 * @type {['first_reading', 'responsorial_psalm', 'second_reading', 'gospel_acclamation', 'gospel']}
 */
const readingsProperties = Object.freeze([
    "first_reading",
    "responsorial_psalm",
    "second_reading",
    "gospel_acclamation",
    "gospel"
]);

/**
 * The properties of the `LitCal` object that should be treated as integers.
 * @readonly
 * @type {['day', 'month', 'grade', 'since_year', 'until_year']}
 */
const integerProperties = Object.freeze([ 'day', 'month', 'grade', 'since_year', 'until_year' ]);

/**
 * The properties of the `LitCal` object that are expected to be present in the JSON payload of each action.
 * @readonly
 * @type {Object<RowAction, string[]>}
 * @property {[ 'event_key', 'name', 'grade', 'reason' ]} [RowAction.MakePatron] - The properties to expect in the JSON payload for the "makePatron" action.
 * @property {[ 'event_key', 'name', 'grade', 'reason' ]} [RowAction.SetProperty] - The properties to expect in the JSON payload for the "setProperty" action; `reason` only for a change of grade, which has the field.
 * @property {[ 'event_key', 'name', 'day', 'month', 'missal', 'reason' ]} [RowAction.MoveEvent] - The properties to expect in the JSON payload for the "moveEvent" action.
 * @property {[ 'event_key', 'name', 'color', 'grade', 'day', 'month', 'strtotime', 'common' ]} [RowAction.CreateNew] - The properties to expect in the JSON payload for the "createNew" action.
 */
const payloadProperties = Object.freeze({
    [RowAction.MakePatron]:  Object.freeze([ 'event_key', 'name', 'grade', 'reason' ]),
    [RowAction.SetProperty]: Object.freeze([ 'event_key', 'name', 'grade', 'reason' ]),
    [RowAction.MoveEvent]:   Object.freeze([ 'event_key', 'day', 'month', 'missal', 'reason' ]),
    [RowAction.CreateNew]:   Object.freeze([ 'event_key', 'name', 'color', 'grade', 'day', 'month', 'strtotime', 'common' ]) //'readings' is only expected for createNew when common includes 'Proper'
});

/**
 * The properties of the `LitCal` object that are related to the metadata of a liturgical event.
 * @readonly
 * @type {['missal', 'reason']}
 */
const metadataProperties = Object.freeze([ 'missal', 'reason' ]);



/**
 * A class containing static methods and properties used to create form controls.
 * @class
 * @property {Number} uniqid - a unique id for the form elements
 * @property {Object} settings - an object containing settings for the form controls
 * @property {RowAction?} action - sets the fields of the form row according to the action that the form row intends to take
 * @property {RowActionTitle?} title - the localizable title of the form row based on the action being taken
 * @property {String?} jsLocale - the current locale used for localizing form elements
 * @property {Intl.DateTimeFormat?} weekdayFormatter - the formatter for the weekday
 * @property {Number?} index - the index of the form row, which is stored in the submitted form data in order to be able to recreate the exact order for form rows
 * @property {Function} CreateDiocesanFormRow - a function that creates a new form row for a liturgical event
 * @property {Function} CreateRegionalFormRow - a function that creates a new form row for a patron saint
 * @property {Function} CreateDoctorRow - a function that creates a new form row for a doctor of the church
 */
class FormControls {
    /**
     * A unique id for the form elements. This is used to create distinct form field names, which is important when creating multiple form rows dynamically.
     * @type {Number}
     * @static
     */
    static uniqid = 0;

    /**
     * An object containing settings for the form controls. The properties of this object determine whether a given form field is shown or not, or in some cases whether it is enabled.
     * @type {Object}
     * @property {Boolean} nameField - whether the form field for the name of the liturgical event is editable (true) or readonly (false)
     * @property {Boolean} dayField - whether the form field for the day of the liturgical event is editable (true) or readonly (false)
     * @property {Boolean} monthField - whether the form field for the month of the liturgical event is editable (true) or readonly (false)
     * @property {Boolean} colorField - whether the form field for the color of the liturgical event is editable (true) or readonly (false)
     * @property {Boolean} gradeField - whether the form field for the grade of the liturgical event is editable (true) or readonly (false)
     * @property {Boolean} commonField - whether the form field for the common of the liturgical event is editable (true) or readonly (false)
     * @property {Boolean} gradeFieldShow - whether the grade field is shown at all
     * @property {Boolean} commonFieldShow - whether the common field is shown at all
     * @property {Boolean} fromYearField - whether the form field for the year that the liturgical event starts is editable (true) or readonly (false)
     * @property {Boolean} untilYearField - whether the form field for the year that the liturgical event ends is editable (true) or readonly (false)
     * @property {Boolean} eventKeyField - whether the form field for the event_key of the liturgical event is shown and editable or hidden (seems to make more sense to hide than set readonly)
     * @property {Boolean} decreeUrlFieldShow - whether the form field for the url of the decree on which the liturgical event is based is shown
     * @property {Boolean} decreeLangMapFieldShow - whether the form field for the language map of the decree on which the liturgical event is based is shown
     * @property {Boolean} reasonFieldShow - whether the form field for the row's reason is shown: why a patronage or a change of grade exists, or the celebration a move makes room for
     * @property {Boolean} readingsFieldShow - whether the form field for the readings of the liturgical event is shown
     * @property {Boolean} missalFieldShow - whether the form field for the missal on which the liturgical event is based is shown
     * @property {Boolean} strtotimeFieldShow - whether the form field for the relative date of the liturgical event (in PHP strtotime format) is shown
     * @static
     */
    static settings = {
        nameField: true,
        dayField: true,
        monthField: true,
        colorField: true,
        gradeField: false,
        commonField: true,
        gradeFieldShow: false,
        commonFieldShow: false,
        fromYearField: true,
        untilYearField: true, //defaults to false in admin.js
        eventKeyField: false,
        decreeUrlFieldShow: false,
        decreeLangMapFieldShow: false,
        reasonFieldShow: false,
        readingsFieldShow: false,
        missalFieldShow: false,
        strtotimeFieldShow: false
    }

    /**
     * The action that the form will perform, e.g. RowAction.MakePatron, RowAction.MakeDoctor, RowAction.SetProperty, RowAction.MoveEvent, RowAction.CreateNew, or RowAction.CreateNewFromExisting.
     * @type {RowAction?}
     * @static
     */
    static action = null;

    /**
     * The localized title of the action being performed, e.g. RowActionTitle[RowAction.MakePatron], RowActionTitle[RowAction.MakeDoctor], RowActionTitle[RowAction.SetProperty], RowActionTitle[RowAction.MoveEvent], RowActionTitle[RowAction.CreateNew], or RowActionTitle[RowAction.CreateNewFromExisting].
     * @type {RowActionTitle?}
     * @static
     */
    static title = null;

    /**
     * The current locale used for localizing form elements.
     * @type {String?}
     * @static
     * @example "en" for English, "es" for Spanish, "de" for German, etc.
     */
    static jsLocale = null;

    /**
     * An object used to format the weekday in the date picker.
     * It must be an instance of the Intl.DateTimeFormat class.
     * @type {Intl.DateTimeFormat?}
     * @static
     * @example new Intl.DateTimeFormat('en', { weekday: 'long' }) for English.
     */
    static weekdayFormatter = null;

    /**
     * The index of the form row, which is stored in the submitted form data in order to be able to recreate the exact order for form rows.
     * @type {Number?}
     * @static
     */
    static index = null;

    /**
     * The liturgical colors the color selects offer, in display order: the palette of the rite
     * set by `setRite()`, the Roman one until then.
     * @type {readonly string[]}
     * @static
     */
    static palette = LITURGICAL_COLORS;

    /**
     * Makes the color selects built from now on offer the palette of `rite`. A rite with no
     * known palette is ignored, and the palette stays as it was.
     * @param {string} rite - the rite's path segment, `roman` or `ambrosian`
     * @static
     */
    static setRite(rite) {
        if (Object.hasOwn(RITE_PALETTES, rite)) {
            FormControls.palette = RITE_PALETTES[rite];
        }
    }

    /**
     * Appends a color option to the given select element.
     * @param {HTMLSelectElement} selectElement - The select element to append the option to.
     * @param {string} colorValue - The color value (e.g., 'white', 'red', 'purple', 'green').
     * @param {string[]} selectedColors - Array of currently selected color values.
     * @static
     */
    static appendColorOption(selectElement, colorValue, selectedColors) {
        const option = document.createElement('option');
        option.value = colorValue;
        option.innerText = (Messages[colorValue] ?? colorValue).toUpperCase();
        option.selected = selectedColors.includes(colorValue);
        selectElement.appendChild(option);
    }

    /**
     * Populates a month select element with localized month options.
     * @param {HTMLSelectElement} selectElement - The select element to populate.
     * @param {number|null} selectedMonth - The month number (1-12) to select, or null for no selection.
     * @static
     */
    static populateMonthOptions(selectElement, selectedMonth = null) {
        const locale = FormControls.jsLocale || navigator.language || 'en';
        const formatter = new Intl.DateTimeFormat(locale, { month: 'long' });
        for (let i = 0; i < 12; i++) {
            const monthDate = new Date(Date.UTC(0, i, 2, 0, 0, 0));
            const option = document.createElement('option');
            option.value = i + 1;
            option.selected = selectedMonth === i + 1;
            option.innerText = formatter.format(monthDate);
            selectElement.appendChild(option);
        }
    }

    /**
     * Generates HTML string for color options.
     * @param {string[]} selectedColors - Array of currently selected color values.
     * @returns {string} HTML string containing option elements.
     * @static
     */
    static generateColorOptionsHtml(selectedColors = []) {
        return FormControls.palette.map(color =>
            `<option value="${color}"${selectedColors.includes(color) ? ' selected' : ''}>${(Messages[color] ?? color).toUpperCase()}</option>`
        ).join('');
    }

    /**
     * Generates HTML string for month options.
     * @param {number|null} selectedMonth - The month number (1-12) to select, or null for no selection.
     * @returns {string} HTML string containing option elements.
     * @static
     */
    static generateMonthOptionsHtml(selectedMonth = null) {
        const locale = FormControls.jsLocale || navigator.language || 'en';
        const formatter = new Intl.DateTimeFormat(locale, { month: 'long' });
        let html = '';
        for (let i = 0; i < 12; i++) {
            const monthDate = new Date(Date.UTC(0, i, 2, 0, 0, 0));
            html += `<option value="${i + 1}"${selectedMonth === i + 1 ? ' selected' : ''}>${formatter.format(monthDate)}</option>`;
        }
        return html;
    }

    /**
     * Creates a form row for a new liturgical event on a diocesan calendar form.
     * It contains fields for name, day, month, common, color, since_year and until_year.
     * The fields shown depend on the settings in FormControls.settings.
     * Used in diocesan calendar forms.
     *
     * @returns {string} The HTML for the form row.
     * @static
     */
    static CreateDiocesanFormRow() {
        let formRow = '';

        if (FormControls.title !== null) {
            formRow += `<div class="mt-4 d-flex justify-content-left data-group-title"><h4 class="data-group-title">${FormControls.title}</h4></div>`;
        }

        formRow += `<div class="row gx-2 align-items-baseline">`;

        if (FormControls.settings.nameField) {
            formRow += `<div class="form-group col-sm-3">
            <label for="onTheFly${FormControls.uniqid}Name">${Messages[ "Name" ]}</label><input type="text" class="form-control litEvent litEventName" id="onTheFly${FormControls.uniqid}Name" data-valuewas="" />
            <div class="invalid-feedback">This same celebration was already defined elsewhere. Please remove it first where it is defined, then you can define it here.</div>
            </div>`;
        }

        if (FormControls.settings.dayField) {
            formRow += `<div class="form-group col-sm-1">
            <label for="onTheFly${FormControls.uniqid}Day">${Messages[ "Day" ]}</label><input type="number" min="1" max="31" value="1" class="form-control litEvent litEventDay" id="onTheFly${FormControls.uniqid}Day" />
            </div>`;
        }

        if (FormControls.settings.monthField) {
            formRow += `<div class="form-group col-sm-2">
            <label for="onTheFly${FormControls.uniqid}Month" class="d-flex justify-content-between align-items-end"><span class="month-label">${Messages[ "Month" ]}</span><div class="form-check form-check-inline form-switch me-0 ps-5 pe-2 border border-2 border-secondary rounded bg-light" title="switch on for mobile celebration as opposed to fixed date">
                <label class="form-check-label" for="onTheFly${FormControls.uniqid}StrtotimeSwitch">Mobile</label>
                <input class="form-check-input litEvent litEventStrtotimeSwitch" type="checkbox" data-bs-toggle="toggle" data-bs-size="xs" data-bs-onstyle="info" data-bs-offstyle="dark" role="switch" id="onTheFly${FormControls.uniqid}StrtotimeSwitch">
            </div></label>
            <select class="form-select litEvent litEventMonth" id="onTheFly${FormControls.uniqid}Month">${FormControls.generateMonthOptionsHtml()}</select>
            </div>`;
        }

        if(FormControls.settings.strtotimeFieldShow) {
            formRow += `<div class="form-group col-sm-3">
            <label for="onTheFly${FormControls.uniqid}Strtotime" class="d-flex justify-content-between align-items-end"><span class="month-label">Relative date</span><div class="form-check form-check-inline form-switch me-0 ps-5 pe-2 border border-2 border-secondary rounded bg-light" title="switch on for mobile celebration as opposed to fixed date">
                <label class="form-check-label" for="onTheFly${FormControls.uniqid}StrtotimeSwitch">Mobile</label>
                <input class="form-check-input litEvent litEventStrtotimeSwitch" type="checkbox" data-bs-toggle="toggle" data-bs-size="xs" data-bs-onstyle="info" data-bs-offstyle="dark" role="switch" id="onTheFly${FormControls.uniqid}StrtotimeSwitch">
            </div></label>
            <input type="text" class="form-control litEvent litEventStrtotime" id="onTheFly${FormControls.uniqid}Strtotime" placeholder="e.g. fourth thursday of november" title="e.g. fourth thursday of november | php strtotime syntax supported here!" />
            </div>`;
        }

        if (FormControls.settings.commonField) {
            formRow += Messages.commonsTemplate.formatUnicorn({uniqid:FormControls.uniqid,colWidth:3});
        }

        if (FormControls.settings.colorField) {
            formRow += `<div class="form-group col-sm-1">
            <label for="onTheFly${FormControls.uniqid}Color">${Messages[ "Liturgical color" ]}</label>
            <select class="form-select litEvent litEventColor" id="onTheFly${FormControls.uniqid}Color" multiple="multiple" size="1" />${FormControls.generateColorOptionsHtml(['white'])}</select>
            </div>`;
        }

        if (FormControls.settings.fromYearField) {
            formRow += `<div class="form-group col-sm-1">
            <label for="onTheFly${FormControls.uniqid}FromYear">${Messages[ "Since" ]}</label>
            <input type="number" min="1582" max="9999" class="form-control litEvent litEventSinceYear" id="onTheFly${FormControls.uniqid}FromYear" value="1970" />
            </div>`;
        }

        if (FormControls.settings.untilYearField) {
            formRow += `<div class="form-group col-sm-1">
            <label for="onTheFly${FormControls.uniqid}UntilYear">${Messages[ "Until" ]}</label>
            <input type="number" min="1582" max="9999" class="form-control litEvent litEventUntilYear" id="onTheFly${FormControls.uniqid}UntilYear" value="" />
            </div>`;
        }

        formRow += `</div>`;
        ++FormControls.uniqid;

        return formRow.replaceAll('    ','').replace(/(?:\r\n|\r|\n)/g,'');
    }

    /**
     * Creates a form row for a national calendar or wider region celebration, e.g. a Patron saint.
     * The fields shown depend on the settings in FormControls.settings.
     *
     * @param {string|object} [element=null] - Either a string (the event_key of the LiturgicalEventCollection) or an object with the liturgical event and its metadata.
     * @returns {DocumentFragment} The HTML Document Fragment for the form row, consisting in a "Title" div and a "Form Controls Row" div.
     * @static
     */
    static CreateRegionalFormRow(element = null) {
        const fragment = document.createDocumentFragment();
        const liturgical_event = regionalEventFrom(element);

        if (FormControls.title !== null) {
            fragment.appendChild(createRegionalTitleRow(liturgical_event));
        }

        const controlsRow = document.createElement('div');
        controlsRow.className = 'row gx-2 align-items-baseline';
        REGIONAL_CONTROL_GROUPS.forEach(({ show, build }) => {
            if (show(FormControls.settings)) {
                [build(liturgical_event)].flat().forEach(group => controlsRow.appendChild(group));
            }
        });

        fragment.appendChild(controlsRow);
        ++FormControls.uniqid;
        return {fragment, controlsRow};
    }

    /**
     * Creates a form row for a new doctor of the Church celebration.
     * The fields shown depend on the settings in FormControls.settings.
     * @param {string|object} [element=null] - Either a string (the event_key of the LiturgicalEventCollection) or an object with the liturgical_event and its metadata.
     * @returns {string} The HTML for the form row.
     * @static
     */
    static CreateDoctorRow(element = null) {
        const liturgical_event = doctorEventFrom(element);

        let formRow = FormControls.title !== null ? doctorTitleHtml(liturgical_event) : '';
        formRow += `<div class="row">`;
        DOCTOR_CONTROL_GROUPS.forEach(({ show, html }) => {
            if (show(FormControls.settings)) {
                formRow += html(liturgical_event);
            }
        });
        formRow += `</div>`;
        ++FormControls.uniqid;

        return formRow.replaceAll('    ','').replace(/(?:\r\n|\r|\n)/g,'');
    }

}

/**
 * Builders for the regional form row (FormControls.CreateRegionalFormRow).
 * They read FormControls.uniqid and FormControls.settings when called, so they
 * must be called before CreateRegionalFormRow increments the uniqid.
 */

/**
 * Show predicate for the form groups that every row has.
 * @returns {true}
 */
const ALWAYS = () => true;

/**
 * Copies onto a liturgical event each of the given properties it lacks, when the known event has it.
 * @param {object} liturgical_event - the liturgical event being completed
 * @param {object} knownEvent - the event of the same key in the LiturgicalEventCollection
 * @param {string[]} props - the properties to copy, in order
 */
const inheritFromKnownEvent = (liturgical_event, knownEvent, props) => {
    props.forEach(prop => {
        if ( false === (prop in liturgical_event) && (prop in knownEvent) ) {
            liturgical_event[prop] = knownEvent[prop];
        }
    });
};

/**
 * Merges a `{liturgical_event, metadata}` pair into one object, completing it from the
 * LiturgicalEventCollection when the event is a known one.
 * @param {{liturgical_event: object, metadata: object}} element
 * @returns {object} the merged liturgical event
 */
const regionalEventFromPair = element => {
    const liturgical_event = {
        ...element.liturgical_event,
        ...element.metadata
    };
    if (LiturgicalEventCollectionKeys.includes(liturgical_event.event_key)) {
        const knownEvent = LiturgicalEventCollection.filter(fest => fest.event_key === liturgical_event.event_key)[0];
        inheritFromKnownEvent(liturgical_event, knownEvent, ['name']);
        if ( false === ('strtotime' in liturgical_event) ) {
            inheritFromKnownEvent(liturgical_event, knownEvent, ['day', 'month']);
        }
        inheritFromKnownEvent(liturgical_event, knownEvent, ['grade', 'color']);
    }
    return liturgical_event;
};

/**
 * Resolves the element given to CreateRegionalFormRow into the liturgical event the row shows.
 * @param {LiturgicalEvent|string|object|null} element
 * @returns {object|undefined} the liturgical event, or undefined for an empty row
 */
const regionalEventFrom = element => {
    if (element === null) {
        return undefined;
    }
    if (element instanceof LiturgicalEvent) {
        console.log('element instanceof LiturgicalEvent');
        return {
            ...element,
            url: '',
            url_lang_map: {}
        };
    }
    if ( typeof element === 'string' ) {
        // rather than filter the LiturgicalEventCollection, we should be either getting from EventsCollection
        // based on EventsLoader.lastRequestPath and EventsLoader.lastRequestLocale,
        // or we should be able to pass a liturgical_event object directly to  the CreateRegionalFormRow method
        const existingLiturgicalEvent = LiturgicalEventCollection.find(item => item.event_key === element) ?? {};
        return {
            ...existingLiturgicalEvent,
            url: '',
            url_lang_map: {}
        };
    }
    if ( typeof element === 'object' && 'liturgical_event' in element && 'metadata' in element ) {
        return regionalEventFromPair(element);
    }
    return undefined;
};

/**
 * Appends one option (radio and label) of the exact date / relative date toggle.
 * @param {HTMLDivElement} radioGroupDiv - the button group
 * @param {{kind: string, idPrefix: string, title: string, labelHtml: string, checked: boolean}} option
 */
const appendDateTypeOption = (radioGroupDiv, { kind, idPrefix, title, labelHtml, checked }) => {
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.className = `btn-check datetype-toggle-btn ${kind}`;
    radio.name = `btnradio${FormControls.uniqid}`;
    radio.id = `${idPrefix}${FormControls.uniqid}`;
    radio.autocomplete = 'off';
    radio.setAttribute('data-row-uniqid', FormControls.uniqid);
    radio.checked = checked;
    radioGroupDiv.appendChild(radio);

    const label = document.createElement('label');
    label.className = 'btn btn-outline-info';
    label.htmlFor = `${idPrefix}${FormControls.uniqid}`;
    label.title = title;
    label.innerHTML = labelHtml;
    radioGroupDiv.appendChild(label);
};

/**
 * Creates the exact date / relative (strtotime) date toggle of a new event's title row.
 * @param {object|undefined} liturgical_event
 * @returns {HTMLDivElement}
 */
const createDateTypeToggle = liturgical_event => {
    const isStrToTime = liturgical_event && 'strtotime' in liturgical_event;
    const radioGroupDiv = document.createElement('div');
    radioGroupDiv.className = 'btn-group ms-auto';
    radioGroupDiv.setAttribute('role', 'group');
    radioGroupDiv.setAttribute('aria-label', 'Exact date or relative strtotime toggle group');

    appendDateTypeOption(radioGroupDiv, {
        kind:      'exact-date',
        idPrefix:  'exactDate',
        title:     'month and day',
        labelHtml: `<i class="fas fa-calendar-day me-2"></i>exact date`,
        checked:   !isStrToTime
    });
    appendDateTypeOption(radioGroupDiv, {
        kind:      'strtotime',
        idPrefix:  'relativeDate',
        title:     'php strtotime',
        labelHtml: `relative date<i class="fas fa-comment ms-2"></i>`,
        checked:   isStrToTime
    });
    return radioGroupDiv;
};

/**
 * Creates the button that removes a title row and the controls row that follows it.
 * @returns {HTMLButtonElement}
 */
const createRemoveRowButton = () => {
    const closeButton = document.createElement('button');
    closeButton.className = 'btn btn-danger ms-2';
    closeButton.title = 'Remove this form row';
    const closeIcon = document.createElement('i');
    closeIcon.className = 'fa fa-times';
    closeButton.appendChild(closeIcon);
    closeButton.addEventListener('click', (event) => {
        const titleRow = event.target.closest('.data-group-title');
        const formRow = titleRow.nextSibling;
        formRow.remove();
        titleRow.remove();
    });
    return closeButton;
};

/**
 * Creates the title row of a regional form row.
 * @param {object|undefined} liturgical_event
 * @returns {HTMLDivElement}
 */
const createRegionalTitleRow = liturgical_event => {
    const titleDiv = document.createElement('div');
    titleDiv.className = 'mt-4 d-flex justify-content-between data-group-title';
    const titleH4 = document.createElement('h4');
    titleH4.className = 'data-group-title';
    titleH4.innerText = FormControls.title;
    titleDiv.appendChild(titleH4);

    if(FormControls.action === RowAction.CreateNew) {
        titleDiv.appendChild(createDateTypeToggle(liturgical_event));
    }

    titleDiv.appendChild(createRemoveRowButton());
    return titleDiv;
};

/**
 * Creates an empty form group.
 * @param {string} className
 * @returns {HTMLDivElement}
 */
const createFormGroup = className => {
    const formGroup = document.createElement('div');
    formGroup.className = className;
    return formGroup;
};

/**
 * Creates the label of the current row's field with the given id suffix.
 * @param {string} idSuffix - e.g. 'Name', which labels `onTheFly{uniqid}Name`
 * @param {string} text
 * @returns {HTMLLabelElement}
 */
const createFieldLabel = (idSuffix, text) => {
    const label = document.createElement('label');
    label.htmlFor = `onTheFly${FormControls.uniqid}${idSuffix}`;
    label.innerText = text;
    return label;
};

/**
 * Event Name form group. We always have an event name form group.
 * @param {object|undefined} liturgical_event
 * @returns {HTMLDivElement}
 */
const createRegionalNameGroup = liturgical_event => {
    const eventNameFormGroup = createFormGroup('form-group col-sm-6');
    if(FormControls.settings.eventKeyField === false) {
        const eventKeyInput = document.createElement('input');
        eventKeyInput.type = 'hidden';
        eventKeyInput.className = 'litEventEventKey';
        eventKeyInput.id = `onTheFly${FormControls.uniqid}EventKey`;
        eventKeyInput.value = liturgical_event?.event_key ?? '';
        eventNameFormGroup.appendChild(eventKeyInput);
    }
    eventNameFormGroup.appendChild(createFieldLabel('Name', Messages[ "Name" ]));

    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'form-control litEvent litEventName';
    nameInput.id = `onTheFly${FormControls.uniqid}Name`;
    nameInput.value = liturgical_event?.name ?? '';
    nameInput.disabled = FormControls.settings.nameField === false;
    eventNameFormGroup.appendChild(nameInput);
    const nameInputInvalidFeedback = document.createElement('div');
    nameInputInvalidFeedback.className = 'invalid-feedback';
    nameInputInvalidFeedback.innerText = 'There is no locale data for this celebration in the current locale. Perhaps try a different locale?.';
    eventNameFormGroup.appendChild(nameInputInvalidFeedback);
    return eventNameFormGroup;
};

/**
 * Since year form group.
 * @param {object|undefined} liturgical_event
 * @returns {HTMLDivElement}
 */
const createRegionalFromYearGroup = liturgical_event => {
    const fromYearFormGroup = createFormGroup('form-group col-sm-1');
    fromYearFormGroup.appendChild(createFieldLabel('FromYear', Messages[ "Since" ]));

    const fromYearInput = document.createElement('input');
    fromYearInput.type = 'number';
    fromYearInput.min = 1582; // start of the Gregorian calendar
    fromYearInput.max = 9998; // max date that PHP supports minus one
    fromYearInput.className = 'form-control litEvent litEventSinceYear';
    fromYearInput.id = `onTheFly${FormControls.uniqid}FromYear`;
    fromYearInput.value = liturgical_event?.since_year || 1970;
    fromYearFormGroup.appendChild(fromYearInput);
    return fromYearFormGroup;
};

/**
 * Until year form group.
 * @param {object|undefined} liturgical_event
 * @returns {HTMLDivElement}
 */
const createRegionalUntilYearGroup = liturgical_event => {
    const untilYearFormGroup = createFormGroup('form-group col-sm-1');
    untilYearFormGroup.appendChild(createFieldLabel('UntilYear', Messages[ "Until" ]));

    const untilYearInput = document.createElement('input');
    untilYearInput.type = 'number';
    untilYearInput.min = liturgical_event?.since_year ? liturgical_event.since_year + 1 : 1583;
    untilYearInput.max = 9999; // max date that PHP supports
    untilYearInput.className = 'form-control litEvent litEventUntilYear';
    untilYearInput.id = `onTheFly${FormControls.uniqid}UntilYear`;
    untilYearInput.value = liturgical_event?.until_year || '';
    untilYearFormGroup.appendChild(untilYearInput);
    return untilYearFormGroup;
};

/**
 * Liturgical color form group. We always have a liturgical color form group.
 * @param {object|undefined} liturgical_event
 * @returns {HTMLDivElement}
 */
const createRegionalColorGroup = liturgical_event => {
    // color is always an array per API contract
    const selectedColors = liturgical_event?.color ?? [];
    const colorFormGroup = createFormGroup('form-group col-sm-2');
    colorFormGroup.appendChild(createFieldLabel('Color', Messages[ "Liturgical color" ]));

    const colorSelect = document.createElement('select');
    colorSelect.className = 'form-select litEvent litEventColor';
    colorSelect.id = `onTheFly${FormControls.uniqid}Color`;
    colorSelect.multiple = 'multiple';
    colorSelect.disabled = FormControls.settings.colorField === false;

    FormControls.palette.forEach(color => FormControls.appendColorOption(colorSelect, color, selectedColors));

    colorFormGroup.appendChild(colorSelect);
    return colorFormGroup;
};

/**
 * Creates the form group of the day/month or strtotime field, marked with an empty data-valuewas.
 * @param {string} className
 * @returns {HTMLDivElement}
 */
const createDateFormGroup = className => {
    const dayFormGroup = document.createElement('div');
    dayFormGroup.setAttribute('data-valuewas', '');
    dayFormGroup.className = className;
    return dayFormGroup;
};

/**
 * Relative date (strtotime) form group, for a mobile celebration.
 * @param {object} liturgical_event
 * @returns {HTMLDivElement}
 */
const createRegionalStrtotimeGroup = liturgical_event => {
    const dayFormGroup = createDateFormGroup('form-group col-sm-2');
    dayFormGroup.appendChild(createFieldLabel('Strtotime', 'Relative date'));

    const dayInput = document.createElement('input');
    dayInput.type = 'text';
    dayInput.className = 'form-control litEvent litEventStrtotime';
    dayInput.id = `onTheFly${FormControls.uniqid}Strtotime`;
    dayInput.value = liturgical_event.strtotime;
    dayFormGroup.appendChild(dayInput);
    return dayFormGroup;
};

/**
 * Day form group, for a fixed date celebration.
 * @param {object|undefined} liturgical_event
 * @returns {HTMLDivElement}
 */
const createRegionalDayGroup = liturgical_event => {
    const dayFormGroup = createDateFormGroup('form-group col-sm-1');
    dayFormGroup.appendChild(createFieldLabel('Day', Messages[ "Day" ]));

    const dayInput = document.createElement('input');
    dayInput.type = 'number';
    dayInput.min = 1;
    dayInput.max = liturgical_event ? getMonthMaxDay(liturgical_event.month) : 31;
    dayInput.className = 'form-control litEvent litEventDay';
    dayInput.id = `onTheFly${FormControls.uniqid}Day`;
    dayInput.value = liturgical_event?.day ?? '';
    dayInput.disabled = FormControls.settings.dayField === false;
    dayFormGroup.appendChild(dayInput);
    return dayFormGroup;
};

/**
 * Month form group, for a fixed date celebration.
 * @param {object|undefined} liturgical_event
 * @returns {HTMLDivElement}
 */
const createRegionalMonthGroup = liturgical_event => {
    const monthFormGroup = createFormGroup('form-group col-sm-1');
    monthFormGroup.appendChild(createFieldLabel('Month', Messages[ "Month" ]));

    const monthSelect = document.createElement('select');
    monthSelect.className = 'form-select litEvent litEventMonth';
    monthSelect.id = `onTheFly${FormControls.uniqid}Month`;
    monthSelect.disabled = FormControls.settings.monthField === false;

    FormControls.populateMonthOptions(monthSelect, liturgical_event?.month ?? null);

    monthFormGroup.appendChild(monthSelect);
    return monthFormGroup;
};

/**
 * Day/month or strtotime form groups. We always have a day/month or strtotime form group.
 * @param {object|undefined} liturgical_event
 * @returns {HTMLDivElement[]}
 */
const createRegionalDateGroups = liturgical_event => {
    if( liturgical_event && 'strtotime' in liturgical_event ) {
        return [ createRegionalStrtotimeGroup(liturgical_event) ];
    }
    return [ createRegionalDayGroup(liturgical_event), createRegionalMonthGroup(liturgical_event) ];
};

/**
 * Event Key form group.
 * @param {object|undefined} liturgical_event
 * @returns {HTMLDivElement}
 */
const createRegionalEventKeyGroup = liturgical_event => {
    const eventKeyFormGroup = createFormGroup('form-group col-sm-2');
    eventKeyFormGroup.appendChild(createFieldLabel('EventKey', Messages[ "EventKey" ]));

    const eventKeyInput = document.createElement('input');
    eventKeyInput.type = 'text';
    eventKeyInput.className = 'form-control litEvent litEventEventKey';
    eventKeyInput.id = `onTheFly${FormControls.uniqid}EventKey`;
    eventKeyInput.value = liturgical_event?.event_key ?? '';
    eventKeyFormGroup.appendChild(eventKeyInput);
    return eventKeyFormGroup;
};

/**
 * Creates a form group from one of the localized templates in Messages (grade, commons).
 * @param {string} template - the template, with {uniqid} and {colWidth} placeholders
 * @param {number} colWidth
 * @returns {DocumentFragment}
 */
const createTemplatedGroup = (template, colWidth) => {
    const range = document.createRange();
    const htmlFragment = template.formatUnicorn({uniqid:FormControls.uniqid,colWidth});
    return range.createContextualFragment( htmlFragment );
};

/**
 * Creates one row of the readings table.
 * @param {string} prop - one of readingsProperties
 * @param {number} idx - its index; the first row also carries the info icon
 * @param {object|undefined} liturgical_event
 * @returns {HTMLTableRowElement}
 */
const createRegionalReadingsRow = (prop, idx, liturgical_event) => {
    const tr = document.createElement('tr');
    const labelCell = document.createElement('td');
    labelCell.appendChild(createFieldLabel(`Readings_${prop}`, prop));
    tr.appendChild(labelCell);

    const inputCell = document.createElement('td');
    inputCell.style.paddingLeft = '15px';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = `form-control litEvent litEventReadings litEventReadings_${prop}`;
    input.id = `onTheFly${FormControls.uniqid}Readings_${prop}`;
    const hasProper = liturgical_event?.common?.includes('Proper') === true;
    input.value = hasProper ? (liturgical_event?.readings?.[prop] || '') : '';
    input.disabled = !hasProper;
    inputCell.appendChild(input);
    tr.appendChild(inputCell);

    if (idx === 0) {
        const infoCell = document.createElement('td');
        infoCell.rowspan = 5;
        infoCell.style.verticalAlign = 'top';
        const i = document.createElement('i');
        i.className = 'fas fa-info-circle m-2';
        i.style.color = '#4e73df';
        i.title = "When the liturgical_event has its own Proper, then Readings can be defined, otherwise the readings will depend on the Common.";
        infoCell.appendChild(i);
        tr.appendChild(infoCell);
    }
    return tr;
};

/**
 * Readings form group.
 * @param {object|undefined} liturgical_event
 * @returns {HTMLDivElement}
 */
const createRegionalReadingsGroup = liturgical_event => {
    const readingsContainer = createFormGroup('col-sm-6 mt-2');
    const readingsTable = document.createElement('table');
    readingsProperties.forEach((prop,idx) => {
        readingsTable.appendChild(createRegionalReadingsRow(prop, idx, liturgical_event));
    });
    readingsContainer.appendChild(readingsTable);
    return readingsContainer;
};

/**
 * The form group of the key of the celebration a move makes room for (API #1312), chosen from the events of the calendar.
 * @param {object|undefined} liturgical_event
 * @returns {HTMLDivElement}
 */
const createRegionalMakesRoomForGroup = liturgical_event => {
    const formGroup = createFormGroup('form-group col-sm-6');
    formGroup.appendChild(createFieldLabelWithInfo('MakesRoomFor', Messages[ "Makes room for" ], Messages[ "Makes room for info" ]));

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'form-control litEvent litEventMakesRoomFor';
    input.id = `onTheFly${FormControls.uniqid}MakesRoomFor`;
    input.setAttribute('list', 'existingLiturgicalEventsList');
    input.value = liturgical_event?.makes_room_for || '';
    formGroup.appendChild(input);
    return formGroup;
};

/**
 * Reason form group.
 * @param {object|undefined} liturgical_event
 * @returns {HTMLDivElement}
 */
const createRegionalReasonGroup = liturgical_event => {
    const reasonFormGroup = createFormGroup('form-group col-sm-6');
    // A move's reason is the celebration it makes room for; any other row's, why the row exists (API #1256).
    reasonFormGroup.appendChild(FormControls.action === RowAction.MoveEvent
        ? createFieldLabelWithInfo('Reason', Messages[ "Reason" ], Messages[ "Move reason info" ])
        : createFieldLabelWithInfo('Reason', Messages[ "Row reason" ], Messages[ "Row reason info" ]));

    const reasonInput = document.createElement('input');
    reasonInput.type = 'text';
    reasonInput.className = 'form-control litEvent litEventReason';
    reasonInput.id = `onTheFly${FormControls.uniqid}Reason`;
    reasonInput.required = true;
    reasonInput.value = liturgical_event?.reason || '';
    reasonFormGroup.appendChild(reasonInput);
    return reasonFormGroup;
};

/**
 * Missal form group.
 * @returns {HTMLDivElement}
 */
const createRegionalMissalGroup = () => {
    const missalFormGroup = createFormGroup('form-group col-sm-6');
    missalFormGroup.appendChild(createFieldLabel('Missal', Messages[ "Missal" ]));

    const missalSelect = document.createElement('select');
    missalSelect.className = 'form-select litEvent litEventMissal';
    missalSelect.id = `onTheFly${FormControls.uniqid}Missal`;

    // No missal: the move rests on a decree.
    const noMissalOption = document.createElement('option');
    noMissalOption.value = '';
    noMissalOption.innerText = Messages[ "No missal" ] ?? '';
    missalSelect.appendChild(noMissalOption);

    FormControls.missals.forEach(({missal_id,name}) => {
        const missalOption = document.createElement('option');
        missalOption.classList.add('list-group-item');
        missalOption.value = missal_id;
        missalOption.innerText = name;
        missalSelect.appendChild(missalOption);
    });

    missalFormGroup.appendChild(missalSelect);
    return missalFormGroup;
};

/**
 * Creates a label carrying an info icon with the given tooltip.
 * @param {string} idSuffix
 * @param {string} text
 * @param {string} info - the tooltip of the icon
 * @returns {HTMLLabelElement}
 */
const createFieldLabelWithInfo = (idSuffix, text, info) => {
    const label = createFieldLabel(idSuffix, text);
    const i = document.createElement('i');
    i.className = 'fas fa-info-circle ms-2';
    i.title = info;
    label.appendChild(i);
    return label;
};

/**
 * Decree URL form group.
 * @param {object|undefined} liturgical_event
 * @returns {HTMLDivElement}
 */
const createRegionalDecreeUrlGroup = liturgical_event => {
    const decreeUrlFormGroup = createFormGroup('form-group col-sm-6');
    decreeUrlFormGroup.appendChild(createFieldLabelWithInfo('DecreeURL', Messages[ "Decree URL" ], 'Use %s in place of the language code if using a language mapping'));

    const decreeUrlInput = document.createElement('input');
    decreeUrlInput.type = 'text';
    decreeUrlInput.className = 'form-control litEvent litEventDecreeURL';
    decreeUrlInput.id = `onTheFly${FormControls.uniqid}DecreeURL`;
    decreeUrlInput.value = liturgical_event && typeof liturgical_event.url !== 'undefined' ? liturgical_event.url : '';
    decreeUrlFormGroup.appendChild(decreeUrlInput);
    return decreeUrlFormGroup;
};

/**
 * Decree Langs form group.
 * @param {object|undefined} liturgical_event
 * @returns {HTMLDivElement}
 */
const createRegionalDecreeLangsGroup = liturgical_event => {
    const decreeLangs = liturgical_event && typeof liturgical_event.url_lang_map !== 'undefined' ? Object.keys(liturgical_event.url_lang_map).map(key => key+'='+liturgical_event.url_lang_map[key] ) : null;
    const decreeLangsFormGroup = createFormGroup('form-group col-sm-6');
    decreeLangsFormGroup.appendChild(createFieldLabelWithInfo('DecreeLangs', Messages[ "Decree Langs" ], 'Use a comma separated list of key=value pairings, e.g. DE=ge,EN=en. Key is uppercased two letter ISO code, value is (generally lowercased) two letter representation used within the actual URL'));

    const decreeLangsInput = document.createElement('input');
    decreeLangsInput.type = 'text';
    decreeLangsInput.className = 'form-control litEvent litEventDecreeLangs';
    decreeLangsInput.id = `onTheFly${FormControls.uniqid}DecreeLangs`;
    decreeLangsInput.value = liturgical_event && typeof liturgical_event.url_lang_map !== 'undefined' ? decreeLangs.join(',') : '';
    decreeLangsFormGroup.appendChild(decreeLangsInput);
    return decreeLangsFormGroup;
};

/**
 * Decree form groups: who issued the decree the row rests on, its protocol number and its date. An empty authority
 * is no decree; the decree's fields without an input are kept by rowMetadata.js.
 * @param {object|undefined} liturgical_event
 * @returns {HTMLDivElement[]}
 */
const createRegionalDecreeGroups = liturgical_event => {
    const decree = liturgical_event?.decree ?? {};

    const authorityFormGroup = createFormGroup('form-group col-sm-2');
    authorityFormGroup.appendChild(createFieldLabelWithInfo('DecreeAuthority', Messages[ "Decree authority" ], Messages[ "Decree authority info" ]));
    const authoritySelect = document.createElement('select');
    authoritySelect.className = 'form-select litEvent litEventDecreeAuthority';
    authoritySelect.id = `onTheFly${FormControls.uniqid}DecreeAuthority`;
    ['', ...DECREE_AUTHORITIES].forEach(authority => {
        const option = document.createElement('option');
        option.value = authority;
        option.innerText = authority === '' ? (Messages[ "No decree" ] ?? '') : (Messages[ DECREE_AUTHORITY_LABELS[authority] ] ?? authority);
        authoritySelect.appendChild(option);
    });
    authoritySelect.value = DECREE_AUTHORITIES.includes(decree.authority) ? decree.authority : '';
    authorityFormGroup.appendChild(authoritySelect);

    const textGroup = (idSuffix, className, label, info, pattern, value) => {
        const formGroup = createFormGroup('form-group col-sm-2');
        formGroup.appendChild(createFieldLabelWithInfo(idSuffix, label, info));
        const input = document.createElement('input');
        input.type = 'text';
        input.className = `form-control litEvent ${className}`;
        input.id = `onTheFly${FormControls.uniqid}${idSuffix}`;
        input.pattern = pattern;
        input.value = typeof value === 'string' ? value : '';
        formGroup.appendChild(input);
        return formGroup;
    };

    return [
        authorityFormGroup,
        textGroup('DecreeProtocol', 'litEventDecreeProtocol', Messages[ "Decree protocol" ], Messages[ "Decree protocol info" ], DECREE_PROTOCOL_PATTERN, decree.protocol),
        textGroup('DecreeDate', 'litEventDecreeDate', Messages[ "Decree date" ], Messages[ "Decree date info" ], DECREE_DATE_PATTERN, decree.date)
    ];
};

/**
 * The form groups of a regional form row, in display order, each with the setting that shows it.
 * @type {ReadonlyArray<{show: function(Object): boolean, build: function(object|undefined): (Node|Node[])}>}
 */
const REGIONAL_CONTROL_GROUPS = Object.freeze([
    { show: ALWAYS,                               build: createRegionalNameGroup },
    { show: settings => settings.fromYearField,   build: createRegionalFromYearGroup },
    { show: settings => settings.untilYearField,  build: createRegionalUntilYearGroup },
    { show: ALWAYS,                               build: createRegionalColorGroup },
    { show: ALWAYS,                               build: createRegionalDateGroups },
    { show: settings => settings.eventKeyField,   build: createRegionalEventKeyGroup },
    { show: settings => settings.gradeFieldShow,  build: () => createTemplatedGroup(Messages.gradeTemplate, 4) },
    { show: settings => settings.commonFieldShow, build: () => createTemplatedGroup(Messages.commonsTemplate, 6) },
    { show: settings => settings.readingsFieldShow, build: createRegionalReadingsGroup },
    { show: settings => settings.reasonFieldShow, build: createRegionalReasonGroup },
    { show: () => FormControls.action === RowAction.MoveEvent, build: createRegionalMakesRoomForGroup },
    { show: settings => settings.missalFieldShow, build: createRegionalMissalGroup },
    { show: settings => settings.decreeUrlFieldShow, build: createRegionalDecreeUrlGroup },
    { show: settings => settings.decreeLangMapFieldShow, build: createRegionalDecreeLangsGroup },
    { show: ALWAYS,                               build: createRegionalDecreeGroups }
]);

/**
 * Builders for the doctor form row (FormControls.CreateDoctorRow). Each returns an
 * HTML string; CreateDoctorRow strips their indentation and line breaks.
 */

/**
 * Completes a doctor's liturgical event from the event of the same key in the LiturgicalEventCollection.
 * @param {object} liturgical_event
 */
const fillDoctorEventFromKnownEvent = liturgical_event => {
    let event = LiturgicalEventCollection.find(fest => fest.event_key === liturgical_event.event_key) || {};
    if( false === ('color' in liturgical_event) ) {
        liturgical_event.color = 'color' in event ? event.color : [];
    }
    inheritFromKnownEvent(liturgical_event, event, ['name', 'day']);
    if( false === ('month' in liturgical_event) ) {
        console.log( 'liturgical_event does not have a month property, now trying to retrieve info...' );
        if( 'month' in event ) {
            liturgical_event.month = event.month;
        }
        else {
            console.log( 'could not retrieve month info...' );
        }
    }
};

/**
 * Resolves the element given to CreateDoctorRow into the liturgical event the row shows.
 * @param {string|object|null} element
 * @returns {object} the liturgical event, empty for an empty row
 */
const doctorEventFrom = element => {
    let liturgical_event = {};
    if( element === null ) {
        return liturgical_event;
    }
    if( typeof element === 'string' ) {
        liturgical_event.event_key = element;
        liturgical_event.since_year = 1970;
        liturgical_event.until_year = '';
        liturgical_event.url = '';
        liturgical_event.url_lang_map = {};
    }
    if( typeof element === 'object' ) {
        liturgical_event = {
            ...element.liturgical_event,
            ...element.metadata
        };
        if( false === ('until_year' in liturgical_event) ) {
            liturgical_event.until_year = '';
        }
    }
    if (LiturgicalEventCollectionKeys.includes(liturgical_event.event_key)) {
        fillDoctorEventFromKnownEvent(liturgical_event);
    }
    return liturgical_event;
};

/**
 * The title of a doctor form row, with the relative date toggle for a new event.
 * @param {object} liturgical_event
 * @returns {string}
 */
const doctorTitleHtml = liturgical_event => {
    let html = `<hr><div class="mt-4 d-flex justify-content-left"><h4 class="data-group-title">${escapeHtml(FormControls.title)}</h4>`;
    if(FormControls.action === RowAction.CreateNew) {
        if( 'strtotime' in liturgical_event ) {
            html += `<button type="button" class="ms-auto btn btn-info strtotime-toggle-btn active" data-toggle="button" data-row-uniqid="${FormControls.uniqid}" aria-pressed="true" autocomplete="off"><i class="fas fa-comment me-2"></i>relative date</button>`;
        } else {
            html += `<button type="button" class="ms-auto btn btn-secondary strtotime-toggle-btn" data-toggle="button" data-row-uniqid="${FormControls.uniqid}" aria-pressed="false" autocomplete="off"><i class="fas fa-comment-slash me-2"></i>relative date</button>`;
        }
    }
    return html + `</div>`;
};

/**
 * @param {object} liturgical_event
 * @returns {string}
 */
const doctorNameGroupHtml = liturgical_event => {
    let html = `<div class="form-group col-sm-6">`;
    if(FormControls.settings.eventKeyField === false){
        html += `<input type="hidden" class="litEventEventKey" id="onTheFly${FormControls.uniqid}EventKey" value="${escapeHtml(liturgical_event.event_key ?? '')}" />`;
    }
    html += `<label for="onTheFly${FormControls.uniqid}Name">${Messages[ "Name" ]}</label>
    <input type="text" class="form-control litEvent litEventName${typeof liturgical_event.name==='undefined' ? ` is-invalid` : ``}" id="onTheFly${FormControls.uniqid}Name" value="${escapeHtml(liturgical_event.name ?? '')}"${FormControls.settings.nameField === false ? ' readonly' : ''} />
    <div class="invalid-feedback">There is no locale data for this celebration in the current locale. Perhaps try a different locale?.</div>
    </div>`;
    return html;
};

/**
 * @param {object} liturgical_event
 * @returns {string}
 */
const doctorFromYearGroupHtml = liturgical_event => `<div class="form-group col-sm-1">
    <label for="onTheFly${FormControls.uniqid}FromYear">${Messages[ "Since" ]}</label>
    <input type="number" min="1582" max="9999" class="form-control litEvent litEventFromYear" id="onTheFly${FormControls.uniqid}FromYear" value="${escapeHtml(liturgical_event.since_year ?? '')}" />
    </div>`;

/**
 * @param {object} liturgical_event
 * @returns {string}
 */
const doctorUntilYearGroupHtml = liturgical_event => `<div class="form-group col-sm-1">
    <label for="onTheFly${FormControls.uniqid}UntilYear">${Messages[ "Until" ]}</label>
    <input type="number" min="1582" max="9999" class="form-control litEvent litEventUntilYear" id="onTheFly${FormControls.uniqid}UntilYear" value="${escapeHtml(liturgical_event.until_year ?? '')}" />
    </div>`;

/**
 * @param {object} liturgical_event
 * @returns {string}
 */
const doctorColorGroupHtml = liturgical_event => {
    // color is always an array per API contract
    const selectedColors = liturgical_event?.color ?? [];
    return `<div class="form-group col-sm-2">
    <label for="onTheFly${FormControls.uniqid}Color">${Messages[ "Liturgical color" ]}</label>
    <select class="form-select litEvent litEventColor" id="onTheFly${FormControls.uniqid}Color" multiple="multiple" size="1"${FormControls.settings.colorField === false ? ' disabled' : ''} />${FormControls.generateColorOptionsHtml(selectedColors)}</select>
    </div>`;
};

/**
 * @param {object} liturgical_event - a mobile event, with a strtotime object
 * @returns {string}
 */
const doctorStrtotimeGroupHtml = liturgical_event => {
    let html = `<div class="form-group col-sm-2">
    <label for="onTheFly${FormControls.uniqid}StrToTime">Relative date</label>
    <select class="form-select litEvent litEventStrtotime" id="onTheFly${FormControls.uniqid}StrToTime-dayOfTheWeek">`;
    for (let i = 0; i < 7; i++ ) {
        let dayOfTheWeek = new Date(Date.UTC(2000, 0, 2+i));
        html += `<option value="${DaysOfTheWeek[i]}"${liturgical_event.strtotime.day_of_the_week === DaysOfTheWeek[i] ? ' selected' : '' }>${FormControls.weekdayFormatter.format(dayOfTheWeek)}</option>`;
    }
    html += `</select>
    <select class="form-select litEvent litEventStrtotime" id="onTheFly${FormControls.uniqid}StrToTime-relativeTime">
        <option value="before"${liturgical_event.strtotime.relative_time === 'before' ? ' selected' : ''}>before</option>
        <option value="after"${liturgical_event.strtotime.relative_time === 'after' ? ' selected' : ''}>after</option>
    </select>
    <input list="existingLiturgicalEventsList" value="${escapeHtml(liturgical_event.strtotime.event_key ?? '')}" class="form-control litEvent litEventStrtotime existingLiturgicalEventName" id="onTheFly${FormControls.uniqid}StrToTime-eventKey" required>
    </div>`;
    return html;
};

/**
 * @param {object} liturgical_event - a fixed date event
 * @returns {string}
 */
const doctorDayMonthGroupsHtml = liturgical_event => `<div class="form-group col-sm-1">
    <label for="onTheFly${FormControls.uniqid}Day">${Messages[ "Day" ]}</label>
    <input type="number" min="1" max="31" value="${escapeHtml(liturgical_event?.day ?? '')}" class="form-control litEvent litEventDay" id="onTheFly${FormControls.uniqid}Day"${FormControls.settings.dayField === false ? ' disabled' : ''} />
    </div>` + `<div class="form-group col-sm-1">
    <label for="onTheFly${FormControls.uniqid}Month">${Messages[ "Month" ]}</label>
    <select class="form-select litEvent litEventMonth" id="onTheFly${FormControls.uniqid}Month"${FormControls.settings.monthField === false ? ' disabled' : '' } >${FormControls.generateMonthOptionsHtml(liturgical_event?.month ?? null)}</select>
    </div>`;

/**
 * @param {object} liturgical_event
 * @returns {string}
 */
const doctorDateGroupsHtml = liturgical_event => 'strtotime' in liturgical_event
    ? doctorStrtotimeGroupHtml(liturgical_event)
    : doctorDayMonthGroupsHtml(liturgical_event);

/**
 * @param {object} liturgical_event
 * @returns {string}
 */
const doctorEventKeyGroupHtml = liturgical_event => `<div class="form-group col-sm-2">
    <label for="onTheFly${FormControls.uniqid}EventKey">${Messages[ "EventKey" ]}</label>
    <input type="text" value="${escapeHtml(liturgical_event.event_key ?? '')}" class="form-control litEvent litEventEventKey" id="onTheFly${FormControls.uniqid}EventKey" />
    </div>`;

/**
 * @param {object} liturgical_event
 * @returns {string}
 */
const doctorReadingsGroupHtml = liturgical_event => {
    const hasProper = liturgical_event?.common?.includes('Proper') === true;
    let html = `<div class="col-sm-5"><table>`;
    html += readingsProperties.map((prop,idx) => `<tr><td><label for="onTheFly${FormControls.uniqid}Readings_${prop}">${escapeHtml(prop)}</label></td><td style="padding-left: 15px;"><input type="text" class="form-control litEvent litEventReadings litEventReadings_${escapeHtml(prop)}" id="onTheFly${FormControls.uniqid}Readings_${escapeHtml(prop)}" ${hasProper ? '' : 'disabled'} value="${hasProper ? escapeHtml(liturgical_event?.readings?.[prop] || '') : ''}" /></td>${idx===0 ? `<td rowspan="5" style="vertical-align: top;"><i class="fas fa-info-circle m-2" style="color: #4e73df;" title="When the liturgical_event has its own Proper, then Readings can be defined, otherwise the readings will depend on the Common"></i>` : ``}</td></tr>`).join('');
    return html + `</table></div>`;
};

/**
 * @param {object} liturgical_event
 * @returns {string}
 */
const doctorReasonGroupHtml = liturgical_event => `<div class="form-group col-sm-6">
    <label for="onTheFly${FormControls.uniqid}Reason">${Messages[ "Reason" ]}</label>
    <input type="text" value="${escapeHtml(liturgical_event?.reason || '')}" class="form-control litEvent litEventReason" id="onTheFly${FormControls.uniqid}Reason" />
    </div>`;

/**
 * @param {object} liturgical_event
 * @returns {string}
 */
const doctorDecreeUrlGroupHtml = liturgical_event => `<div class="form-group col-sm-6">
    <label for="onTheFly${FormControls.uniqid}DecreeURL">${Messages[ "Decree URL" ]}<i class="ms-2 fas fa-info-circle" title="Use %s in place of the language code if using a language mapping"></i></label>
    <input type="text" class="form-control litEvent litEventDecreeURL" value="${escapeHtml(liturgical_event.url ?? '')}" />
    </div>`;

/**
 * @param {object} liturgical_event
 * @returns {string}
 */
const doctorDecreeLangsGroupHtml = liturgical_event => {
    let decreeLangs = liturgical_event.url_lang_map ? Object.keys(liturgical_event.url_lang_map).map(key => escapeHtml(key)+'='+escapeHtml(liturgical_event.url_lang_map[key]) ) : [];
    return `<div class="form-group col-sm-4">
    <label for="onTheFly${FormControls.uniqid}DecreeLangs">${Messages[ "Decree Langs" ]}<i class="ms-2 fas fa-info-circle" title="Use a comma separated list of key=value pairings, e.g. DE=ge,EN=en. Key is uppercased two letter ISO code, value is (generally lowercased) two letter representation used within the actual URL"></i></label>
    <input type="text" class="form-control litEvent litEventDecreeLangs" value="${decreeLangs.join(',')}" />
    </div>`;
};

/**
 * The form groups of a doctor form row, in display order, each with the setting that shows it.
 * @type {ReadonlyArray<{show: function(Object): boolean, html: function(object): string}>}
 */
const DOCTOR_CONTROL_GROUPS = Object.freeze([
    { show: ALWAYS,                               html: doctorNameGroupHtml },
    { show: settings => settings.fromYearField,   html: doctorFromYearGroupHtml },
    { show: settings => settings.untilYearField,  html: doctorUntilYearGroupHtml },
    { show: ALWAYS,                               html: doctorColorGroupHtml },
    { show: ALWAYS,                               html: doctorDateGroupsHtml },
    { show: settings => settings.eventKeyField,   html: doctorEventKeyGroupHtml },
    { show: settings => settings.gradeFieldShow,  html: () => Messages.gradeTemplate.formatUnicorn({uniqid:FormControls.uniqid,colWidth:2}) },
    { show: settings => settings.commonFieldShow, html: () => Messages.commonsTemplate.formatUnicorn({uniqid:FormControls.uniqid,colWidth:3}) },
    { show: settings => settings.readingsFieldShow, html: doctorReadingsGroupHtml },
    { show: settings => settings.reasonFieldShow, html: doctorReasonGroupHtml },
    { show: settings => settings.decreeUrlFieldShow, html: doctorDecreeUrlGroupHtml },
    { show: settings => settings.decreeLangMapFieldShow, html: doctorDecreeLangsGroupHtml }
]);

/**
 * Sets the FormControls settings based on the given action.
 * @param {RowAction|string} action - the RowAction type action, or related action as given by a frontend action button
 */
const setFormSettings = action => {
    switch( action ) {
        case 'designateDoctorButton':
            /* falls through */
        case RowAction.MakeDoctor:
            FormControls.settings.eventKeyField   = false;
            FormControls.settings.nameField       = true;
            FormControls.settings.gradeFieldShow  = false;
            FormControls.settings.gradeField      = false;
            FormControls.settings.commonFieldShow = false;
            FormControls.settings.dayField        = false;
            FormControls.settings.monthField      = false;
            FormControls.settings.untilYearField  = true;
            FormControls.settings.colorField      = false;
            FormControls.settings.reasonFieldShow     = false;
            FormControls.settings.readingsFieldShow   = false;
            FormControls.title  = Messages[ RowActionTitle[RowAction.MakeDoctor] ];
            FormControls.action = RowAction.MakeDoctor;
            break;
        case 'designatePatronButton':
            /* falls through */
        case RowAction.MakePatron:
            FormControls.settings.eventKeyField   = false;
            FormControls.settings.nameField       = true;
            FormControls.settings.gradeFieldShow  = true;
            FormControls.settings.gradeField      = true;
            FormControls.settings.commonFieldShow = false;
            FormControls.settings.dayField        = false;
            FormControls.settings.monthField      = false;
            FormControls.settings.untilYearField  = true;
            FormControls.settings.colorField      = false;
            FormControls.settings.missalFieldShow     = false;
            FormControls.settings.reasonFieldShow     = true;
            FormControls.settings.readingsFieldShow   = false;
            FormControls.title  =  Messages[ RowActionTitle[RowAction.MakePatron] ];
            FormControls.action = RowAction.MakePatron;
            break;
        case 'setPropertyButton':
            /* falls through */
        case RowAction.SetProperty:
            FormControls.settings.eventKeyField   = false;
            FormControls.settings.commonFieldShow = false;
            FormControls.settings.dayField        = false;
            FormControls.settings.monthField      = false;
            FormControls.settings.untilYearField  = true;
            FormControls.settings.colorField      = false;
            FormControls.settings.missalFieldShow     = false;
            FormControls.settings.reasonFieldShow     = false;
            FormControls.settings.readingsFieldShow   = false;
            FormControls.title  = Messages[ RowActionTitle[RowAction.SetProperty] ];
            FormControls.action = RowAction.SetProperty;
            break;
        case 'moveLiturgicalEventButton':
            /* falls through */
        case RowAction.MoveEvent:
            FormControls.settings.eventKeyField   = false;
            FormControls.settings.nameField       = false;
            FormControls.settings.gradeFieldShow  = false;
            FormControls.settings.commonFieldShow = false;
            FormControls.settings.dayField        = true;
            FormControls.settings.monthField      = true;
            FormControls.settings.untilYearField  = true;
            FormControls.settings.colorField      = false;
            FormControls.settings.missalFieldShow     = true;
            FormControls.settings.reasonFieldShow     = true;
            FormControls.settings.readingsFieldShow   = false;
            FormControls.title  = Messages[ RowActionTitle[RowAction.MoveEvent] ];
            FormControls.action = RowAction.MoveEvent;
            break;
        case 'newLiturgicalEventFromExistingButton':
            /* falls through */
        case RowAction.CreateNewFromExisting:
            FormControls.settings.eventKeyField   = false;
            FormControls.settings.nameField       = false;
            FormControls.settings.gradeFieldShow  = true;
            FormControls.settings.commonFieldShow = true;
            FormControls.settings.gradeField      = false; //defaults to true in admin.js
            FormControls.settings.commonField     = false; //defaults to true in admin.js
            FormControls.settings.dayField        = false; //defaults to true in admin.js
            FormControls.settings.monthField      = false; //defaults to true in admin.js
            FormControls.settings.untilYearField  = true; //defaults to true in admin.js
            FormControls.settings.colorField      = false; //defaults to true in admin.js
            FormControls.settings.missalFieldShow     = false;
            FormControls.settings.reasonFieldShow     = false;
            FormControls.settings.readingsFieldShow   = true;
            FormControls.title  = Messages[ RowActionTitle[RowAction.CreateNew] ];
            FormControls.action = RowAction.CreateNew;
            break;
        case 'newLiturgicalEventExNovoButton':
            /* falls through */
        case RowAction.CreateNew:
            FormControls.settings.eventKeyField   = true;
            FormControls.settings.nameField       = true;
            FormControls.settings.gradeFieldShow  = true;
            FormControls.settings.commonFieldShow = true;
            FormControls.settings.gradeField      = true;
            FormControls.settings.commonField     = true;
            FormControls.settings.dayField        = true;
            FormControls.settings.monthField      = true;
            FormControls.settings.untilYearField  = true;
            FormControls.settings.colorField      = true;
            FormControls.settings.missalFieldShow     = false;
            FormControls.settings.reasonFieldShow     = false;
            FormControls.settings.readingsFieldShow   = true;
            FormControls.title = Messages[ RowActionTitle[RowAction.CreateNew] ];
            FormControls.action = RowAction.CreateNew;
            break;
    }
}

/**
 * Sets the FormControls settings for a given property.
 * @param {string} property - name of the property being set, one of 'name' or 'grade'
 */
const setFormSettingsForProperty = property => {
    switch(property) {
        case 'name':
            FormControls.settings.nameField      = true;
            FormControls.settings.gradeFieldShow = false;
            FormControls.settings.reasonFieldShow = false;
            FormControls.title = Messages[ RowActionTitle[RowAction.SetNameProperty] ];
            break;
        case 'grade':
            FormControls.settings.nameField      = false;
            FormControls.settings.gradeFieldShow = true;
            FormControls.settings.gradeField     = true;
            // A change of grade says why it exists (API #1256).
            FormControls.settings.reasonFieldShow = true;
            FormControls.title = Messages[ RowActionTitle[RowAction.SetGradeProperty] ];
            break;
    }
}


/**
 * Represents a liturgical event.
 * @class
 * @property {string} event_key - Key of the liturgical event.
 * @property {string} name - Name of the liturgical event.
 * @property {string[]} color - Color of the liturgical event.
 * @property {number} grade - Grade of the liturgical event.
 * @property {string[]} common - Common of the liturgical event.
 * @property {number} day - Day of the month of the liturgical event.
 * @property {number} month - Month of the liturgical event.
 */
class LitEvent {
    /**
     * Creates a new LitEvent.
     * @param {string} [event_key=""] - Key of the liturgical event.
     * @param {string} [name=""] - Name of the liturgical event.
     * @param {string[]} [color=[]] - Color of the liturgical event.
     * @param {number} [grade=0] - Grade of the liturgical event.
     * @param {string[]} [common=[]] - Common of the liturgical event.
     * @param {number} [day=1] - Day of the month of the liturgical event.
     * @param {number} [month=1] - Month of the liturgical event.
     */
    constructor(key = "", name = "", color = [], grade = 0, common = [], day = 1, month = 1 ) {
        this.event_key = key;
        this.name   = name;
        this.color  = color;
        this.grade  = grade;
        this.common = common;
        this.day    = day;
        this.month  = month;
    }
}

/**
 * Configures the multiselect for the liturgical common field of a liturgical event row.
 * @param {?HTMLElement} row - The HTMLElement representing the row to configure the multiselect for. If null, the function will configure all rows.
 * @param {?Array<string>} common - The values to select in the multiselect. If null, the function will select all values.
 */
const setCommonMultiselect = (row=null, common=null) => {
    let litEventCommon;
    if( row !== null ) {
        litEventCommon = row.querySelector('.litEventCommon');
    } else {
        litEventCommon = document.querySelectorAll('.litEventCommon');
    }
    $(litEventCommon).multiselect({
        buttonWidth: '100%',
        buttonClass: 'form-select',
        templates: {
            button: '<button type="button" class="multiselect dropdown-toggle" data-bs-toggle="dropdown"><span class="multiselect-selected-text"></span></button>'
        },
        maxHeight: 200,
        enableCaseInsensitiveFiltering: true,
        /**
         * Triggered when the selected values of the multiselect for the liturgical common field change.
         * @param {HTMLOptionElement} option - The option that was selected or deselected.
         * @param {boolean} checked - Whether the option was selected or deselected.
         * @fires CustomEvent#change
         */
        onChange: (option, checked) => {
            const selectEl = option[0].parentElement;
            const selectedOptions = Array.from(selectEl.selectedOptions).map(({value}) => value);
            console.log('setCommonMultiselect: litEventCommon has changed, new value is: ', selectedOptions);
            if (option[0].value !== 'Proper' && checked === true && selectedOptions.includes('Proper')) {
                console.log('setCommonMultiselect: option[0].value:', option[0].value, 'checked:', checked, 'selectedOptions.includes(\'Proper\'):', selectedOptions.includes('Proper'));
                console.log('setCommonMultiselect: deselecting Proper');
                $(selectEl).multiselect('deselect', 'Proper');
                row = option[0].closest('.row');
                const litEventReadingsEl = row.querySelector('.litEventReadings');
                if( litEventReadingsEl ) {
                    litEventReadingsEl.disabled = true;
                }
            } else if (option[0].value === 'Proper' && checked === true) {
                console.log('setCommonMultiselect: option[0].value:', option[0].value, 'checked:', checked);
                console.log('setCommonMultiselect: selecting Proper');
                $(selectEl).multiselect('deselectAll', false).multiselect('select', 'Proper');
                row = option[0].closest('.row');
                const litEventReadingsEls = row.querySelectorAll('.litEventReadings');
                if( litEventReadingsEls.length > 0 ) {
                    litEventReadingsEls.forEach(el => el.disabled = false);
                }
            }
            selectEl.dispatchEvent(new CustomEvent('change', {
                bubbles: true,
                cancelable: true
              }));
        }
    }).multiselect('deselectAll', false);

    if( common !== null ) {
        $(litEventCommon).multiselect('select', common);
    }
}

/**
 * General commons whose celebrations are kept in white. `Martyrs` is red; the
 * two Masses for Various Needs and `Proper` imply no color at all.
 * @readonly
 */
const WHITE_COMMONS = Object.freeze([
    'Blessed Virgin Mary', 'Pastors', 'Doctors', 'Virgins', 'Holy Men and Women', 'Dedication of a Church'
]);

/**
 * The liturgical colors a set of commons implies: red for any common whose
 * general category is `Martyrs`, white for any other common, both when both
 * kinds are chosen. Empty when nothing chosen implies a color (`Proper` alone).
 *
 * Shared by the extending page and the sanctorale editor so the two agree.
 *
 * @param {string[]} commons `General` or `General:Specific` values
 * @returns {string[]}
 */
const colorsForCommons = (commons) => {
    const generals = (commons ?? []).map((common) => common.split(':')[0]);
    const colors = [];
    if (generals.includes('Martyrs')) {
        colors.push('red');
    }
    if (generals.some((general) => WHITE_COMMONS.includes(general))) {
        colors.push('white');
    }
    return colors;
};

/**
 * Turns a liturgical color `<select multiple>` into a bootstrap-multiselect
 * styled like the other form selects, then selects `colors`.
 *
 * @param {HTMLSelectElement} select
 * @param {?Array<string>} colors the values to select, or null for none
 */
const setColorMultiselect = (select, colors = null) => {
    $(select).multiselect({
        buttonWidth: '100%',
        buttonClass: 'form-select',
        templates: {
            button: '<button type="button" class="multiselect dropdown-toggle" data-bs-toggle="dropdown"><span class="multiselect-selected-text"></span></button>'
        }
    }).multiselect('deselectAll', false);

    if (colors !== null && colors.length > 0) {
        $(select).multiselect('select', colors);
    }
}

/**
 * Returns a new object with the same values as the passed in object, but with
 * all property names converted to lowercase.
 * @param {Object} obj - The object to convert
 * @returns {Object} - The new object with lowercase property names
 */
const lowercaseKeys = obj =>
  Object.keys(obj).reduce((acc, key) => {
    acc[key.toLowerCase()] = obj[key];
    return acc;
  }, {});



export {
    FormControls,
    RowAction,
    Rank,
    LitEvent,
    Month,
    MonthsOfThirty,
    getMonthMaxDay,
    DaysOfTheWeek,
    readingsProperties,
    integerProperties,
    payloadProperties,
    metadataProperties,
    setFormSettings,
    setFormSettingsForProperty,
    setCommonMultiselect,
    setColorMultiselect,
    colorsForCommons,
    lowercaseKeys
};
