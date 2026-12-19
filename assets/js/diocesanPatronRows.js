/**
 * The patron rows of a diocesan calendar (issue #702).
 *
 * A diocesan `makePatron` row makes a celebration the calendar already has a patron of the
 * diocese, at a grade of its own. It has no date, and a name only when the diocese gives the
 * celebration a title of its own: the API asks no name of it, and merges one into the row only
 * where the diocese's translation file has its key.
 *
 * The dated forms of the diocesan editor cannot show such a row, so the editor lists these rows
 * apart, read-only, and saves them back exactly as it loaded them: the same rows, and in every
 * locale the same own titles, never a title made up from an empty name field.
 *
 * @module diocesanPatronRows
 */

import { escapeHtml } from './escapeHtml.js';

/**
 * Whether a `litcal` row of a diocesan calendar is a patron row.
 *
 * @param {{ metadata?: { action?: string } }} entry - A row of `litcal`.
 * @returns {boolean}
 */
export const isPatronRow = entry => entry?.metadata?.action === 'makePatron';

/**
 * The own titles of the patron rows that carry one, by event key.
 *
 * @param {Array<{ liturgical_event: { event_key: string, name?: string } }>} patronRows
 * @returns {Object<string, string>}
 */
export const ownTitlesOf = patronRows => Object.fromEntries(
    patronRows
        .filter(({ liturgical_event }) => typeof liturgical_event.name === 'string' && liturgical_event.name !== '')
        .map(({ liturgical_event }) => [liturgical_event.event_key, liturgical_event.name])
);

/**
 * Adds the patron rows' own titles to a save's `i18n`, locale by locale.
 *
 * The API replaces each locale's translation file with the save's `i18n`, so a title left out
 * here would be deleted. A row without a title in a locale gets no key there, which the API
 * accepts for a patron row: the celebration then keeps the name it has. Every locale in `locales`
 * gets a map, empty if it must be.
 *
 * @param {Object<string, Object<string, string>>} i18n - The save's `i18n`, changed in place.
 * @param {Array<{ liturgical_event: { event_key: string } }>} patronRows
 * @param {string[]} locales - The locales the calendar announces.
 * @param {(locale: string) => (Object<string, string>|undefined)} titlesFor - The known titles of a locale.
 * @returns {Object<string, Object<string, string>>} The same `i18n`.
 */
export const addPatronTitles = (i18n, patronRows, locales, titlesFor) => {
    for (const locale of locales) {
        // Every announced locale gets its map, even an empty one: the API refuses an `i18n` whose
        // locales differ from `metadata.locales`, and a calendar of patron rows alone has no other
        // rows to create the map.
        i18n[locale] ??= {};
        const titles = titlesFor(locale) ?? {};
        for (const { liturgical_event: { event_key } } of patronRows) {
            const title = titles[event_key];
            if (typeof title === 'string' && title !== '') {
                i18n[locale][event_key] = title;
            }
        }
    }
    return i18n;
};

/**
 * The read-only list of a diocese's patron rows.
 *
 * Each row shows the diocese's own title for the celebration if it has one, otherwise the name
 * the celebration has in the catalog, otherwise its event key.
 *
 * @param {Array<{ liturgical_event: { event_key: string, grade: number }, metadata: { since_year: number, until_year?: number } }>} patronRows
 * @param {Object} options
 * @param {Object<string, string>} options.titles - The own titles, by event key.
 * @param {(eventKey: string) => (string|undefined)} options.catalogName - The catalog's name of a celebration.
 * @param {Object} options.messages - The page's Messages.
 * @returns {string} The list's HTML, or an empty string without patron rows.
 */
export const patronCelebrationsHtml = (patronRows, { titles, catalogName, messages }) => {
    if (patronRows.length === 0) {
        return '';
    }
    const rows = patronRows.map(({ liturgical_event: { event_key, grade }, metadata }) => {
        const name = titles[event_key] ?? catalogName(event_key) ?? event_key;
        const gradeName = messages.GradeNames?.[grade] ?? String(grade);
        const until = metadata.until_year ?? '';
        return `<tr data-event-key="${escapeHtml(event_key)}">`
            + `<td>${escapeHtml(name)}</td>`
            + `<td>${escapeHtml(gradeName)}</td>`
            + `<td>${escapeHtml(metadata.since_year)}</td>`
            + `<td>${escapeHtml(until)}</td>`
            + '</tr>';
    }).join('');
    return `<h5 class="fw-bold text-primary">${escapeHtml(messages['Patronal celebrations'])}</h5>`
        + `<p class="small text-muted">${escapeHtml(messages['Patronal celebrations help'])}</p>`
        + '<div class="table-responsive"><table class="table table-sm align-middle">'
        + '<thead><tr>'
        + `<th scope="col">${escapeHtml(messages.Name)}</th>`
        + `<th scope="col">${escapeHtml(messages.Grade)}</th>`
        + `<th scope="col">${escapeHtml(messages.Since)}</th>`
        + `<th scope="col">${escapeHtml(messages.Until)}</th>`
        + `</tr></thead><tbody>${rows}</tbody></table></div>`;
};
