/**
 * Pure renderers for the admin statistics page (admin-statistics.php).
 *
 * Kept apart from the page module so they can be tested without a DOM to look
 * up, a fetch to stub, or a config global to set. Every value from the API is
 * escaped: component names are chosen by whoever mints a key, application names
 * by their owners.
 *
 * @module admin-statistics-render
 */

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/**
 * @param {*} value
 * @returns {string}
 */
export function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

/**
 * @param {number} n
 * @param {string} locale
 * @returns {string}
 */
function formatNumber(n, locale) {
    return new Intl.NumberFormat(locale || 'en').format(n);
}

/**
 * The five totals, as Bootstrap cards for a `.row`.
 *
 * @param {{websites: number, active_websites: number, new_websites: number, blocked_websites: number, requests: number}} totals
 * @param {Object<string, string>} i18n
 * @returns {string}
 */
export function renderTotals(totals, i18n) {
    const cards = [
        ['websites', i18n.websites, 'fa-globe', 'text-primary'],
        ['active_websites', i18n.activeWebsites, 'fa-signal', 'text-success'],
        ['new_websites', i18n.newWebsites, 'fa-plus-circle', 'text-info'],
        ['blocked_websites', i18n.blockedWebsites, 'fa-ban', 'text-danger'],
        ['requests', i18n.requests, 'fa-exchange-alt', 'text-secondary'],
    ];
    return cards.map(([key, label, icon, color]) => `
        <div class="col-6 col-md-4 col-xl mb-3">
            <div class="card shadow-sm h-100">
                <div class="card-body text-center">
                    <i class="fas ${icon} fa-lg ${color} mb-2"></i>
                    <div class="h4 mb-0">${escapeHtml(formatNumber(totals[key] ?? 0, i18n.locale))}</div>
                    <div class="small text-muted">${escapeHtml(label)}</div>
                </div>
            </div>
        </div>`).join('');
}

/**
 * One table row per component; a single explanatory row when there are none.
 *
 * Columns: component, versions, websites, active, new, requests, active keys.
 *
 * @param {Array<{component: string, active_keys: number, versions: string[], websites: number, active_websites: number, new_websites: number, requests: number}>} components
 * @param {Object<string, string>} i18n
 * @returns {string}
 */
export function renderComponentRows(components, i18n) {
    if (!Array.isArray(components) || components.length === 0) {
        return `<tr><td colspan="7" class="text-center text-muted py-4">${escapeHtml(i18n.noComponents)}</td></tr>`;
    }
    const num = (n) => `<td class="text-end">${escapeHtml(formatNumber(n ?? 0, i18n.locale))}</td>`;
    return components.map((c) => `
        <tr>
            <td><code>${escapeHtml(c.component)}</code></td>
            <td class="small text-muted">${escapeHtml((c.versions ?? []).join(', '))}</td>
            ${num(c.websites)}
            ${num(c.active_websites)}
            ${num(c.new_websites)}
            ${num(c.requests)}
            ${num(c.active_keys)}
        </tr>`).join('');
}

/**
 * One table row per application, in the order given (the API sends the heaviest first);
 * a single explanatory row when there are none.
 *
 * Columns: application (with a badge for our own), owner, requests, last used.
 *
 * @param {Array<{id: string, name: string, owner_id: string, is_system: boolean, requests: number, last_used_at: string|null}>} applications
 * @param {Object<string, string>} i18n
 * @returns {string}
 */
export function renderApplicationRows(applications, i18n) {
    if (!Array.isArray(applications) || applications.length === 0) {
        return `<tr><td colspan="4" class="text-center text-muted py-4">${escapeHtml(i18n.noApplications)}</td></tr>`;
    }
    const dateTime = new Intl.DateTimeFormat(i18n.locale || 'en', { dateStyle: 'medium', timeStyle: 'short' });
    const lastUsed = (iso) => {
        const date = iso ? new Date(iso) : null;
        return date && !Number.isNaN(date.getTime()) ? dateTime.format(date) : i18n.never;
    };
    return applications.map((a) => `
        <tr>
            <td>${escapeHtml(a.name)}${a.is_system ? ` <span class="badge bg-secondary ms-1">${escapeHtml(i18n.system)}</span>` : ''}</td>
            <td><code>${escapeHtml(a.owner_id)}</code></td>
            <td class="text-end">${escapeHtml(formatNumber(a.requests ?? 0, i18n.locale))}</td>
            <td class="small text-muted">${escapeHtml(lastUsed(a.last_used_at))}</td>
        </tr>`).join('');
}

/**
 * The requests that belong to no application, as one sentence from the `usageNote`
 * template (`%1$s` subscriptions, `%2$s` anonymous, `%3$s` deleted keys).
 *
 * @param {{subscriptions: number, anonymous: number, deleted_keys: number}} usage
 * @param {Object<string, string>} i18n
 * @returns {string}
 */
export function renderUsageNote(usage, i18n) {
    const values = {
        1: formatNumber(usage.subscriptions ?? 0, i18n.locale),
        2: formatNumber(usage.anonymous ?? 0, i18n.locale),
        3: formatNumber(usage.deleted_keys ?? 0, i18n.locale),
    };
    return (i18n.usageNote ?? '').replace(/%([1-3])\$s/g, (_, n) => values[n]);
}
