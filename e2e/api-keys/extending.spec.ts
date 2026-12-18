import { test, expect } from '../fixtures';
import type { Route } from '@playwright/test';
import { clientKeyMissingReason } from '../support/serverKeys';

/**
 * extending.js builds its reads as `new Request(...)` objects, not `fetch(url)`:
 * the missals index (choice=national) and the calendar GETs. They must carry the
 * key too, and a signed-in save (PUT/PATCH/DELETE) must not.
 *
 * Runs in `chromium-ci-auth`: extending.php redirects a signed-out visitor.
 * Writes are stubbed (fulfilled in the browser), so nothing reaches the API's disk.
 */

const FRONTEND = process.env.FRONTEND_URL || 'http://localhost:3000';
const CLIENT_KEY = process.env.LITCAL_CLIENT_KEY || '';

const UNKEYED = /^\/(auth|admin|applications|_ops|health)(\/|$)/;
const READ_METHODS = ['GET', 'HEAD', 'POST'];
const WRITE_METHODS = ['PUT', 'PATCH', 'DELETE'];

const hasKey = (url: string): boolean => new URL(url).searchParams.has('client_key');

test.describe('api keys - extending.php (Request objects and signed-in writes)', () => {
    let skipReason: string | null = null;
    test.beforeAll(async ({ request }) => {
        expect(CLIENT_KEY, 'LITCAL_CLIENT_KEY must be set for the e2e run').toMatch(/^litclient_(live|test)_[0-9a-f]{64}$/);
        skipReason = await clientKeyMissingReason(request);
    });
    test.beforeEach(() => {
        test.skip(skipReason !== null, skipReason ?? '');
    });

    test('Request-object reads carry the key, writes and /auth do not', async ({ page, extendingPage }) => {
        const seen: { method: string; url: string }[] = [];
        page.on('request', r => {
            // The API is the page's other local origin (CDNs are not local); matching on loopback host rather than an
            // exact base URL means 127.0.0.1 vs localhost can never hide a request.
            const u = new URL(r.url());
            if (u.origin !== new URL(FRONTEND).origin && ['localhost', '127.0.0.1'].includes(u.hostname) && u.port === (process.env.API_PORT || '8000')) seen.push({ method: r.method(), url: r.url() });
        });

        // Stub every write to the data endpoint: the save is real (driven through the UI),
        // but the API never sees it. A fulfilled cross-origin response still needs CORS headers.
        await page.route('**/data/**', async (route: Route) => {
            const method = route.request().method();
            // For credentialed requests `*` is literal, so echo what the preflight asked for.
            const cors = {
                'access-control-allow-origin': new URL(FRONTEND).origin,
                'access-control-allow-credentials': 'true',
                'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
                'access-control-allow-headers': route.request().headers()['access-control-request-headers'] ?? 'content-type',
            };
            if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
            if (WRITE_METHODS.includes(method)) {
                return route.fulfill({
                    status: 200,
                    headers: cors,
                    contentType: 'application/json',
                    body: JSON.stringify({ success: 'stubbed', disposition: 'applied' }),
                });
            }
            return route.continue();
        });

        await extendingPage.goToNationalCalendar();
        await extendingPage.selectCalendar('#nationalCalendarName', 'US');
        await page.waitForLoadState('networkidle');
        const save = page.locator('#serializeNationalCalendarData');
        await expect(save).toBeEnabled({ timeout: 15000 });
        await extendingPage.dismissToasts();
        await save.click();
        await expect.poll(() => seen.filter(r => WRITE_METHODS.includes(r.method)).length, { timeout: 15000 }).toBeGreaterThan(0);

        // Reads: the missals index and the calendar definition are both `new Request(...)` in extending.js.
        const keyedReads = seen.filter(r => READ_METHODS.includes(r.method) && !UNKEYED.test(new URL(r.url).pathname));
        expect(keyedReads.filter(r => new URL(r.url).pathname.startsWith('/missals')).length).toBeGreaterThan(0);
        expect(keyedReads.filter(r => new URL(r.url).pathname.startsWith('/data')).length).toBeGreaterThan(0);
        for (const r of keyedReads) {
            expect(new URL(r.url).searchParams.get('client_key'), `${r.method} ${r.url}`).toBe(CLIENT_KEY);
        }

        // Writes: the save was a PUT/PATCH and must never carry the key.
        for (const r of seen.filter(r => WRITE_METHODS.includes(r.method))) {
            expect(hasKey(r.url), `${r.method} ${r.url}`).toBe(false);
        }
        for (const r of seen.filter(r => UNKEYED.test(new URL(r.url).pathname))) {
            expect(hasKey(r.url), `${r.method} ${r.url}`).toBe(false);
        }
    });
});
