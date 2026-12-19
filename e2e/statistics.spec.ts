import { test, expect, Page } from '@playwright/test';

const BASE = process.env.FRONTEND_URL || 'http://localhost:3000';

const summary = {
    since: '2027-01-04',
    applications: 4,
    websites: { total: 12, active_30_days: 9 },
    requests: {
        monthly: [
            { month: '2027-01', external: 1200, own: 300, subscriptions: 80 },
            { month: '2027-02', external: 900, own: 200, subscriptions: 60 },
        ],
    },
};

// Match by pathname: a glob such as **/statistics* would also catch statistics.php itself.
const isStatisticsApi = (url: URL): boolean => url.pathname.endsWith('/statistics');

test.describe('statistics page', () => {
    test('shows the figures, the chart and the tables', async ({ page }) => {
        await page.route(isStatisticsApi, route => route.fulfill({ json: summary }));
        await page.goto(`${BASE}/statistics.php`);
        await expect(page.locator('#statisticsFigures')).toContainText('2,100');
        await expect(page.locator('#statisticsChart .stat-month')).toHaveCount(2);
        await expect(page.locator('#statisticsYears tr')).toHaveCount(1);
        await page.locator('#statisticsChart .stat-month').first().hover();
        await expect(page.locator('#statisticsTooltip')).toContainText('1,200');
    });

    const NOT_AVAILABLE = 'Statistics are not available right now.';
    const expectNotice = async (page: Page): Promise<void> => {
        await expect(page.locator('#statisticsError')).toBeVisible();
        await expect(page.locator('#statisticsError')).toHaveText(NOT_AVAILABLE);
        await expect(page.locator('#statisticsFigures')).toBeEmpty();
        await expect(page.locator('#statisticsChart svg')).toHaveCount(0);
        await expect(page.locator('#statisticsChartCard')).toBeHidden();
        await expect(page.locator('#statisticsYearsCard')).toBeHidden();
        await expect(page.locator('#statisticsMonthsDetails')).toBeHidden();
    };

    test('shows a notice when the API has no statistics', async ({ page }) => {
        await page.route(isStatisticsApi, route =>
            route.fulfill({ status: 503, json: { detail: 'Usage statistics are not available' } }),
        );
        await page.goto(`${BASE}/statistics.php`);
        await expectNotice(page);
    });

    test('shows the same notice when the request fails', async ({ page }) => {
        await page.route(isStatisticsApi, route => route.abort());
        await page.goto(`${BASE}/statistics.php`);
        await expectNotice(page);
    });

    test('shows only the figures and one line when nothing has been counted', async ({ page }) => {
        await page.route(isStatisticsApi, route =>
            route.fulfill({
                json: { since: null, applications: 0, websites: { total: 0, active_30_days: 0 }, requests: { monthly: [] } },
            }),
        );
        await page.goto(`${BASE}/statistics.php`);
        await expect(page.locator('#statisticsFigures .card')).toHaveCount(3);
        await expect(page.locator('#statisticsFigures')).toContainText('Nothing has been counted yet.');
        await expect(page.locator('#statisticsFigures .stat-empty')).toHaveCount(1);
        await expect(page.locator('#statisticsLegend')).toBeEmpty();
        await expect(page.locator('#statisticsChartCard')).toBeHidden();
        await expect(page.locator('#statisticsYearsCard')).toBeHidden();
        await expect(page.locator('#statisticsMonthsDetails')).toBeHidden();
        await expect(page.locator('#statisticsError')).toBeHidden();
    });

    test('the tooltip follows keyboard focus and closes on Escape', async ({ page }) => {
        await page.route(isStatisticsApi, route => route.fulfill({ json: summary }));
        await page.goto(`${BASE}/statistics.php`);
        await page.locator('#statisticsChart .stat-month').first().focus();
        await expect(page.locator('#statisticsTooltip')).toBeVisible();
        await expect(page.locator('#statisticsTooltip')).toContainText('1,200');
        await page.keyboard.press('Escape');
        await expect(page.locator('#statisticsTooltip')).toBeHidden();
    });

    test('each month is a labelled image', async ({ page }) => {
        await page.route(isStatisticsApi, route => route.fulfill({ json: summary }));
        await page.goto(`${BASE}/statistics.php`);
        await expect(page.locator('#statisticsChart .stat-month').first()).toHaveAttribute(
            'aria-label',
            'January 2027: Websites and applications 1,200; Our own websites 300; Calendar subscriptions 80',
        );
    });

    test('on a phone the chart fits the screen and redraws when it turns', async ({ page }) => {
        const monthly = Array.from({ length: 36 }, (_, i) => {
            const d = new Date(Date.UTC(2027, i, 1));
            return { month: d.toISOString().slice(0, 7), external: 100 + i, own: 10, subscriptions: 1 };
        });
        await page.setViewportSize({ width: 390, height: 844 });
        await page.route(isStatisticsApi, route => route.fulfill({ json: { ...summary, requests: { monthly } } }));
        await page.goto(`${BASE}/statistics.php`);
        const chart = page.locator('#statisticsChart');
        await expect(chart.locator('.stat-chart-note')).toBeVisible();
        const shown = await chart.locator('.stat-month').count();
        expect(shown).toBeLessThan(36);
        await expect(chart.locator('.stat-month').last()).toHaveAttribute('data-month', '2029-12');
        // Nothing to scroll sideways: the drawing is no wider than its box, and the page no wider than the screen.
        expect(await chart.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        // Every month is still in the table.
        await expect(page.locator('#statisticsMonths tr')).toHaveCount(36);

        await page.setViewportSize({ width: 1280, height: 800 });
        await expect(chart.locator('.stat-month')).toHaveCount(36);
        await expect(chart.locator('.stat-chart-note')).toHaveCount(0);
    });

    test('the menu links to it', async ({ page }) => {
        await page.goto(`${BASE}/index.php`);
        await expect(page.locator('#topNavBar_Statistics a')).toHaveAttribute('href', './statistics.php');
    });
});
