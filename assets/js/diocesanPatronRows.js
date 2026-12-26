/**
 * The patron rows of a diocesan calendar (issue #702).
 *
 * A diocesan `makePatron` row makes a celebration the calendar already has a patron of the
 * diocese, at a grade of its own. It has no date, and a name only when the diocese gives the
 * celebration a title of its own: the API asks no name of it, and merges one into the row only
 * where the diocese's translation file has its key.
 *
 * The dated forms of the diocesan editor cannot show such a row, so the editor lists these rows
 * apart and edits them as a state of {@link PatronRow}s: the functions here are pure, return new
 * arrays and rows, and build the saved rows and titles from the state, never a title made up
 * from an empty name field.
 *
 * @module diocesanPatronRows
 */

import { escapeHtml } from './escapeHtml.js';
import { DECREE_AUTHORITIES, DECREE_AUTHORITY_LABELS, DECREE_DATE_PATTERN, DECREE_PROTOCOL_PATTERN, decreeErrors, savedDecree } from './rowDecree.js';

/**
 * Whether a `litcal` row of a diocesan calendar is a patron row.
 *
 * @param {{ metadata?: { action?: string } }} entry - A row of `litcal`.
 * @returns {boolean}
 */
export const isPatronRow = entry => entry?.metadata?.action === 'makePatron';

/**
 * @typedef {Object} PatronRow
 * @property {string} event_key
 * @property {number} grade
 * @property {number|null} since_year
 * @property {number|null} until_year
 * @property {string} [url]
 * @property {string} [reason] - Why the row exists, required by the API (#1256).
 * @property {Object} [decree] - The decree the row rests on, as a draft (see rowDecree.js): its authority, protocol
 *     and date have inputs, its other fields are kept as loaded; without an authority it is no decree.
 * @property {Object<string, string>} titles - Only the locales whose title is known from the load or typed;
 *     a locale absent from it falls back to the cache.
 */

/**
 * The editor state of a diocese's patron rows, from the rows of a load.
 *
 * @param {Array<Object>} patronRows - The `makePatron` rows of `litcal`.
 * @param {string} currentLocale - The locale the rows were loaded in.
 * @returns {PatronRow[]}
 */
export const patronStateFromLoad = (patronRows, currentLocale) => patronRows.map(({ liturgical_event, metadata }) => {
    const row = {
        event_key:  liturgical_event.event_key,
        grade:      liturgical_event.grade,
        since_year: metadata.since_year ?? null,
        until_year: metadata.until_year ?? null,
        titles:     typeof liturgical_event.name === 'string' && liturgical_event.name !== ''
            ? { [currentLocale]: liturgical_event.name }
            : {}
    };
    for (const property of ['url', 'reason', 'decree']) {
        if (metadata[property] !== undefined) {
            row[property] = metadata[property];
        }
    }
    return row;
});

/**
 * A row's title in a locale: the typed or loaded one if the key is present (even empty), else the cache's.
 *
 * @param {PatronRow} row
 * @param {string} locale
 * @param {Object<string, string>|undefined} cached - The known titles of the locale, by event key.
 * @returns {string}
 */
export const titleOf = (row, locale, cached) => Object.hasOwn(row.titles, locale)
    ? row.titles[locale]
    : (cached?.[row.event_key] ?? '');

/**
 * The grades a patron row is offered: memorial (a secondary patron), feast (the principal patron
 * of a diocese) and solemnity (the principal patron of a place), as the Table of Liturgical Days
 * gives them. A row loaded at another grade keeps it as one more choice.
 * @type {number[]}
 */
export const PATRON_GRADES = [3, 4, 6];

/** The id of the guidance on those grades, which each grade list is described by. */
export const PATRON_GRADE_GUIDANCE_ID = 'diocesanPatronGradeGuidance';

/**
 * @param {number} grade
 * @returns {number} The grade within 3..6: raised to memorial if lower, lowered to solemnity if higher.
 */
export const clampGrade = grade => Math.min(6, Math.max(3, grade));

/**
 * @param {PatronRow[]} state
 * @param {{ event_key: string, grade: number, year: number }} added
 * @returns {PatronRow[]} A new state; `state` itself if the key is already in it.
 */
export const addPatron = (state, { event_key, grade, year }) => state.some(row => row.event_key === event_key)
    ? state
    : [...state, { event_key, grade: clampGrade(grade), since_year: year, until_year: null, titles: {} }];

/**
 * @param {PatronRow[]} state
 * @param {string} eventKey
 * @param {Partial<PatronRow>} changes - `titles` merges into the row's titles.
 * @returns {PatronRow[]}
 */
export const updatePatron = (state, eventKey, changes) => state.map(row => row.event_key === eventKey
    ? { ...row, ...changes, titles: { ...row.titles, ...(changes.titles ?? {}) } }
    : row);

/**
 * @param {PatronRow[]} state
 * @param {string} eventKey
 * @returns {PatronRow[]}
 */
export const removePatron = (state, eventKey) => state.filter(row => row.event_key !== eventKey);

/**
 * @param {PatronRow} row
 * @returns {{ since_year?: string, until_year?: string, reason?: string, decree_authority?: string, decree_protocol?: string,
 *     decree_date?: string }} Message keys of what is invalid.
 */
export const patronRowErrors = row => {
    const errors = {};
    if (typeof row.reason !== 'string' || row.reason.trim() === '') {
        errors.reason = 'Patron reason required';
    }
    for (const [field, messageKey] of Object.entries(decreeErrors(row.decree))) {
        errors[`decree_${field}`] = messageKey;
    }
    const validYear = y => Number.isInteger(y) && y >= 1970 && y <= 9999;
    if (!validYear(row.since_year)) {
        errors.since_year = 'Patron since year invalid';
    }
    if (row.until_year !== null && row.until_year !== undefined
        && (!validYear(row.until_year) || (validYear(row.since_year) && row.until_year <= row.since_year))) {
        errors.until_year = 'Patron until year invalid';
    }
    return errors;
};

/**
 * The saved `litcal` rows of the state.
 *
 * @param {PatronRow[]} state
 * @returns {Array<Object>}
 */
export const patronPayloadRows = state => state.map((row, index) => {
    const metadata = { action: 'makePatron', since_year: row.since_year, form_rownum: index };
    if (row.until_year !== null && row.until_year !== undefined) {
        metadata.until_year = row.until_year;
    }
    if (row.url !== undefined) {
        metadata.url = row.url;
    }
    if (typeof row.reason === 'string' && row.reason.trim() !== '') {
        metadata.reason = row.reason.trim();
    }
    const decree = savedDecree(row.decree);
    if (decree !== undefined) {
        metadata.decree = decree;
    }
    return { liturgical_event: { event_key: row.event_key, grade: row.grade }, metadata };
});

/**
 * The catalog's celebrations that may still be made patron.
 *
 * @param {Array<{ event_key: string, name: string }>} catalog
 * @param {Set<string>} excludedKeys
 * @returns {Array<{ event_key: string, name: string }>}
 */
export const patronCandidates = (catalog, excludedKeys) => catalog.filter(({ event_key }) => !excludedKeys.has(event_key));

/**
 * Adds the patron rows' titles to a save's `i18n`, locale by locale.
 *
 * The API replaces each locale's translation file with the save's `i18n`, so a title left out
 * here would be deleted. A row without a title in a locale gets no key there, which the API
 * accepts for a patron row. Every locale in `locales` gets a map, empty if it must be.
 *
 * @param {Object<string, Object<string, string>>} i18n - The save's `i18n`, changed in place.
 * @param {PatronRow[]} state
 * @param {string[]} locales - The locales the calendar announces.
 * @param {(locale: string) => (Object<string, string>|undefined)} cachedFor - The cached titles of a locale.
 * @returns {Object<string, Object<string, string>>} The same `i18n`.
 */
export const addPatronTitles = (i18n, state, locales, cachedFor) => {
    for (const locale of locales) {
        // The API refuses an `i18n` whose locales differ from `metadata.locales`.
        i18n[locale] ??= {};
        const cached = cachedFor(locale);
        for (const row of state) {
            const title = titleOf(row, locale, cached);
            if (typeof title === 'string' && title !== '') {
                i18n[locale][row.event_key] = title;
            }
        }
    }
    return i18n;
};

/**
 * The id of the error under a field of the patron editor, by the row's position.
 *
 * @param {number} index - The row's position in the editor
 * @param {'since_year'|'until_year'|'reason'|'decree_authority'|'decree_protocol'|'decree_date'} field
 * @returns {string}
 */
export const patronErrorId = (index, field) => `diocesanPatron${index}-${field}-error`;

/**
 * The editable list of a diocese's patron rows.
 *
 * Each row names its celebration by the catalog's name, else its event key, and edits its grade,
 * years, one title per selected locale, its reason and the decree it rests on. A locale whose calendar is not loaded has its title
 * input disabled and empty.
 *
 * @param {PatronRow[]} state
 * @param {Object} options
 * @param {string[]} options.locales - The live locale selection, current locale first.
 * @param {Set<string>} options.unloadedLocales
 * @param {(locale: string) => (Object<string, string>|undefined)} options.cachedFor
 * @param {(eventKey: string) => (string|undefined)} options.catalogName
 * @param {Object} options.messages - The page's Messages.
 * @param {(locale: string) => string} options.localeName
 * @param {(row: PatronRow) => Object<string, string>} [options.rowErrors] - A row's errors, by field (patronRowErrors by default).
 * @param {(eventKey: string) => (number|undefined)} [options.loadedGrade] - The grade a row was loaded with, kept on offer once changed.
 * @returns {string} The editor's HTML: heading, help, the table if there are rows, and the add button.
 */
export const patronEditorHtml = (state, {
    locales, unloadedLocales, cachedFor, catalogName, messages, localeName, rowErrors = patronRowErrors, loadedGrade = () => undefined
}) => {
    const e = escapeHtml;
    const feedback = (errors, field, index) => errors[field] === undefined
        ? ''
        : `<div class="invalid-feedback" id="${patronErrorId(index, field)}">${e(messages[errors[field]])}</div>`;
    const invalid = (errors, field) => errors[field] === undefined ? '' : ' is-invalid';
    // Told to assistive technology too: the field is invalid, and its error describes it.
    const invalidAria = (errors, field, index) => errors[field] === undefined
        ? ''
        : ` aria-invalid="true" aria-describedby="${patronErrorId(index, field)}"`;
    // The row's grade, and the one it was loaded with, are offered beside the patron grades.
    const gradeOptions = (grade, loaded) => {
        const grades = [...new Set([...PATRON_GRADES, grade, loaded])].filter(Number.isInteger).sort((a, b) => a - b);
        return grades.map(g => `<option value="${e(g)}"${g === grade ? ' selected' : ''}>${e(messages.GradeNames?.[g] ?? String(g))}</option>`).join('');
    };
    // The decree's inputs, stacked in one cell, each with its own error.
    const decreeInputs = (row, errors, index) => {
        const decree = row.decree ?? {};
        const authorities = ['', ...DECREE_AUTHORITIES].map(authority => `<option value="${e(authority)}"`
            + `${authority === (decree.authority ?? '') ? ' selected' : ''}>`
            + `${e(authority === '' ? (messages['No decree'] ?? '') : (messages[DECREE_AUTHORITY_LABELS[authority]] ?? authority))}</option>`).join('');
        const text = (field, value, pattern) => '<div class="mb-1">'
            + `<input type="text" class="form-control form-control-sm patronField${invalid(errors, field)}" data-field="${field}"`
            + ` aria-label="${e(messages[field === 'decree_protocol' ? 'Decree protocol' : 'Decree date'] ?? field)}"`
            + ` pattern="${e(pattern)}" value="${e(value ?? '')}"${invalidAria(errors, field, index)}>`
            + `${feedback(errors, field, index)}</div>`;
        return '<div class="mb-1">'
            + `<select class="form-select form-select-sm patronField${invalid(errors, 'decree_authority')}" data-field="decree_authority"`
            + ` aria-label="${e(messages['Decree authority'] ?? 'decree_authority')}"${invalidAria(errors, 'decree_authority', index)}>`
            + `${authorities}</select>${feedback(errors, 'decree_authority', index)}</div>`
            + text('decree_protocol', decree.protocol, DECREE_PROTOCOL_PATTERN)
            + text('decree_date', decree.date, DECREE_DATE_PATTERN);
    };
    const rows = state.map((row, index) => {
        const errors = rowErrors(row);
        const key = e(row.event_key);
        // The catalog's name: the diocese's own title is in the title inputs beside it.
        const name = catalogName(row.event_key) ?? row.event_key;
        const titles = locales.map(locale => {
            const unloaded = unloadedLocales.has(locale);
            const value = unloaded ? '' : titleOf(row, locale, cachedFor(locale));
            const attrs = unloaded ? ` disabled title="${e(messages['Calendar not loaded in this language'])}"` : '';
            return `<td><input type="text" class="form-control form-control-sm patronField" data-field="title" data-locale="${e(locale)}"`
                + ` value="${e(value)}"${attrs}></td>`;
        }).join('');
        return `<tr data-event-key="${key}">`
            + `<td>${e(name)}</td>`
            + '<td><select class="form-select form-select-sm patronField" data-field="grade"'
            + ` aria-describedby="${PATRON_GRADE_GUIDANCE_ID}">${gradeOptions(row.grade, loadedGrade(row.event_key))}</select></td>`
            + `<td><input type="number" class="form-control form-control-sm patronField${invalid(errors, 'since_year')}" data-field="since_year"`
            + ` required min="1970" max="9999" step="1" value="${e(row.since_year ?? '')}"${invalidAria(errors, 'since_year', index)}>`
            + `${feedback(errors, 'since_year', index)}</td>`
            + `<td><input type="number" class="form-control form-control-sm patronField${invalid(errors, 'until_year')}" data-field="until_year"`
            + ` min="1970" max="9999" step="1" value="${e(row.until_year ?? '')}"${invalidAria(errors, 'until_year', index)}>`
            + `${feedback(errors, 'until_year', index)}</td>`
            + titles
            + `<td><input type="text" class="form-control form-control-sm patronField${invalid(errors, 'reason')}" data-field="reason"`
            + ` aria-label="${e(messages['Row reason'] ?? 'reason')}" required value="${e(row.reason ?? '')}"${invalidAria(errors, 'reason', index)}>${feedback(errors, 'reason', index)}</td>`
            + `<td>${decreeInputs(row, errors, index)}</td>`
            + '<td><button type="button" class="btn btn-sm btn-outline-danger removePatronRow"'
            + ` aria-label="${e(messages['Remove patronal celebration'])}">&times;</button></td>`
            + '</tr>';
    }).join('');
    const titleHeads = locales
        .map(locale => `<th scope="col">${e(messages['Title in %1$s'].replace('%1$s', localeName(locale)))}</th>`)
        .join('');
    // Shown only with rows: it is about their grade lists, which each point to it.
    const gradeGuidance = state.length === 0
        ? ''
        : `<div id="${PATRON_GRADE_GUIDANCE_ID}" class="small text-muted mb-2">`
            + `<p class="mb-1">${e(messages['Patron grade guidance'])}</p>`
            + '<ul class="mb-0">'
            + ['Patron grade principal diocese', 'Patron grade principal place', 'Patron grade secondary']
                .map(key => `<li>${e(messages[key])}</li>`).join('')
            + '</ul></div>';
    const table = state.length === 0
        ? ''
        : '<div class="table-responsive"><table class="table table-sm align-middle">'
            + '<thead><tr>'
            + `<th scope="col">${e(messages.Celebration)}</th>`
            + `<th scope="col">${e(messages.Grade)}</th>`
            + `<th scope="col">${e(messages.Since)}</th>`
            + `<th scope="col">${e(messages.Until)}</th>`
            + titleHeads
            + `<th scope="col">${e(messages['Row reason'] ?? '')}<i class="fas fa-info-circle ms-2" title="${e(messages['Row reason info'] ?? '')}"></i></th>`
            + `<th scope="col">${e(messages.Decree ?? '')}<i class="fas fa-info-circle ms-2" title="${e(messages['Decree info'] ?? '')}"></i></th>`
            + '<th scope="col"></th>'
            + `</tr></thead><tbody>${rows}</tbody></table></div>`;
    return `<h5 class="fw-bold text-primary">${e(messages['Patronal celebrations'])}</h5>`
        + `<p class="small text-muted">${e(messages['Patronal celebrations help'])}</p>`
        + gradeGuidance
        + table
        + '<button type="button" id="addDiocesanPatron" class="btn btn-sm btn-primary" data-requires-auth="true"'
        + ' data-bs-toggle="modal" data-bs-target="#makePatronActionPrompt">'
        + `${e(messages['Add patronal celebration'])}</button>`;
};
