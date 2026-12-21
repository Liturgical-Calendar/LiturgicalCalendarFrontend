/**
 * The `setProperty` rows of a diocesan calendar.
 *
 * A diocesan `setProperty` row changes one property (its grade, its common or its name) of a
 * celebration the calendar already has. The diocesan form cannot edit such a row yet, and its dated
 * forms cannot hold it (it has no date), so the form lists these rows read-only and a save sends
 * them back as they were loaded, with the names of their celebrations in every locale: the API
 * replaces each locale's file of names with the save's, so a name left out would be lost.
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
 * The state of a diocese's `setProperty` rows, from the rows of a load: copies of them, in load
 * order, without the name the API merged into them, which belongs to the locale of the load.
 *
 * @param {Array<Object>} litcal - The loaded calendar's rows.
 * @returns {Array<Object>}
 */
export const propertyStateFromLoad = litcal => litcal.filter(isPropertyRow).map(row => {
    const copy = structuredClone(row);
    delete copy.liturgical_event.name;
    return copy;
});

/**
 * The saved `litcal` rows of the state: copies of the loaded rows, numbered from `firstRownum`.
 *
 * @param {Array<Object>} state
 * @param {number} firstRownum - The `form_rownum` of the first row.
 * @returns {Array<Object>}
 */
export const propertyPayloadRows = (state, firstRownum) => state.map((row, index) => {
    const copy = structuredClone(row);
    copy.metadata.form_rownum = firstRownum + index;
    return copy;
});

/**
 * The names of the rows' celebrations, by locale: of each locale's names, those of the rows'
 * celebrations, where the locale has a name for them.
 *
 * @param {Array<Object>} state
 * @param {Object<string, Object<string, string>>} namesByLocale - The known names, by locale and event key.
 * @returns {Object<string, Object<string, string>>}
 */
export const propertyNames = (state, namesByLocale) => {
    const keys = new Set(state.map(row => row.liturgical_event.event_key));
    return Object.fromEntries(Object.entries(namesByLocale).map(([locale, names]) => [
        locale,
        Object.fromEntries(Object.entries(names ?? {}).filter(([key, name]) => keys.has(key) && typeof name === 'string' && name !== ''))
    ]));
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
