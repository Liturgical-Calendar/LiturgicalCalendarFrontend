import { test, expect } from '@playwright/test';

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

    test('shows a notice when the API has no statistics', async ({ page }) => {
        await page.route(isStatisticsApi, route =>
            route.fulfill({ status: 503, json: { detail: 'Usage statistics are not available' } }),
        );
        await page.goto(`${BASE}/statistics.php`);
        await expect(page.locator('#statisticsError')).toBeVisible();
        await expect(page.locator('#statisticsChart svg')).toHaveCount(0);
    });

    test('the menu links to it', async ({ page }) => {
        await page.goto(`${BASE}/index.php`);
        await expect(page.locator('#topNavBar_Statistics a')).toHaveAttribute('href', './statistics.php');
    });
});
