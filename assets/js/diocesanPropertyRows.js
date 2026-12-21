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
 *     fields the editor does not show (`url`, others) are kept as loaded.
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
        && validYear(other.row.metadata.since_year)
        && since < yearsOf(other.row)[1] && other.row.metadata.since_year < until);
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
 * What is invalid in a line, by field: `value`, `since_year`, `until_year`, `overlap`, and
 * `title:<locale>` for a name line's title in a locale. Only a line the editor added or changed is
 * checked, so a loaded line is saved as it was; but a name line needs a title in every selected
 * locale, even untouched, since a locale selected after the load has no name for it.
 *
 * @param {PropertyLine} line
 * @param {PropertyLine[]} lines - All the lines, for the overlap check.
 * @param {string[]} locales - The selected locales.
 * @param {(locale: string, key: string) => (string|undefined)} namesFor - The names loaded for a celebration.
 * @returns {Object<string, string>} Message keys, by field; empty if the line is valid.
 */
export const propertyLineErrors = (line, lines, locales, namesFor) => {
    const errors = line.touched || line.added ? editedLineErrors(line, lines) : {};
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
 * The saved `litcal` rows of the lines: copies of their rows, numbered from `firstRownum`.
 *
 * @param {PropertyLine[]} lines
 * @param {number} firstRownum - The `form_rownum` of the first row.
 * @returns {Array<Object>}
 */
export const propertyPayloadRows = (lines, firstRownum) => lines.map(({ row }, index) => {
    const copy = structuredClone(row);
    copy.metadata.form_rownum = firstRownum + index;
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

/**
 * What a row changes its property to, as text.
 *
 * @param {Object} row
 * @param {(eventKey: string) => string} eventName
 * @param {Object} messages
 * @param {(common: string) => (string|undefined)} commonLabel
 * @returns {string}
 */
const propertyValue = (row, eventName, messages, commonLabel) => {
    const { liturgical_event: event, metadata } = row;
    const values = {
        grade:  () => messages.GradeNames?.[event.grade] ?? String(event.grade ?? ''),
        common: () => [event.common ?? ''].flat().map(common => commonLabel(common) ?? common).join(', '),
        name:   () => eventName(event.event_key) || '—'
    };
    return Object.hasOwn(values, metadata.property) ? values[metadata.property]() : String(event[metadata.property] ?? '');
};

/**
 * The read-only table of a diocese's `setProperty` rows: for each, the celebration, the property
 * it changes, the value it gives it, and its years.
 *
 * @param {Array<Object>} state
 * @param {Object} options
 * @param {(eventKey: string) => string} options.eventName - A celebration's name in the current locale.
 * @param {Object} options.messages - The page's Messages.
 * @param {(common: string) => (string|undefined)} [options.commonLabel] - A common's label in the
 *   interface's language; a common without one is shown as it is.
 * @returns {string} The table's HTML, with its heading and note; empty without rows.
 */
export const propertyRowsHtml = (state, { eventName, messages, commonLabel = common => common }) => {
    if (state.length === 0) {
        return '';
    }
    const e = escapeHtml;
    const rows = state.map(row => {
        const { liturgical_event: event, metadata } = row;
        const property = messages[PROPERTY_LABELS[metadata.property]] ?? metadata.property;
        return `<tr data-event-key="${e(event.event_key)}">`
            + `<td>${e(eventName(event.event_key))}</td>`
            + `<td>${e(property)}</td>`
            + `<td>${e(propertyValue(row, eventName, messages, commonLabel))}</td>`
            + `<td>${e(metadata.since_year ?? '')}</td>`
            + `<td>${e(metadata.until_year ?? '')}</td>`
            + '</tr>';
    }).join('');
    return `<h5 class="fw-bold text-primary">${e(messages['Diocesan property changes'])}</h5>`
        + `<p class="small text-muted">${e(messages['Diocesan property changes read-only'])}</p>`
        + '<div class="table-responsive"><table class="table table-sm align-middle">'
        + '<thead><tr>'
        + `<th scope="col">${e(messages.Celebration)}</th>`
        + `<th scope="col">${e(messages['Diocesan property'])}</th>`
        + `<th scope="col">${e(messages['Diocesan property value'])}</th>`
        + `<th scope="col">${e(messages.Since)}</th>`
        + `<th scope="col">${e(messages.Until)}</th>`
        + `</tr></thead><tbody>${rows}</tbody></table></div>`;
};
