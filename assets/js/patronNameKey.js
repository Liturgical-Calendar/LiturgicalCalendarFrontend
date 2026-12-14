/**
 * A national calendar's `makePatron` row may give a `name_key`: the i18n key of its name, when it is not the
 * event_key (API #1112). The editor's form has no control for it, so these keep it on the form row between a load
 * and a save.
 */

/**
 * Keep a `makePatron` row's `name_key`, the i18n key of its name when it is not the event_key, on the row.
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
    if (el.metadata.action === 'makePatron' && typeof nameKey === 'string' && nameKey !== '') {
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
 * Put a `makePatron` row's kept `name_key` on the liturgical_event about to be saved, while the row still names
 * the event the key was kept for. Other rows, and a row whose event was changed, are left without one.
 *
 * @param {HTMLElement} row - The form row element
 * @param {string} action - The row's action (only 'makePatron' rows carry a name_key)
 * @param {Object} liturgicalEvent - The liturgical_event being built for the payload
 */
export const saveNameKey = (row, action, liturgicalEvent) => {
    if (action !== 'makePatron') {
        return;
    }
    const eventKey = row.querySelector('.litEventEventKey')?.value ?? '';
    const nameKey = rowNameKey(row, eventKey);
    if (nameKey !== '' && nameKey !== eventKey) {
        liturgicalEvent.name_key = nameKey;
    }
};
