/**
 * A calendar row's `metadata.reason` and `metadata.decree` (API #1256), and a move's `metadata.makes_room_for` (API
 * #1312), as a national or wider region row's form gives them. The form has a reason field on a `makePatron` row, a change of grade and a `moveEvent`, and decree
 * inputs (authority, protocol, date) on every row: what it types wins. The rest is kept for the form row between a
 * load and a save: the reason of a row without a reason field, and the decree's fields that have no input.
 */

import { DECREE_INPUT_FIELDS, decreeErrors, reasonRequired, savedDecree } from './rowDecree.js';

/** @type {WeakMap<HTMLElement, {eventKey: string, reason: (string|undefined), decree: (Object|undefined), makesRoomFor: (string|undefined)}>} */
const loadedMetadata = new WeakMap();

/** The class of each decree input of a form row, by the decree field it gives. */
const DECREE_INPUT_CLASSES = Object.freeze({
    authority: '.litEventDecreeAuthority',
    protocol:  '.litEventDecreeProtocol',
    date:      '.litEventDecreeDate'
});

/**
 * Keep the reason and decree a row was loaded with, and the event_key they belong to.
 *
 * @param {HTMLElement} controlsRow - The form row element
 * @param {Object} el - The litcal element with liturgical_event and metadata
 */
export const rememberRowMetadata = (controlsRow, el) => {
    const { reason, decree, makes_room_for: makesRoomFor } = el.metadata;
    loadedMetadata.set(controlsRow, { eventKey: el.liturgical_event.event_key, reason, decree, makesRoomFor });
};

/**
 * What a row was loaded with, while it still names the same event.
 *
 * @param {HTMLElement} row
 * @returns {{reason: (string|undefined), decree: (Object|undefined), makesRoomFor: (string|undefined)}|undefined}
 */
const loadedFor = row => {
    const loaded = loadedMetadata.get(row);
    return loaded !== undefined && loaded.eventKey === row.querySelector('.litEventEventKey')?.value ? loaded : undefined;
};

/**
 * The decree a form row's inputs give, over the loaded decree's fields that have no input; null for a row without
 * decree inputs.
 *
 * @param {HTMLElement} row
 * @returns {Object|null}
 */
const decreeDraft = row => {
    if (row.querySelector(DECREE_INPUT_CLASSES.authority) === null) {
        return null;
    }
    const draft = { ...(loadedFor(row)?.decree ?? {}) };
    for (const field of DECREE_INPUT_FIELDS) {
        draft[field] = row.querySelector(DECREE_INPUT_CLASSES[field])?.value ?? '';
    }
    return draft;
};

/**
 * Put a row's reason and decree on the metadata about to be saved. The row's reason field, and its decree inputs,
 * win; a row without a reason field keeps the reason it was loaded with, while it still names the same event. The
 * reason and the missal are left out when empty: a `moveEvent` may rest on a decree alone. A decree without an
 * authority is no decree.
 *
 * @param {HTMLElement} row - The form row element
 * @param {Object} metadata - The row's metadata as read from the form, changed in place
 */
export const saveRowMetadata = (row, metadata) => {
    const loaded = loadedFor(row);
    const reasonInput = row.querySelector('.litEventReason');
    if (reasonInput !== null) {
        metadata.reason = reasonInput.value.trim();
    } else if (loaded?.reason !== undefined && false === Object.hasOwn(metadata, 'reason')) {
        metadata.reason = loaded.reason;
    }

    const draft = decreeDraft(row);
    const decree = draft === null ? loaded?.decree : savedDecree(draft);
    if (decree !== undefined) {
        metadata.decree = decree;
    } else {
        delete metadata.decree;
    }

    // The key of the celebration a move makes room for (API #1312): its field wins, as the reason's does.
    const makesRoomForInput = row.querySelector('.litEventMakesRoomFor');
    if (makesRoomForInput !== null) {
        metadata.makes_room_for = makesRoomForInput.value.trim();
    } else if (loaded?.makesRoomFor !== undefined && false === Object.hasOwn(metadata, 'makes_room_for')) {
        metadata.makes_room_for = loaded.makesRoomFor;
    }

    for (const field of ['missal', 'reason', 'makes_room_for']) {
        if (metadata[field] === '') {
            delete metadata[field];
        }
    }
};

/**
 * What stops a form row from being saved, checked before any request: a decree with an authority and nothing else,
 * or a protocol that starts with "Prot"; a move with neither missal nor decree; a missing reason.
 *
 * @param {HTMLElement} row - The form row element, with `data-action` (and `data-prop` for a `setProperty` row)
 * @returns {{field: string, message: string}|null} The field at fault (`authority`, `protocol`, `date`, `missal` or
 *     `reason`) and the message key; null when the row can be saved.
 */
export const formRowProblem = row => {
    const { action, prop } = row.dataset;
    const draft = decreeDraft(row);
    const [decreeProblem] = Object.entries(decreeErrors(draft ?? undefined));
    if (decreeProblem !== undefined) {
        // The reference may have been a field without an input, kept for the celebration the row was loaded with.
        const loaded = loadedMetadata.get(row);
        const stale = decreeProblem[1] === 'Decree reference required'
            && loaded !== undefined && loadedFor(row) === undefined
            && ['url', 'register_id', 'decree_id'].some(field => loaded.decree?.[field] !== undefined);
        return { field: decreeProblem[0], message: stale ? 'Decree reference of another celebration' : decreeProblem[1] };
    }
    const reasonInput = row.querySelector('.litEventReason');
    if (reasonRequired(action, prop) && reasonInput !== null && reasonInput.value.trim() === '') {
        return { field: 'reason', message: 'Reason required' };
    }
    const decree = draft === null ? loadedFor(row)?.decree : savedDecree(draft);
    const missal = row.querySelector('.litEventMissal')?.value ?? '';
    if (action === 'moveEvent' && missal === '' && decree === undefined) {
        return { field: 'missal', message: 'Move missal or decree required' };
    }
    return null;
};
