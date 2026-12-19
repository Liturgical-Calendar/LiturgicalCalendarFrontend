/**
 * Escapes the five characters that matter in HTML text and quoted attributes.
 *
 * Shared by the statistics renderers (public and admin), which put values chosen
 * by others (application and component names, labels) into markup.
 *
 * @module escapeHtml
 */

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/**
 * @param {*} value
 * @returns {string}
 */
export function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}
