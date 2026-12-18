/**
 * Admin statistics: websites using the API, per browser component.
 *
 * Reads `GET /admin/installations/summary?days=` (websites per component) and
 * `GET /admin/statistics?days=` (applications and their requests), both admin
 * only, and renders the totals and the two tables with the pure renderers in
 * admin-statistics-render.js.
 *
 * @module admin-statistics
 */

import { renderTotals, renderComponentRows, renderApplicationRows, renderUsageNote } from './admin-statistics-render.js';

const config = window.AdminStatisticsConfig;

if (!config) {
    console.error('AdminStatisticsConfig not found');
}

const { apiUrl, i18n } = config ?? { apiUrl: '', i18n: {} };

const daysSelect = document.getElementById('daysSelect');
const refreshBtn = document.getElementById('refreshBtn');
const totalsRow  = document.getElementById('totalsRow');
const tableBody  = document.getElementById('componentsTableBody');
const applicationsBody = document.getElementById('applicationsTableBody');
const usageNote  = document.getElementById('usageNote');
const loadError  = document.getElementById('loadError');
const sinceNote  = document.getElementById('sinceNote');

/**
 * The reason a request failed: the problem document's `detail` when the API sent one.
 *
 * @param {Response} response
 * @returns {Promise<string>}
 */
async function failureReason(response) {
    try {
        const body = await response.json();
        if (body && typeof body.detail === 'string' && body.detail !== '') {
            return body.detail;
        }
    } catch {
        // not JSON: fall back to the status line
    }
    return `${response.status} ${response.statusText}`.trim();
}

/**
 * Put a value in a translated template's `%s`. The value goes in as written: a string replacement would read `$&` or
 * `$'` in an error text as a pattern.
 *
 * @param {string|undefined} template
 * @param {string} value
 * @returns {string}
 */
function fill(template, value) {
    return (template ?? '%s').replace('%s', () => value);
}

/**
 * @param {string} message
 */
function showError(message) {
    totalsRow.innerHTML  = '';
    tableBody.innerHTML  = '';
    applicationsBody.innerHTML = '';
    usageNote.textContent = '';
    sinceNote.textContent = '';
    loadError.textContent = fill(i18n.loadFailed, message);
    loadError.classList.remove('d-none');
}

/**
 * @param {string} isoDate YYYY-MM-DD
 * @returns {string}
 */
function formatDate(isoDate) {
    const date = new Date(`${isoDate}T00:00:00+00:00`);
    return new Intl.DateTimeFormat(i18n.locale || 'en', { dateStyle: 'long', timeZone: 'UTC' }).format(date);
}

/**
 * Counts loads, so that only the latest one writes to the page: an admin can pick
 * another period while a slower one is still loading, and its late answer must not
 * replace the numbers for the period now selected.
 */
let latestLoad = 0;

async function load() {
    const days = daysSelect.value;
    const thisLoad = ++latestLoad;
    const isLatest = () => thisLoad === latestLoad;
    refreshBtn.disabled  = true;
    sinceNote.textContent = i18n.loading ?? '';
    try {
        const get = (path) => fetch(`${apiUrl}${path}?days=${encodeURIComponent(days)}`, {
            credentials: 'include',
            headers: { Accept: 'application/json' },
        });
        const [response, statsResponse] = await Promise.all([get('/admin/installations/summary'), get('/admin/statistics')]);
        const failed = !response.ok ? response : (!statsResponse.ok ? statsResponse : null);
        if (failed) {
            const reason = await failureReason(failed);
            if (isLatest()) {
                showError(reason);
            }
            return;
        }
        const [summary, stats] = await Promise.all([response.json(), statsResponse.json()]);
        if (!isLatest()) {
            return;
        }
        loadError.classList.add('d-none');
        loadError.textContent = '';
        totalsRow.innerHTML   = renderTotals(summary.totals ?? {}, i18n);
        tableBody.innerHTML   = renderComponentRows(summary.components ?? [], i18n);
        applicationsBody.innerHTML = renderApplicationRows(stats.applications ?? [], i18n);
        usageNote.textContent = renderUsageNote(stats, i18n);
        sinceNote.textContent = summary.since ? fill(i18n.since, formatDate(summary.since)) : '';
    } catch (error) {
        if (isLatest()) {
            showError(error instanceof Error ? error.message : String(error));
        }
    } finally {
        if (isLatest()) {
            refreshBtn.disabled = false;
        }
    }
}

if (config && daysSelect && refreshBtn && totalsRow && tableBody && applicationsBody && usageNote && loadError && sinceNote) {
    daysSelect.addEventListener('change', load);
    refreshBtn.addEventListener('click', load);
    load();
}
