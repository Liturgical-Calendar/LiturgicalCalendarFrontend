/**
 * Pure renderers for the public statistics page (statistics.php).
 *
 * No DOM, no fetching: every function takes already-loaded data plus an `i18n`
 * object of translated strings and returns markup. The headline request count is
 * the `external` kind only; `own` and `subscriptions` are always shown apart.
 */

import { escapeHtml } from './escapeHtml.js';

const SERIES = [
    { key: 'external', color: '#257de0' },
    { key: 'own', color: '#f47230' },
    { key: 'subscriptions', color: '#00b894' },
];

const TEXT_COLOR = '#4a5568';
const GRID_COLOR = '#e2e8f0';

export { escapeHtml };

/** A count from the API as a number; anything else is 0, so a string never concatenates. */
const count = (value) => Number(value) || 0;

const number = (value, locale, options = {}) => new Intl.NumberFormat(locale, options).format(value);

/** Fills `%1$s`, `%2$s` … in a translated string. */
const fill = (template, ...args) => String(template).replace(/%(\d+)\$s/g, (_, n) => String(args[Number(n) - 1] ?? ''));

/** Formats a `YYYY-MM` (or `YYYY-MM-DD`) string in UTC. */
const formatMonth = (month, locale, options) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(new Date(`${month.slice(0, 7)}-01T00:00:00+00:00`));

/**
 * @param {Array<{month: string, external: number, own: number, subscriptions: number}>} monthly
 */
export const sumRequests = (monthly) =>
    monthly.reduce(
        (sum, m) => ({ external: sum.external + count(m.external), own: sum.own + count(m.own), subscriptions: sum.subscriptions + count(m.subscriptions) }),
        { external: 0, own: 0, subscriptions: 0 }
    );

export const yearlyTotals = (monthly) => {
    const byYear = new Map();
    for (const m of monthly) {
        const year = m.month.slice(0, 4);
        const row = byYear.get(year) ?? { year, external: 0, own: 0, subscriptions: 0 };
        row.external += count(m.external);
        row.own += count(m.own);
        row.subscriptions += count(m.subscriptions);
        byYear.set(year, row);
    }
    return [...byYear.values()].sort((a, b) => a.year.localeCompare(b.year));
};

/** The smallest of 1, 2, 2.5, 5 × 10ⁿ that is ≥ `value`; 1 for anything ≤ 1. */
export const niceMax = (value) => {
    if (!(value > 1)) return 1;
    const exponent = Math.floor(Math.log10(value));
    const base = 10 ** exponent;
    for (const step of [1, 2, 2.5, 5, 10]) {
        if (step * base >= value) return step * base;
    }
    return 10 * base;
};

const card = (label, value, note = '') =>
    `<div class="col-md-4 mb-3"><div class="card h-100"><div class="card-body text-center">` +
    `<div class="stat-figure display-6">${escapeHtml(value)}</div>` +
    `<div class="stat-label">${escapeHtml(label)}</div>` +
    (note ? `<div class="stat-note small text-muted">${escapeHtml(note)}</div>` : '') +
    `</div></div></div>`;

export const renderFigures = (summary, i18n) => {
    const { locale } = i18n;
    const monthly = summary.requests?.monthly ?? [];
    const empty = !summary.since && monthly.length === 0;
    const totals = sumRequests(monthly);
    const cards =
        card(i18n.applications, number(summary.applications, locale)) +
        card(i18n.websites, number(summary.websites.total, locale), fill(i18n.activeWebsites, number(summary.websites.active_30_days, locale))) +
        card(
            i18n.requestsSinceStart,
            number(totals.external, locale),
            summary.since ? fill(i18n.since, formatMonth(summary.since, locale, { month: 'long', year: 'numeric' })) : ''
        );
    const line = empty
        ? `<p class="stat-empty text-muted">${escapeHtml(i18n.nothingCounted)}</p>`
        : `<p class="stat-apart text-muted">${escapeHtml(fill(i18n.ownAndSubscriptions, number(totals.own, locale), number(totals.subscriptions, locale)))}</p>`;
    return `<div class="row">${cards}</div>${line}`;
};

export const renderLegend = (i18n) =>
    `<ul class="stat-legend list-inline">` +
    SERIES.map(
        (s) =>
            `<li class="list-inline-item"><span class="stat-swatch" style="display:inline-block;width:.8em;height:.8em;background:${s.color}"></span> ` +
            `${escapeHtml(i18n[s.key])}</li>`
    ).join('') +
    `</ul>`;

/** The width the chart is drawn at, scaled to fit, when its container is at least `NARROW_BELOW` wide. */
const WIDE_WIDTH = 720;
/** Below this container width the chart is drawn at the container's own width, so its text keeps its size. */
export const NARROW_BELOW = 640;
/** The narrowest a month's column gets in a narrow chart; older months that do not fit are left to the table. */
const MIN_SLOT = 20;
/** Room for one month label ("Sept 2026" at 11px). */
const LABEL_WIDTH = 56;

const monthTotal = (m) => count(m.external) + count(m.own) + count(m.subscriptions);
const axisLeft = (axisMax, locale) => 16 + number(axisMax, locale, { maximumFractionDigits: 1 }).length * 7;

/**
 * The months a chart `width` pixels wide shows: all of them when the container is wide,
 * otherwise the most recent ones whose columns are at least `MIN_SLOT` wide.
 */
export const chartMonths = (monthly, width, locale) => {
    if (!(width < NARROW_BELOW)) return monthly;
    const W = Math.max(width, 240);
    // The axis labels' width depends on the months shown, so size each candidate window by its own maximum.
    for (let n = monthly.length; n > 1; n--) {
        const shown = monthly.slice(-n);
        const left = axisLeft(niceMax(Math.max(0, ...shown.map(monthTotal))), locale);
        if ((W - left - 8) / n >= MIN_SLOT) return shown;
    }
    return monthly.slice(-1);
};

/**
 * The monthly chart, for a container `width` pixels wide. A wide container gets the chart drawn
 * `WIDE_WIDTH` wide and scaled to fit; a narrow one gets it drawn at its own width, with the most
 * recent months that fit and a note that the table has them all.
 */
export const renderMonthlyChart = (allMonths, i18n, width = WIDE_WIDTH) => {
    if (allMonths.length === 0) return '';
    const { locale } = i18n;
    const narrow = width < NARROW_BELOW;
    const monthly = chartMonths(allMonths, width, locale);
    const W = narrow ? Math.max(width, 240) : WIDE_WIDTH;
    const H = 280;
    const top = 16;
    const bottom = 32;
    const plotHeight = H - top - bottom;
    const maxTotal = Math.max(...monthly.map(monthTotal));
    const axisMax = niceMax(maxTotal);
    const fmt = (v) => number(v, locale, { maximumFractionDigits: 1 });
    const left = axisLeft(axisMax, locale);
    const plotWidth = W - left - 8;
    const slot = plotWidth / monthly.length;
    // Within a year, label every `labelStep`-th month counting back from the latest, so labels never overlap.
    const labelStep = Math.max(1, Math.ceil(LABEL_WIDTH / slot));
    // A label too close to the right edge ends at the edge instead of being cut off (see below). That moves
    // it left, so in a short history the label before it is dropped when it would reach into it.
    const lastCentre = left + plotWidth - slot / 2;
    const lastAtEdge = lastCentre + LABEL_WIDTH / 2 > W - 2;
    const clearOfEdge = (centre) => !lastAtEdge || centre + LABEL_WIDTH / 2 <= W - 2 - LABEL_WIDTH;
    const barWidth = Math.min(slot * 0.7, 40);
    const y = (v) => top + plotHeight - (v / axisMax) * plotHeight;

    const tickValues = maxTotal === 0 ? [0] : [0, ...(Number.isInteger(axisMax / 2) ? [axisMax / 2] : []), axisMax];
    const grid = tickValues
        .map(
            (v) =>
                `<line x1="${left}" x2="${W - 8}" y1="${y(v).toFixed(2)}" y2="${y(v).toFixed(2)}" stroke="${GRID_COLOR}" stroke-width="1"/>` +
                `<text class="stat-y-label" x="${left - 6}" y="${(y(v) + 4).toFixed(2)}" text-anchor="end" font-size="11" fill="${TEXT_COLOR}">${escapeHtml(fmt(v))}</text>`
        )
        .join('');

    const nextJanuary = monthly.findIndex((m, i) => i > 0 && m.month.endsWith('-01'));
    const groups = monthly
        .map((m, i) => {
            const x = left + i * slot;
            const barX = x + (slot - barWidth) / 2;
            let acc = 0;
            const rects = SERIES.map((s) => {
                const value = count(m[s.key]);
                if (!(value > 0)) return '';
                const yTop = y(acc + value);
                const height = y(acc) - yTop;
                acc += value;
                return `<rect x="${barX.toFixed(2)}" y="${yTop.toFixed(2)}" width="${barWidth.toFixed(2)}" height="${height.toFixed(2)}" fill="${s.color}" stroke="#fff" stroke-width="2"/>`;
            }).join('');
            const firstFits = i === 0 && (m.month.endsWith('-01') || nextJanuary - i >= 3);
            const isLast = i === monthly.length - 1;
            const labelled =
                monthly.length <= 12
                    ? (monthly.length - 1 - i) % labelStep === 0 && (isLast || clearOfEdge(x + slot / 2))
                    : firstFits || m.month.endsWith('-01');
            const atEdge = x + slot / 2 + LABEL_WIDTH / 2 > W - 2;
            const labelX = atEdge ? W - 2 : x + slot / 2;
            const label = labelled
                ? `<text class="stat-x-label" x="${labelX.toFixed(2)}" y="${H - 12}" text-anchor="${atEdge ? 'end' : 'middle'}" font-size="11" fill="${TEXT_COLOR}">${escapeHtml(
                      formatMonth(m.month, locale, { month: 'short', year: 'numeric' })
                  )}</text>`
                : '';
            const name = formatMonth(m.month, locale, { month: 'long', year: 'numeric' });
            const summary = `${name}: ${SERIES.map((s) => `${i18n[s.key]} ${number(count(m[s.key]), locale)}`).join('; ')}`;
            return (
                `<g class="stat-month" data-month="${escapeHtml(m.month)}" data-external="${count(m.external)}" data-own="${count(m.own)}" data-subscriptions="${count(m.subscriptions)}" ` +
                `role="img" aria-label="${escapeHtml(summary)}" tabindex="0">` +
                rects +
                `<rect class="stat-hit" x="${x.toFixed(2)}" y="${top}" width="${slot.toFixed(2)}" height="${plotHeight}" fill="transparent"/>` +
                label +
                `</g>`
            );
        })
        .join('');

    return (
        `<svg viewBox="0 0 ${W} ${H}" width="100%" role="group" aria-labelledby="stat-chart-title" xmlns="http://www.w3.org/2000/svg">` +
        `<title id="stat-chart-title">${escapeHtml(i18n.chartTitle)}</title>` +
        grid +
        groups +
        `</svg>` +
        (monthly.length < allMonths.length
            ? `<p class="stat-chart-note small text-muted mb-0">${escapeHtml(fill(i18n.recentMonths, number(monthly.length, locale)))}</p>`
            : '')
    );
};

const row = (period, r, locale) =>
    `<tr><th scope="row">${escapeHtml(period)}</th>` +
    SERIES.map((s) => `<td class="text-end">${escapeHtml(number(count(r[s.key]), locale))}</td>`).join('') +
    `</tr>`;

export const renderYearRows = (yearly, i18n) => yearly.map((y) => row(y.year, y, i18n.locale)).join('');

export const renderMonthRows = (monthly, i18n) =>
    monthly.map((m) => row(formatMonth(m.month, i18n.locale, { month: 'long', year: 'numeric' }), m, i18n.locale)).join('');
