import { test, expect, Page, Request } from '@playwright/test';
import { clientKeyMissingReason } from '../support/serverKeys';

/**
 * Every browser read of a keyed API route carries the public client key
 * (`client_key`), and nothing sent to `/auth/*` does.
 *
 * Needs LITCAL_CLIENT_KEY in the frontend server's environment (see
 * playwright.config.ts and .github/workflows/e2e.yml). The key itself is a
 * well-formed dummy: with the API's switch off it lets any request through, so
 * these tests observe what the browser SENDS, which is the frontend's whole job.
 */

const BASE = process.env.FRONTEND_URL || 'http://localhost:3000';
const API_BASE = `${process.env.API_PROTOCOL || 'http'}://${process.env.API_HOST || 'localhost'}:${process.env.API_PORT || '8000'}`;
export const CLIENT_KEY = process.env.LITCAL_CLIENT_KEY || '';

// Mirrors UNKEYED_ROUTES in assets/js/apiKey.js, the rule under test.
const UNKEYED_ROUTES = ['auth', 'admin', 'applications', '_ops', 'health'];

const routeOf = (url: string): string => new URL(url).pathname.replace(/^\/+/, '').split('/')[0];
const isApi = (url: string): boolean => url.startsWith(`${API_BASE}/`) || url === API_BASE;

/** Collects every request the page makes to the API while `action` runs. */
async function observe(page: Page, action: () => Promise<void>): Promise<Request[]> {
    const seen: Request[] = [];
    page.on('request', request => {
        if (isApi(request.url())) seen.push(request);
    });
    await action();
    await page.waitForLoadState('networkidle');
    return seen;
}

function assertKeyRule(seen: Request[]): void {
    const keyed = seen.filter(
        r => ['GET', 'HEAD', 'POST'].includes(r.method()) && !UNKEYED_ROUTES.includes(routeOf(r.url())),
    );
    expect(keyed.length, 'the page made no keyed API request at all').toBeGreaterThan(0);
    for (const request of keyed) {
        // OPTIONS preflights are not in the list (method filter above); only the real requests are.
        expect(new URL(request.url()).searchParams.get('client_key'), `${request.method()} ${request.url()}`).toBe(CLIENT_KEY);
    }
    for (const request of seen.filter(r => routeOf(r.url()) === 'auth')) {
        expect(new URL(request.url()).searchParams.has('client_key'), `${request.method()} ${request.url()}`).toBe(false);
    }
}

test.describe('api keys - pages send the client key on keyed reads', () => {
    let skipReason: string | null = null;
    test.beforeAll(async ({ request }) => {
        expect(CLIENT_KEY, 'LITCAL_CLIENT_KEY must be set for the e2e run').toMatch(/^litclient_(live|test)_[0-9a-f]{64}$/);
        skipReason = await clientKeyMissingReason(request);
    });
    test.beforeEach(() => {
        test.skip(skipReason !== null, skipReason ?? '');
    });

    test('the page configuration carries the key', async ({ page }) => {
        await page.goto(`${BASE}/index.php`);
        // ClientKey is a script-scope const (layout/footer.php), so it is reachable by name, not as window.ClientKey.
        expect(await page.evaluate('ClientKey')).toBe(CLIENT_KEY);
    });

    test('index.php (ApiClient from the library)', async ({ page }) => {
        const seen = await observe(page, async () => {
            await page.goto(`${BASE}/index.php`);
        });
        assertKeyRule(seen);
    });

    test('usage.php (library calls; subscription addresses stay keyless)', async ({ page }) => {
        const seen = await observe(page, async () => {
            await page.goto(`${BASE}/usage.php`);
            await page.click('button[data-bs-target="#calSubscription"]');
            await page.waitForSelector('#calendarSelect', { state: 'visible' });
        });
        assertKeyRule(seen);
        const url = (await page.locator('#calSubscriptionUrlWrapper code').textContent()) ?? '';
        expect(url).not.toContain('client_key');
    });

    test('statistics.php (the public figures)', async ({ page }) => {
        await page.route(url => url.pathname.endsWith('/statistics'), route =>
            route.fulfill({ json: { since: null, applications: 0, websites: { total: 0, active_30_days: 0 }, requests: { monthly: [] } } }),
        );
        const seen = await observe(page, async () => {
            await page.goto(`${BASE}/statistics.php`);
            await page.waitForSelector('#statisticsFigures .card');
        });
        expect(seen.filter(r => routeOf(r.url()) === 'statistics').length, 'no /statistics request').toBeGreaterThan(0);
        assertKeyRule(seen);
    });

    test('liturgyOfAnyDay.php (DayViewer)', async ({ page }) => {
        const seen = await observe(page, async () => {
            await page.goto(`${BASE}/liturgyOfAnyDay.php`);
            await page.waitForSelector('#calendarSelect', { state: 'visible', timeout: 20000 });
        });
        assertKeyRule(seen);
    });

    test('index.php explorer: the shown address is keyless, the button carries the key, a note points to the dashboard', async ({ page }) => {
        await page.goto(`${BASE}/index.php`);
        const builder = page.locator('#requestUrlBuilder');
        await builder.waitFor({ state: 'attached', timeout: 20000 });
        const shown = (await builder.innerText()).trim();
        expect(shown).toContain('/calendar');
        expect(shown).not.toContain('client_key');
        const href = (await builder.locator('a').first().getAttribute('href')) ?? '';
        expect(new URL(href).searchParams.get('client_key')).toBe(CLIENT_KEY);
        const note = page.locator('#apiKeyNote');
        await expect(note).toContainText('Requests to the API need a key.');
        await expect(note.locator('a')).toHaveAttribute('href', /developer-dashboard\.php$/);
    });

    test('index.php: the Dates of Easter button carries the key (a top-level link cannot add a header)', async ({ page }) => {
        await page.goto(`${BASE}/index.php`);
        const href = (await page.locator('#easterApiLink').getAttribute('href')) ?? '';
        const url = new URL(href);
        expect(url.pathname).toMatch(/\/easter\/?$/);
        expect(url.searchParams.get('client_key')).toBe(CLIENT_KEY);
    });

    test('easter.php renders the dates its server fetched with the system key, and shows no system key', async ({ page }) => {
        // easter.php asks the API for the dates in PHP, before it sends any HTML. With the API's
        // switch on, that request succeeds only if the frontend server sends its X-Api-Key.
        const response = await page.request.get(`${BASE}/easter.php`);
        expect(response.status()).toBe(200);
        const html = await response.text();
        expect(html, 'easter.php could not fetch the dates from the API').not.toContain('Error fetching Easter dates');
        expect(html).toContain('id="EasterTableContainer"');
        expect(html).not.toMatch(/litcal_(live|test)_[0-9a-f]{32}/);
    });
});
