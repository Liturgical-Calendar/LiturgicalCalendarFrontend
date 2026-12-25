/**
 * A calendar row's `metadata.reason` and `metadata.decree` (API #1256): a national or wider region row's form has
 * no control for the decree, and one for the reason only on a `moveEvent`, so these keep them for the form row
 * between a load and a save.
 */

/** @type {WeakMap<HTMLElement, {eventKey: string, reason: (string|undefined), decree: (Object|undefined)}>} */
const loadedMetadata = new WeakMap();

/**
 * Keep the reason and decree a row was loaded with, and the event_key they belong to.
 *
 * @param {HTMLElement} controlsRow - The form row element
 * @param {Object} el - The litcal element with liturgical_event and metadata
 */
export const rememberRowMetadata = (controlsRow, el) => {
    const { reason, decree } = el.metadata;
    loadedMetadata.set(controlsRow, { eventKey: el.liturgical_event.event_key, reason, decree });
};

/**
 * Put a row's kept reason and decree on the metadata about to be saved, while the row still names the same event.
 * A reason the metadata already has comes from the row's own field (`moveEvent`), which wins. That field, and the
 * missal list, are left out when empty: a `moveEvent` may rest on a decree alone.
 *
 * @param {HTMLElement} row - The form row element
 * @param {Object} metadata - The row's metadata as read from the form, changed in place
 */
export const saveRowMetadata = (row, metadata) => {
    const loaded = loadedMetadata.get(row);
    if (loaded !== undefined && loaded.eventKey === row.querySelector('.litEventEventKey')?.value) {
        if (loaded.reason !== undefined && false === Object.hasOwn(metadata, 'reason')) {
            metadata.reason = loaded.reason;
        }
        if (loaded.decree !== undefined) {
            metadata.decree = loaded.decree;
        }
    }
    for (const field of ['missal', 'reason']) {
        if (metadata[field] === '') {
            delete metadata[field];
        }
    }
};
