/**
 * A national calendar's `makePatron` row (API #1112), and a `setProperty` row that renames an event (API #1333), may
 * give a `name_key`: the i18n key of its name, when it is not the event_key. The editor's form has no control for it,
 * so these keep it on the form row between a load and a save.
 */

/**
 * Whether a row of this action (and, for `setProperty`, this property) may name itself by a `name_key`.
 *
 * @param {string} action - The row's action
 * @param {string} [property] - The property a `setProperty` row changes
 * @returns {boolean}
 */
const carriesNameKey = (action, property) => action === 'makePatron' || (action === 'setProperty' && property === 'name');

/**
 * Keep a `makePatron` or renaming `setProperty` row's `name_key`, the i18n key of its name when it is not the event_key, on the row.
 *
 * The form has no control for it, so without this a load and save would drop it: the row would then be named
 * by its event_key, and two rows for one event (Italy's St Catherine of Siena, without the Doctor title until
 * 1970 and with it from 1971) would both get the second row's name. The event_key it belongs to is kept too,
 * so a row whose event is changed in the form no longer claims the old event's name.
 *
 * @param {HTMLElement} controlsRow - The form row element
 * @param {Object} el - The litcal element with liturgical_event and metadata
 */
export const rememberNameKey = (controlsRow, el) => {
    const { name_key: nameKey, event_key: eventKey } = el.liturgical_event;
    if (carriesNameKey(el.metadata.action, el.metadata.property) && typeof nameKey === 'string' && nameKey !== '') {
        controlsRow.dataset.nameKey = nameKey;
        controlsRow.dataset.nameKeyFor = eventKey;
    }
};

/**
 * The i18n key of a form row's name: its kept `name_key` while the row still names the same event,
 * else the event_key.
 *
 * @param {HTMLElement} row - The form row element
 * @param {string} eventKey - The row's current event_key
 * @returns {string} The key under which the row's name is read and saved
 */
export const rowNameKey = (row, eventKey) => (
    row.dataset.nameKey && row.dataset.nameKeyFor === eventKey ? row.dataset.nameKey : eventKey
);

/**
 * Put a `makePatron` or renaming `setProperty` row's kept `name_key` on the liturgical_event about to be saved, while
 * the row still names the event the key was kept for. Other rows, and a row whose event was changed, are left without
 * one.
 *
 * @param {HTMLElement} row - The form row element
 * @param {string} action - The row's action (only 'makePatron' and renaming 'setProperty' rows carry a name_key)
 * @param {Object} liturgicalEvent - The liturgical_event being built for the payload
 * @param {string} [property] - The property a 'setProperty' row changes
 */
export const saveNameKey = (row, action, liturgicalEvent, property) => {
    if (false === carriesNameKey(action, property)) {
        return;
    }
    const eventKey = row.querySelector('.litEventEventKey')?.value ?? '';
    const nameKey = rowNameKey(row, eventKey);
    if (nameKey !== '' && nameKey !== eventKey) {
        liturgicalEvent.name_key = nameKey;
    }
};
