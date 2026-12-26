/**
 * The decree a calendar row rests on, `metadata.decree` (schema `RowDecree`, API #1256), and the rows that must say
 * why they exist in `metadata.reason`.
 *
 * The editors show three inputs for a decree: its authority, its protocol number and its date. A row loaded with a
 * decree keeps the fields that have no input (`url`, `register_id`, `decree_id`) in its draft, so a save hands them
 * back. A draft without an authority is no decree.
 *
 * @module rowDecree
 */

/** The authorities a decree may come from, as the schema names them. */
export const DECREE_AUTHORITIES = Object.freeze(['dicastery', 'bishops_conference', 'local_ordinary']);

/** The message key of each authority's label. */
export const DECREE_AUTHORITY_LABELS = Object.freeze({
    dicastery:          'Decree authority dicastery',
    bishops_conference: 'Decree authority bishops_conference',
    local_ordinary:     'Decree authority local_ordinary'
});

/** The fields of a decree the editors have an input for. */
export const DECREE_INPUT_FIELDS = Object.freeze(['authority', 'protocol', 'date']);

/** The fields of a decree that, beside its authority, say where to find it. */
const DECREE_REFERENCES = Object.freeze(['protocol', 'date', 'url', 'register_id', 'decree_id']);

/** A decree's date: YYYY, YYYY-MM or YYYY-MM-DD. */
const DATE_FORMAT = '[0-9]{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12][0-9]|3[01]))?)?';

/**
 * A decree's date, as an HTML `pattern` (anchored by the browser). The spaces around it, or spaces only, are allowed,
 * since the save trims them (and leaves out a field that is then empty): the browser's check and decreeErrors() then
 * take the same values. Whether the day is in its month, the pattern cannot say: decreeErrors() checks it.
 */
export const DECREE_DATE_PATTERN = `\\s*(${DATE_FORMAT})?\\s*`;

/**
 * A decree's protocol, as an HTML `pattern`: the bare number, without the "Prot. N." before it. Spaces around it, or
 * spaces only, are allowed, since the save trims them (and leaves out a field that is then empty).
 */
export const DECREE_PROTOCOL_PATTERN = '\\s*((?![Pp][Rr][Oo][Tt]\\b)\\S.*)?';

const DATE = new RegExp(`^${DATE_FORMAT}$`);

/**
 * @param {string} date - A date that matches DATE_FORMAT
 * @returns {boolean} Whether its day, if it has one, is a day of its month.
 */
const isCalendarDate = date => {
    const [year, month, day] = date.split('-').map(Number);
    if (day === undefined) {
        return true;
    }
    const value = new Date(Date.UTC(year, month - 1, day));
    return value.getUTCMonth() === month - 1 && value.getUTCDate() === day;
};
const PROTOCOL = /^(?![Pp][Rr][Oo][Tt]\b)\S/;

/**
 * @param {unknown} value
 * @returns {string} The value trimmed, or empty if it is not a string.
 */
const text = value => (typeof value === 'string' ? value.trim() : '');

/**
 * The decree a row saves from its draft: none without an authority; otherwise the draft with its text trimmed and
 * its empty fields left out.
 *
 * @param {Object|undefined} draft
 * @returns {Object|undefined}
 */
export const savedDecree = draft => {
    if (text(draft?.authority) === '') {
        return undefined;
    }
    return Object.fromEntries(Object.entries(draft)
        .map(([field, value]) => [field, typeof value === 'string' ? value.trim() : value])
        .filter(([, value]) => value !== '' && value !== undefined && value !== null));
};

/**
 * What is wrong in a decree draft, by field (`authority`, `protocol`, `date`), as message keys.
 *
 * @param {Object|undefined} draft
 * @returns {Object<string, string>} Empty when the draft is a valid decree, or no decree at all.
 */
export const decreeErrors = draft => {
    const errors = {};
    const decree = savedDecree(draft);
    if (decree === undefined) {
        if (DECREE_INPUT_FIELDS.some(field => text(draft?.[field]) !== '')) {
            errors.authority = 'Decree authority required';
        }
        return errors;
    }
    if (!DECREE_REFERENCES.some(field => Object.hasOwn(decree, field))) {
        errors.authority = 'Decree reference required';
    }
    if (Object.hasOwn(decree, 'protocol') && !PROTOCOL.test(decree.protocol)) {
        errors.protocol = 'Decree protocol invalid';
    }
    if (Object.hasOwn(decree, 'date') && !(DATE.test(decree.date) && isCalendarDate(decree.date))) {
        errors.date = 'Decree date invalid';
    }
    return errors;
};

/**
 * A copy of a decree draft with one input changed.
 *
 * @param {Object|undefined} draft
 * @param {string} field - `decree_authority`, `decree_protocol` or `decree_date`, as the editors name their inputs.
 * @param {string} value
 * @returns {Object}
 */
export const withDecreeField = (draft, field, value) => ({ ...(draft ?? {}), [field.replace(/^decree_/, '')]: value });

/**
 * Whether a row must give a `reason`: a patronage, a change of grade, and a move (where the reason is the
 * celebration the move makes room for).
 *
 * @param {string} action
 * @param {string} [property] - The property a `setProperty` row changes.
 * @returns {boolean}
 */
export const reasonRequired = (action, property) => action === 'makePatron'
    || action === 'moveEvent'
    || (action === 'setProperty' && property === 'grade');
