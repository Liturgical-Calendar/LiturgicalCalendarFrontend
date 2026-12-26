/**
 * The `setProperty` rows of a diocesan calendar.
 *
 * A diocesan `setProperty` row changes one property (its grade, its common or its name) of a
 * celebration the calendar already has. The dated forms cannot hold such a row (it has no date), so
 * the diocesan form keeps these rows apart, as a state of {@link PropertyLine}s, and a save sends
 * them with the names of their celebrations in every locale: the API replaces each locale's file of
 * names with the save's, so a name left out would be lost.
 *
 * The functions here are pure, and copy what they return, so that a save, which changes the rows
 * it sends, never changes the state.
 *
 * @module diocesanPropertyRows
 */

import { escapeHtml } from './escapeHtml.js';
import { DECREE_AUTHORITIES, DECREE_AUTHORITY_LABELS, DECREE_DATE_PATTERN, DECREE_PROTOCOL_PATTERN, decreeErrors, savedDecree } from './rowDecree.js';

/**
 * Whether a `litcal` row of a diocesan calendar is a `setProperty` row.
 *
 * @param {{ metadata?: { action?: string } }} entry - A row of `litcal`.
 * @returns {boolean}
 */
export const isPropertyRow = entry => entry?.metadata?.action === 'setProperty';

/**
 * The grades a grade line is offered: optional memorial, memorial, feast and solemnity. A line's
 * current grade, and the one it was loaded with, stay on offer beside them.
 * @type {number[]}
 */
export const PROPERTY_GRADES = [2, 3, 4, 6];

/**
 * A `setProperty` row of the editor's state.
 *
 * @typedef {Object} PropertyLine
 * @property {string} id - `p<n>` for a loaded row, `n<k>` for one added in the editor.
 * @property {Object} row - The schema-shaped `setProperty` row, without the name the API merges into it;
 *     fields the editor does not show (`url`, others) are kept as loaded. Its `metadata.reason` (shown on a grade
 *     line) and `metadata.decree` (a draft, see rowDecree.js) are edited (API #1256).
 * @property {boolean} touched - Whether the editor changed it.
 * @property {boolean} added - Whether the editor added it.
 * @property {Object<string, string>|null} titles - A name line's titles typed or given when added, by locale;
 *     null, or a locale absent from it, means the names loaded for the celebration.
 */

/**
 * The lines of a diocese's `setProperty` rows, from the rows of a load: copies of them, in load
 * order, without the name the API merged into them, which belongs to the locale of the load.
 *
 * @param {Array<Object>} litcal - The loaded calendar's rows.
 * @returns {PropertyLine[]}
 */
export const propertyLinesFromLoad = litcal => litcal.filter(isPropertyRow).map((loaded, index) => {
    const row = structuredClone(loaded);
    delete row.liturgical_event.name;
    return { id: `p${index}`, row, touched: false, added: false, titles: null };
});

/**
 * @param {PropertyLine[]} lines
 * @returns {string} An id no line has: `n<k>`, one past the highest added line's.
 */
const nextAddedId = lines => {
    const used = lines.map(({ id }) => /^n(\d+)$/.exec(id)).filter(Boolean).map(match => Number(match[1]));
    return `n${used.length === 0 ? 0 : Math.max(...used) + 1}`;
};

/**
 * Adds a line changing a property of a celebration, with no `since_year` yet.
 *
 * @param {PropertyLine[]} lines
 * @param {Object} added
 * @param {string} added.event_key
 * @param {'grade'|'common'|'name'} added.property
 * @param {number|string[]} [added.value] - The grade, or the commons; unused for a name.
 * @param {Object<string, string>} [added.titles] - A name's titles, by locale.
 * @returns {PropertyLine[]}
 */
export const addPropertyLine = (lines, { event_key, property, value, titles }) => {
    const liturgical_event = property === 'name' ? { event_key } : { event_key, [property]: structuredClone(value) };
    const row = { liturgical_event, metadata: { action: 'setProperty', property, since_year: null } };
    return [...lines, {
        id: nextAddedId(lines), row, touched: false, added: true, titles: property === 'name' ? { ...(titles ?? {}) } : null
    }];
};

/**
 * A name line's titles with the changed ones merged in; any other line's as they were.
 *
 * @param {PropertyLine} line
 * @param {string} property
 * @param {Object<string, string>|undefined} titles
 * @returns {Object<string, string>|null}
 */
const changedTitles = (line, property, titles) => titles === undefined || property !== 'name'
    ? line.titles
    : { ...(line.titles ?? {}), ...titles };

/**
 * A line with changes made to a copy of its row; see {@link updatePropertyLine}.
 *
 * @param {PropertyLine} line
 * @param {Object} changes
 * @returns {PropertyLine}
 */
const changedLine = (line, changes) => {
    const row = structuredClone(line.row);
    const { property } = row.metadata;
    if (Object.hasOwn(changes, 'value') && property !== 'name') {
        row.liturgical_event[property] = structuredClone(changes.value);
    }
    if (Object.hasOwn(changes, 'since_year')) {
        row.metadata.since_year = changes.since_year;
    }
    if (changes.until_year === null) {
        delete row.metadata.until_year;
    } else if (changes.until_year !== undefined) {
        row.metadata.until_year = changes.until_year;
    }
    if (Object.hasOwn(changes, 'reason')) {
        row.metadata.reason = changes.reason;
    }
    if (changes.decree !== undefined) {
        row.metadata.decree = { ...(row.metadata.decree ?? {}), ...changes.decree };
    }
    return { ...line, row, touched: true, titles: changedTitles(line, property, changes.titles) };
};

/**
 * Changes a line, which is then validated.
 *
 * @param {PropertyLine[]} lines
 * @param {string} id
 * @param {Object} changes
 * @param {number|string[]} [changes.value] - The grade, or the commons, of a grade or common line.
 * @param {number|null} [changes.since_year]
 * @param {number|null} [changes.until_year] - null removes it: the change is open-ended.
 * @param {Object<string, string>} [changes.titles] - Merged into a name line's titles.
 * @param {string} [changes.reason] - Why the change exists.
 * @param {Object} [changes.decree] - Decree fields, merged into the line's decree draft.
 * @returns {PropertyLine[]}
 */
export const updatePropertyLine = (lines, id, changes) => lines.map(line => line.id === id ? changedLine(line, changes) : line);

/**
 * @param {PropertyLine[]} lines
 * @param {string} id
 * @returns {PropertyLine[]}
 */
export const removePropertyLine = (lines, id) => lines.filter(line => line.id !== id);

/**
 * @param {PropertyLine[]} lines
 * @returns {Set<string>} The event keys of the celebrations the lines change.
 */
export const propertyKeys = lines => new Set(lines.map(({ row }) => row.liturgical_event.event_key));

/**
 * A line's title in a locale: the typed or given one if the locale is in its titles (even empty),
 * else the name loaded for the celebration.
 *
 * @param {PropertyLine} line
 * @param {string} locale
 * @param {(locale: string, key: string) => (string|undefined)} namesFor - The loaded names.
 * @returns {string|undefined}
 */
const lineTitle = (line, locale, namesFor) => line.titles !== null && Object.hasOwn(line.titles, locale)
    ? line.titles[locale]
    : namesFor(locale, line.row.liturgical_event.event_key);

const validYear = year => Number.isInteger(year) && year >= 1970 && year <= 9999;

/** A line's years as a range, `until_year` excluded; an empty `until_year` is open-ended. */
const yearsOf = ({ metadata }) => [metadata.since_year, metadata.until_year ?? Infinity];

/**
 * Whether another line changes the same property of the same celebration in years that overlap the line's.
 * A celebration has one name change at most, whatever its years: the names are kept one per celebration.
 *
 * @param {PropertyLine} line
 * @param {PropertyLine[]} lines
 * @returns {boolean}
 */
const overlapsAnother = (line, lines) => {
    const { event_key } = line.row.liturgical_event;
    const { property } = line.row.metadata;
    const [since, until] = yearsOf(line.row);
    return lines.some(other => other.id !== line.id
        && other.row.liturgical_event.event_key === event_key
        && other.row.metadata.property === property
        && (property === 'name' || (validYear(other.row.metadata.since_year)
            && since < yearsOf(other.row)[1] && other.row.metadata.since_year < until)));
};

/**
 * @param {{ since_year?: number|null, until_year?: number|null }} metadata
 * @returns {boolean} Whether `until_year` is set and is not a year after `since_year`.
 */
const invalidUntilYear = ({ since_year, until_year }) => until_year !== undefined && until_year !== null
    && (!validYear(until_year) || (validYear(since_year) && until_year <= since_year));

/**
 * @param {Object} row
 * @returns {boolean} Whether a common row has no common.
 */
const lacksCommon = ({ liturgical_event: event, metadata }) => metadata.property === 'common'
    && [event.common ?? []].flat().filter(common => common !== '').length === 0;

/**
 * The years and value of a line the editor added or changed: what is invalid in them.
 *
 * @param {PropertyLine} line
 * @param {PropertyLine[]} lines
 * @returns {Object<string, string>}
 */
const editedLineErrors = (line, lines) => {
    const errors = {};
    if (lacksCommon(line.row)) {
        errors.value = 'Property common required';
    }
    if (!validYear(line.row.metadata.since_year)) {
        errors.since_year = 'Property since year invalid';
    }
    if (invalidUntilYear(line.row.metadata)) {
        errors.until_year = 'Property until year invalid';
    }
    if (errors.since_year === undefined && errors.until_year === undefined && overlapsAnother(line, lines)) {
        errors.overlap = 'Property change overlaps';
    }
    return errors;
};

/**
 * The reason and decree of a line: what is invalid in them. The API refuses a change of grade without
 * a reason, loaded or not, and a decree that names its authority alone (API #1256).
 *
 * @param {Object} row
 * @returns {Object<string, string>}
 */
const reasonAndDecreeErrors = ({ metadata }) => {
    const errors = {};
    if (metadata.property === 'grade' && (typeof metadata.reason !== 'string' || metadata.reason.trim() === '')) {
        errors.reason = 'Property reason required';
    }
    for (const [field, messageKey] of Object.entries(decreeErrors(metadata.decree))) {
        errors[`decree_${field}`] = messageKey;
    }
    return errors;
};

/**
 * What is invalid in a line, by field: `value`, `since_year`, `until_year`, `overlap`, `reason`,
 * `decree_authority`, `decree_protocol`, `decree_date`, and `title:<locale>` for a name line's title
 * in a locale. Only a line the editor added or changed has its value and years checked, so a loaded
 * line is saved as it was; but a name line needs a title in every selected locale, even untouched,
 * since a locale selected after the load has no name for it, and a grade line needs a reason.
 *
 * @param {PropertyLine} line
 * @param {PropertyLine[]} lines - All the lines, for the overlap check.
 * @param {string[]} locales - The selected locales.
 * @param {(locale: string, key: string) => (string|undefined)} namesFor - The names loaded for a celebration.
 * @returns {Object<string, string>} Message keys, by field; empty if the line is valid.
 */
export const propertyLineErrors = (line, lines, locales, namesFor) => {
    const errors = { ...(line.touched || line.added ? editedLineErrors(line, lines) : {}), ...reasonAndDecreeErrors(line.row) };
    if (line.row.metadata.property === 'name') {
        for (const locale of locales) {
            const title = lineTitle(line, locale, namesFor);
            if (typeof title !== 'string' || title.trim() === '') {
                errors[`title:${locale}`] = 'Property title required';
            }
        }
    }
    return errors;
};

/**
 * The saved `litcal` rows of the lines: copies of their rows, numbered from `firstRownum`, with
 * their reason trimmed and their decree as saved (none without an authority).
 *
 * @param {PropertyLine[]} lines
 * @param {number} firstRownum - The `form_rownum` of the first row.
 * @returns {Array<Object>}
 */
export const propertyPayloadRows = (lines, firstRownum) => lines.map(({ row }, index) => {
    const copy = structuredClone(row);
    copy.metadata.form_rownum = firstRownum + index;
    if (typeof copy.metadata.reason === 'string') {
        copy.metadata.reason = copy.metadata.reason.trim();
        if (copy.metadata.reason === '') {
            delete copy.metadata.reason;
        }
    }
    const decree = savedDecree(copy.metadata.decree);
    if (decree === undefined) {
        delete copy.metadata.decree;
    } else {
        copy.metadata.decree = decree;
    }
    return copy;
});

/**
 * The names a save sends for the lines' celebrations, by locale. The API replaces each locale's
 * file of names with the save's, so a name left out is deleted. For each celebration with lines,
 * in each locale: its name line's title; else the name loaded for it; else, for a celebration all
 * of whose lines were added in this session, the catalog's name. A celebration without lines gets
 * no name, and an empty name is never sent.
 *
 * @param {PropertyLine[]} lines
 * @param {Object<string, Object<string, string>>} namesByLocale - The loaded names, by locale and event key.
 * @param {string[]} locales - The locales of the save; each gets a map, empty if it must be.
 * @param {(locale: string, key: string) => (string|undefined)} catalogName - The catalog's name of a celebration.
 * @returns {Object<string, Object<string, string>>}
 */
export const propertySaveNames = (lines, namesByLocale, locales, catalogName) => {
    const loadedName = (locale, key) => namesByLocale[locale]?.[key];
    const keys = [...propertyKeys(lines)].map(key => {
        const keyLines = lines.filter(({ row }) => row.liturgical_event.event_key === key);
        return {
            key,
            nameLine:  keyLines.find(({ row }) => row.metadata.property === 'name'),
            addedOnly: keyLines.every(({ added }) => added)
        };
    });
    const nameIn = (locale, { key, nameLine, addedOnly }) => {
        const name = nameLine === undefined ? loadedName(locale, key) : lineTitle(nameLine, locale, loadedName);
        return (typeof name === 'string' && name !== '') || !addedOnly ? name : catalogName(locale, key);
    };
    return Object.fromEntries(locales.map(locale => [locale, Object.fromEntries(keys
        .map(entry => [entry.key, nameIn(locale, entry)])
        .filter(([, name]) => typeof name === 'string' && name !== ''))]));
};

/** The message keys of the properties a row can change. */
const PROPERTY_LABELS = { name: 'Name', grade: 'Grade', common: 'Common (or Proper)' };

/** The order of a celebration's lines in the editor; a property not listed comes after these. */
const PROPERTY_ORDER = ['grade', 'common', 'name'];

/**
 * The lines grouped by celebration, in the order each first appears, and within a celebration by
 * property: grade, common, name.
 *
 * @param {PropertyLine[]} lines
 * @returns {PropertyLine[]}
 */
const editorOrder = lines => {
    const keys = [...propertyKeys(lines)];
    const rank = ({ row }) => {
        const index = PROPERTY_ORDER.indexOf(row.metadata.property);
        return index === -1 ? PROPERTY_ORDER.length : index;
    };
    return keys.flatMap(key => lines
        .filter(({ row }) => row.liturgical_event.event_key === key)
        .map((line, index) => ({ line, index }))
        .sort((a, b) => rank(a.line) - rank(b.line) || a.index - b.index)
        .map(({ line }) => line));
};

/**
 * The id of the error under a field of the property editor.
 *
 * @param {string} lineId - The line's id.
 * @param {string} field - `value`, `since_year`, `until_year`, `overlap`, or `title:<locale>`.
 * @returns {string}
 */
export const propertyErrorId = (lineId, field) => `diocesanProperty-${lineId}-${field.replace(/[^A-Za-z0-9_-]/g, '-')}-error`;

/**
 * The editable list of a diocese's `setProperty` lines.
 *
 * The lines are grouped by celebration, each named on its first line only. Each line shows the
 * property it changes, a control for its value (a grade list, a list of commons, or a title per
 * locale), its years, its reason (a grade line), the decree it rests on, and a button to remove it.
 *
 * @param {PropertyLine[]} lines
 * @param {Object} options
 * @param {string[]} options.locales - The selected locales, current locale first.
 * @param {(eventKey: string) => string} options.eventName - A celebration's name in the current locale.
 * @param {Object} options.messages - The page's Messages; a missing message shows as its key.
 * @param {(selected: string[]) => string} options.commonOptionsHtml - The options of the commons, with these selected.
 * @param {(lineId: string) => (number|undefined)} [options.loadedValue] - The grade a grade line started with (loaded or added), kept on offer.
 * @param {(locale: string, key: string) => (string|undefined)} options.namesFor - The names loaded for a celebration.
 * @param {(locale: string) => string} [options.localeName] - A locale's name, for its title's label; its code by default.
 * @param {Set<string>} [options.unloadedLocales] - Selected locales whose names have not loaded (still loading, or
 *     failed): their titles are drawn disabled and empty, and are not checked.
 * @param {Set<string>} [options.namedElsewhere] - Celebrations whose name a save takes from another row of the
 *     diocese (a patron or a dated row): their name lines' titles are drawn disabled, with a note why, and not marked.
 * @param {(line: PropertyLine) => Object<string, string>} [options.rowErrors] - A line's errors, by field
 *     ({@link propertyLineErrors} by default, over the loaded locales).
 * @returns {string} The editor's HTML: heading, help, the table if there are lines, and the add button.
 */
export const propertyEditorHtml = (lines, {
    locales, eventName, messages, commonOptionsHtml, loadedValue = () => undefined, namesFor, localeName = locale => locale,
    unloadedLocales = new Set(), namedElsewhere = new Set(),
    rowErrors = line => propertyLineErrors(line, lines, locales.filter(locale => !unloadedLocales.has(locale)), namesFor)
}) => {
    const e = escapeHtml;
    const m = key => messages[key] ?? key;
    // The error shown under a field, and the attributes that mark the field invalid and point to it.
    const feedback = (line, errors, field) => errors[field] === undefined
        ? ''
        : `<div class="invalid-feedback" id="${propertyErrorId(line.id, field)}">${e(m(errors[field]))}</div>`;
    const invalid = (line, errors, field) => errors[field] === undefined
        ? { cls: '', aria: '' }
        : { cls: ' is-invalid', aria: ` aria-invalid="true" aria-describedby="${propertyErrorId(line.id, field)}"` };
    // The property a line changes, as its value and years are labelled: the celebration is named on its group's first line only.
    const propertyLabel = ({ row }) => (Object.hasOwn(PROPERTY_LABELS, row.metadata.property)
        ? m(PROPERTY_LABELS[row.metadata.property])
        : row.metadata.property);

    const gradeControl = (line, errors) => {
        const { grade } = line.row.liturgical_event;
        const grades = [...new Set([...PROPERTY_GRADES, grade, loadedValue(line.id)])].filter(Number.isInteger).sort((a, b) => a - b);
        const options = grades.map(g => `<option value="${e(g)}"${g === grade ? ' selected' : ''}>${e(messages.GradeNames?.[g] ?? String(g))}</option>`);
        const { cls, aria } = invalid(line, errors, 'value');
        return `<select class="form-select form-select-sm propertyField${cls}" data-field="value" aria-label="${e(propertyLabel(line))}"${aria}>`
            + `${options.join('')}</select>`
            + feedback(line, errors, 'value');
    };
    const commonControl = (line, errors) => {
        const selected = [line.row.liturgical_event.common ?? []].flat();
        const { cls, aria } = invalid(line, errors, 'value');
        return `<select multiple class="form-select form-select-sm propertyField${cls}" data-field="value" aria-label="${e(propertyLabel(line))}"${aria}>`
            + `${commonOptionsHtml(selected)}</select>`
            + feedback(line, errors, 'value');
    };
    // A title in a locale whose names have not loaded is unknown: none may be typed over it.
    const titleControl = (line, errors, locale) => {
        const field = `title:${locale}`;
        const { cls, aria } = invalid(line, errors, field);
        const unloaded = unloadedLocales.has(locale);
        const value = unloaded ? '' : lineTitle(line, locale, namesFor) ?? '';
        const attrs = unloaded ? ` disabled title="${e(m('Calendar not loaded in this language'))}"` : '';
        return '<div class="mb-1">'
            + `<input type="text" class="form-control form-control-sm propertyField${cls}" data-field="title" data-locale="${e(locale)}"`
            + ` aria-label="${e(m('Title in %1$s').replace('%1$s', () => localeName(locale)))}" value="${e(value)}"${attrs}${aria}>`
            + `${feedback(line, errors, field)}</div>`;
    };
    // A celebration named by another row of the diocese is saved with that row's name: its titles here cannot change it.
    const fixedTitleControl = (line, locale) => '<div class="mb-1">'
        + `<input type="text" class="form-control form-control-sm propertyField" data-field="title" data-locale="${e(locale)}"`
        + ` aria-label="${e(m('Title in %1$s').replace('%1$s', () => localeName(locale)))}"`
        + ` value="${e(lineTitle(line, locale, namesFor) ?? '')}" disabled title="${e(m('Property name kept elsewhere'))}"></div>`;
    const nameControl = (line, errors) => (namedElsewhere.has(line.row.liturgical_event.event_key)
        ? `${locales.map(locale => fixedTitleControl(line, locale)).join('')}<div class="form-text">${e(m('Property name kept elsewhere'))}</div>`
        : locales.map(locale => titleControl(line, errors, locale)).join(''));
    const valueControl = (line, errors) => {
        const controls = { grade: gradeControl, common: commonControl, name: nameControl };
        const { property } = line.row.metadata;
        return Object.hasOwn(controls, property)
            ? controls[property](line, errors)
            : e(line.row.liturgical_event[property] ?? '');
    };
    // An overlap is shown on since_year: it is the year to change, and it has no error of its own then.
    const sinceControl = (line, errors) => {
        const field = errors.since_year === undefined && errors.overlap !== undefined ? 'overlap' : 'since_year';
        const { cls, aria } = invalid(line, errors, field);
        return `<input type="number" class="form-control form-control-sm propertyField${cls}" data-field="since_year"`
            + ` aria-label="${e(`${propertyLabel(line)}, ${m('Since')}`)}" required min="1970" max="9999" step="1" value="${e(line.row.metadata.since_year ?? '')}"${aria}>`
            + feedback(line, errors, field);
    };
    const untilControl = (line, errors) => {
        const { cls, aria } = invalid(line, errors, 'until_year');
        return `<input type="number" class="form-control form-control-sm propertyField${cls}" data-field="until_year"`
            + ` aria-label="${e(`${propertyLabel(line)}, ${m('Until')}`)}" min="1970" max="9999" step="1" value="${e(line.row.metadata.until_year ?? '')}"${aria}>`
            + feedback(line, errors, 'until_year');
    };

    // A grade line says why it exists; another line keeps the reason it was loaded with, if any.
    const reasonControl = (line, errors) => {
        if (line.row.metadata.property !== 'grade') {
            return '';
        }
        const { cls, aria } = invalid(line, errors, 'reason');
        return `<input type="text" class="form-control form-control-sm propertyField${cls}" data-field="reason"`
            + ` aria-label="${e(`${propertyLabel(line)}, ${m('Row reason')}`)}" required value="${e(line.row.metadata.reason ?? '')}"${aria}>`
            + feedback(line, errors, 'reason');
    };
    // The decree's inputs, each in its own block so that each has its own error.
    const decreeControl = (line, errors) => {
        const decree = line.row.metadata.decree ?? {};
        const authority = (() => {
            const { cls, aria } = invalid(line, errors, 'decree_authority');
            const options = ['', ...DECREE_AUTHORITIES].map(value => `<option value="${e(value)}"${value === (decree.authority ?? '') ? ' selected' : ''}>`
                + `${e(value === '' ? m('No decree') : m(DECREE_AUTHORITY_LABELS[value]))}</option>`).join('');
            return `<div class="mb-1"><select class="form-select form-select-sm propertyField${cls}" data-field="decree_authority"`
                + ` aria-label="${e(`${propertyLabel(line)}, ${m('Decree authority')}`)}"${aria}>${options}</select>`
                + `${feedback(line, errors, 'decree_authority')}</div>`;
        })();
        const text = (field, label, pattern) => {
            const { cls, aria } = invalid(line, errors, field);
            return `<div class="mb-1"><input type="text" class="form-control form-control-sm propertyField${cls}" data-field="${field}"`
                + ` aria-label="${e(`${propertyLabel(line)}, ${m(label)}`)}" pattern="${e(pattern)}"`
                + ` value="${e(decree[field.replace(/^decree_/, '')] ?? '')}"${aria}>${feedback(line, errors, field)}</div>`;
        };
        return authority + text('decree_protocol', 'Decree protocol', DECREE_PROTOCOL_PATTERN) + text('decree_date', 'Decree date', DECREE_DATE_PATTERN);
    };

    let previousKey = null;
    const rows = editorOrder(lines).map(line => {
        const errors = rowErrors(line);
        const key = line.row.liturgical_event.event_key;
        const celebration = key === previousKey ? '' : eventName(key);
        previousKey = key;
        return `<tr data-line-id="${e(line.id)}" data-event-key="${e(key)}">`
            + `<td>${e(celebration)}</td>`
            + `<td>${e(propertyLabel(line))}</td>`
            + `<td>${valueControl(line, errors)}</td>`
            + `<td>${sinceControl(line, errors)}</td>`
            + `<td>${untilControl(line, errors)}</td>`
            + `<td>${reasonControl(line, errors)}</td>`
            + `<td>${decreeControl(line, errors)}</td>`
            + '<td><button type="button" class="btn btn-sm btn-outline-danger" data-property-action="remove"'
            + ` aria-label="${e(m('Remove property change (property)').replace(/%([12])\$s/g, (_, n) => (n === '1' ? eventName(key) : propertyLabel(line))))}">`
            + '&times;</button></td>'
            + '</tr>';
    }).join('');
    const table = lines.length === 0
        ? ''
        : '<div class="table-responsive"><table class="table table-sm align-middle">'
            + '<thead><tr>'
            + `<th scope="col">${e(m('Celebration'))}</th>`
            + `<th scope="col">${e(m('Diocesan property'))}</th>`
            + `<th scope="col">${e(m('Diocesan property value'))}</th>`
            + `<th scope="col">${e(m('Since'))}</th>`
            + `<th scope="col">${e(m('Until'))}</th>`
            + `<th scope="col">${e(m('Row reason'))}<i class="fas fa-info-circle ms-2" title="${e(m('Row reason info'))}"></i></th>`
            + `<th scope="col">${e(m('Decree'))}<i class="fas fa-info-circle ms-2" title="${e(m('Decree info'))}"></i></th>`
            + '<th scope="col"></th>'
            + `</tr></thead><tbody>${rows}</tbody></table></div>`;
    return `<h5 class="fw-bold text-primary">${e(m('Diocesan property changes'))}</h5>`
        + `<p class="small text-muted">${e(m('Diocesan property changes help'))}</p>`
        + table
        + '<button type="button" id="addDiocesanPropertyChange" class="btn btn-sm btn-primary" data-requires-auth="true"'
        + ' data-bs-toggle="modal" data-bs-target="#diocesanPropertyPrompt">'
        + `${e(m('Add a property change'))}</button>`;
};
