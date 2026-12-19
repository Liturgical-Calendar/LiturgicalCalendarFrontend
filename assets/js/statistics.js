import { withClientKey } from './apiKey.js';
import {
    escapeHtml,
    renderFigures,
    renderLegend,
    renderMonthlyChart,
    renderMonthRows,
    renderYearRows,
    yearlyTotals,
} from './statistics-render.js';

const { i18n } = window.StatisticsConfig;

const figures = document.getElementById('statisticsFigures');
const legend = document.getElementById('statisticsLegend');
const chart = document.getElementById('statisticsChart');
const tooltip = document.getElementById('statisticsTooltip');
const years = document.getElementById('statisticsYears');
const months = document.getElementById('statisticsMonths');
const error = document.getElementById('statisticsError');
// The three blocks that only make sense once something has been counted.
const history = ['statisticsChartCard', 'statisticsYearsCard', 'statisticsMonthsDetails'].map((id) => document.getElementById(id));

const showHistory = (shown) => {
    for (const block of history) block.classList.toggle('d-none', !shown);
};

const showError = () => {
    error.textContent = i18n.notAvailable;
    error.classList.remove('d-none');
    for (const target of [figures, legend, chart, years, months]) {
        target.innerHTML = '';
    }
    showHistory(false);
};

const number = (value) => new Intl.NumberFormat(i18n.locale).format(value);

const hideTooltip = () => tooltip.classList.add('d-none');

/** Writes the month's three figures into the tooltip and places it above the column, inside the card. */
const showTooltip = (group) => {
    const month = new Intl.DateTimeFormat(i18n.locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
        new Date(`${group.dataset.month}-01T00:00:00+00:00`)
    );
    const line = (name, value) => `<div>${escapeHtml(name)}: <strong>${escapeHtml(number(Number(value)))}</strong></div>`;
    tooltip.innerHTML =
        `<div class="fw-bold">${escapeHtml(month)}</div>` +
        line(i18n.external, group.dataset.external) +
        line(i18n.own, group.dataset.own) +
        line(i18n.subscriptions, group.dataset.subscriptions);
    tooltip.classList.remove('d-none');

    const body = tooltip.offsetParent ?? tooltip.parentElement;
    const bodyRect = body.getBoundingClientRect();
    const hitRect = group.querySelector('.stat-hit').getBoundingClientRect();
    const width = tooltip.offsetWidth;
    const centre = hitRect.left - bodyRect.left + hitRect.width / 2;
    const left = Math.min(Math.max(centre - width / 2, 0), Math.max(bodyRect.width - width, 0));
    const top = Math.max(hitRect.top - bodyRect.top - tooltip.offsetHeight - 4, 0);
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
};

const monthGroup = (event) => (event.target instanceof Element ? event.target.closest('.stat-month') : null);

chart.addEventListener('pointerover', (event) => {
    const group = monthGroup(event);
    if (group) showTooltip(group);
});
chart.addEventListener('focusin', (event) => {
    const group = monthGroup(event);
    if (group) showTooltip(group);
});
chart.addEventListener('pointerout', (event) => {
    const group = monthGroup(event);
    if (!group) return;
    // Moving between the rects of one month is not leaving it.
    if (event.relatedTarget instanceof Node && group.contains(event.relatedTarget)) return;
    hideTooltip();
});
chart.addEventListener('focusout', hideTooltip);
document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') hideTooltip();
});

let chartData = [];
let chartWidth = 0;

/** Draws the chart for the container's current width (0 while hidden, which draws the wide chart). */
const drawChart = (monthly) => {
    chartData = monthly;
    chartWidth = chart.clientWidth;
    hideTooltip();
    chart.innerHTML = renderMonthlyChart(monthly, i18n, chartWidth || undefined);
};

// A narrow chart is drawn at the container's own width, so redraw it when that width changes
// (a phone turned sideways, a resized window). Redrawing a wide chart too is cheap, and keeps this
// file from importing anything the renderer of an earlier release did not export.
// A browser without ResizeObserver keeps the chart drawn at load, and still gets every figure.
if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => {
        if (chart.clientWidth === chartWidth || chartData.length === 0) return;
        drawChart(chartData);
    }).observe(chart);
}

const load = async () => {
    try {
        const response = await fetch(withClientKey(`${BaseUrl}/statistics`), {
            credentials: 'omit',
            headers: { Accept: 'application/json' },
        });
        if (!response.ok) {
            console.warn(`Statistics request answered ${response.status}`);
            showError();
            return;
        }
        const summary = await response.json();
        const monthly = summary.requests?.monthly ?? [];
        figures.innerHTML = renderFigures(summary, i18n);
        legend.innerHTML = monthly.length > 0 ? renderLegend(i18n) : '';
        showHistory(monthly.length > 0);
        drawChart(monthly);
        years.innerHTML = renderYearRows(yearlyTotals(monthly), i18n);
        months.innerHTML = renderMonthRows(monthly, i18n);
    } catch (e) {
        console.warn('Statistics could not be loaded', e);
        showError();
    }
};

load();
