import { describe, it, expect } from 'vitest';
import {
    escapeHtml,
    niceMax,
    renderFigures,
    renderLegend,
    renderMonthlyChart,
    renderMonthRows,
    renderYearRows,
    sumRequests,
    yearlyTotals,
} from '../statistics-render.js';

const i18n = {
    locale: 'en-US',
    applications: 'Applications',
    websites: 'Websites',
    activeWebsites: '%1$s active in the last 30 days',
    requestsSinceStart: 'Requests since the start',
    ownAndSubscriptions: 'Our own websites made %1$s requests and calendar subscriptions %2$s.',
    external: 'External',
    own: 'Our own websites',
    subscriptions: 'Subscriptions',
    chartTitle: 'Requests by month',
    nothingCounted: 'Nothing has been counted yet.',
    since: 'Counting since %1$s',
};

const months = (n, start = [2027, 1]) =>
    Array.from({ length: n }, (_, i) => {
        const d = new Date(Date.UTC(start[0], start[1] - 1 + i, 1));
        return { month: d.toISOString().slice(0, 7), external: 10 * (i + 1), own: 5, subscriptions: 1 };
    });

describe('statistics renderers', () => {
    it('sums each kind apart', () => expect(sumRequests(months(3))).toEqual({ external: 60, own: 15, subscriptions: 3 }));
    it('totals by year', () => expect(yearlyTotals(months(14, [2026, 12])).map((y) => y.year)).toEqual(['2026', '2027', '2028']));
    it('rounds the axis maximum up to a nice number', () => {
        expect([0, 1, 7, 26, 2400, 2600].map(niceMax)).toEqual([1, 1, 10, 50, 2500, 5000]);
    });
    it('escapes the five markup characters', () => expect(escapeHtml(`<a href="x">&'`)).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&#39;'));
    it('keeps own traffic out of the headline', () => {
        const html = renderFigures({ applications: 4, websites: { total: 12, active_30_days: 9 }, since: '2027-01-01', requests: { monthly: months(2) } }, i18n);
        expect(html).toContain('30'); // external 10 + 20
        expect(html).not.toContain('40'); // never external + own
    });
    it('renders the empty state when nothing has been counted', () => {
        const summary = { applications: 0, websites: { total: 0, active_30_days: 0 }, since: null, requests: { monthly: [] } };
        expect(renderFigures(summary, i18n)).toContain(i18n.nothingCounted);
        expect(renderMonthlyChart([], i18n)).toBe('');
    });
    it('draws an all-zero history without NaN', () => {
        const zero = months(3).map((m) => ({ ...m, external: 0, own: 0, subscriptions: 0 }));
        expect(renderMonthlyChart(zero, i18n)).not.toContain('NaN');
    });
    it('draws one group per month with its figures', () => {
        const svg = renderMonthlyChart(months(3), i18n);
        expect(svg.match(/class="stat-month"/g)).toHaveLength(3);
        expect(svg).toContain('data-month="2027-02" data-external="20" data-own="5" data-subscriptions="1"');
        expect(svg).toContain('<title');
        expect(svg).toContain('#257de0');
        expect(svg).toContain('stroke-width="2"');
    });
    it('labels only Januaries and the first month past 12 months', () => {
        const svg = renderMonthlyChart(months(36, [2026, 6]), i18n); // 2026-06 … 2029-05
        const labels = [...svg.matchAll(/class="stat-x-label"[^>]*>([^<]+)</g)];
        expect(labels).toHaveLength(4); // Jun 2026, Jan 2027, Jan 2028, Jan 2029
    });
    it('formats month names in UTC', () => {
        expect(renderMonthRows(months(1), { ...i18n, locale: 'en-US' })).toContain('January 2027');
    });
    it('renders legend and year rows', () => {
        expect(renderLegend(i18n)).toContain('Subscriptions');
        const rows = renderYearRows(yearlyTotals(months(14, [2026, 12])), i18n);
        expect(rows.match(/<tr/g)).toHaveLength(3);
    });

    it('keeps the figures in the empty state and adds one line', () => {
        const summary = { applications: 3, websites: { total: 5, active_30_days: 0 }, since: null, requests: { monthly: [] } };
        const html = renderFigures(summary, i18n);
        expect(html).toContain(i18n.nothingCounted);
        expect(html).toContain('>3<');
        expect(html).toContain('>5<');
        expect(html).toContain('>0<');
        expect(html).not.toContain('Counting since');
        expect(html).not.toContain('Our own websites made');
    });
    const ticks = (svg) => [...svg.matchAll(/class="stat-y-label"[^>]*>([^<]+)</g)].map((m) => m[1]);
    it('draws only the zero tick for an all-zero history', () => {
        const zero = months(3).map((m) => ({ ...m, external: 0, own: 0, subscriptions: 0 }));
        expect(ticks(renderMonthlyChart(zero, i18n))).toEqual(['0']);
    });
    it('draws no half tick when the axis maximum is 1', () => {
        const one = [{ month: '2027-01', external: 1, own: 0, subscriptions: 0 }];
        expect(ticks(renderMonthlyChart(one, i18n))).toEqual(['0', '1']);
    });
    it('draws round ticks for a larger maximum', () => {
        const m = [{ month: '2027-01', external: 20, own: 5, subscriptions: 1 }];
        expect(ticks(renderMonthlyChart(m, i18n))).toEqual(['0', '25', '50']);
    });
    it('skips a first-month label that would crowd the next January', () => {
        const labels = (svg) => [...svg.matchAll(/class="stat-x-label"[^>]*>([^<]+)</g)].map((x) => x[1]);
        expect(labels(renderMonthlyChart(months(14, [2026, 12]), i18n))).toEqual(['Jan 2027', 'Jan 2028']);
        expect(labels(renderMonthlyChart(months(36, [2026, 11]), i18n))).toEqual(['Jan 2027', 'Jan 2028', 'Jan 2029']);
    });

    it('caps the bar width so one month is not a block', () => {
        const svg = renderMonthlyChart(months(1), i18n);
        const widths = [...svg.matchAll(/<rect x="[^"]+" y="[^"]+" width="([\d.]+)" height="[^"]+" fill="#/g)].map((m) => Number(m[1]));
        expect(widths.length).toBeGreaterThan(0);
        for (const w of widths) expect(w).toBeLessThanOrEqual(40);
        expect(svg).toMatch(/class="stat-hit"[^>]*width="[\d.]{4,}/); // the hit rect keeps the full slot
    });
    it('exposes the chart as a group of labelled images', () => {
        const svg = renderMonthlyChart(months(2), i18n);
        expect(svg).toContain('role="group"');
        expect(svg).not.toContain('role="img" aria-labelledby');
        expect(svg).toContain('role="img" aria-label="January 2027: External 10; Our own websites 5; Subscriptions 1"');
    });
    it('coerces string counts so they never concatenate or print NaN', () => {
        const m = [{ month: '2027-01', external: '7', own: null, subscriptions: undefined }, { month: '2027-02', external: '3', own: 1, subscriptions: 1 }];
        expect(sumRequests(m)).toEqual({ external: 10, own: 1, subscriptions: 1 });
        expect(yearlyTotals(m)[0].external).toBe(10);
        const svg = renderMonthlyChart(m, i18n);
        expect(svg).toContain('data-external="7" data-own="0" data-subscriptions="0"');
        expect(svg).not.toContain('NaN');
    });
});
