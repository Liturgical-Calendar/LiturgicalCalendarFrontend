import { test, expect, Request } from '@playwright/test';
import fs from 'fs';
import path from 'path';

/**
 * examples.php: the JavaScript examples send their own public client key, and the secret
 * system key (LITCAL_API_KEY) never reaches a browser, neither in the page's HTML nor in any
 * script it loads.
 *
 * Needs LITCAL_EXAMPLES_CLIENT_KEY and LITCAL_API_KEY in the frontend server's environment
 * (playwright.config.ts, .github/workflows/e2e.yml) and an `examples/` checkout.
 */

const BASE = process.env.FRONTEND_URL || 'http://localhost:3000';
const API_BASE = `${process.env.API_PROTOCOL || 'http'}://${process.env.API_HOST || 'localhost'}:${process.env.API_PORT || '8000'}`;
const EXAMPLES_CLIENT_KEY = process.env.LITCAL_EXAMPLES_CLIENT_KEY || '';
const SYSTEM_KEY = process.env.LITCAL_API_KEY || '';
// `litcal_` + live|test: a client key is `litclient_...`, which does not contain this.
const SYSTEM_KEY_SHAPE = /litcal_(live|test)_[0-9a-f]{32}/;
const UNKEYED_ROUTES = ['auth', 'admin', 'applications', '_ops', 'health'];
const routeOf = (url: string): string => new URL(url).pathname.replace(/^\/+/, '').split('/')[0];
const isApi = (url: string): boolean => url.startsWith(`${API_BASE}/`) || url === API_BASE;

const examplesPresent = fs.existsSync(path.resolve(__dirname, '../../examples/javascript/main.js'));
const EXAMPLES = ['JavaScript', 'FullCalendar', 'FullCalendarMessages', 'PHP'];

test.describe('api keys - examples', () => {
    test.beforeAll(() => {
        expect(EXAMPLES_CLIENT_KEY, 'LITCAL_EXAMPLES_CLIENT_KEY must be set for the e2e run').toMatch(/^litclient_(live|test)_[0-9a-f]{64}$/);
        expect(SYSTEM_KEY, 'LITCAL_API_KEY must be set for the e2e run').toMatch(/^litcal_(live|test)_[0-9a-f]{32}$/);
        expect(EXAMPLES_CLIENT_KEY).not.toMatch(SYSTEM_KEY_SHAPE);
    });

    for (const example of EXAMPLES) {
        test(`${example}: neither the page nor any script it loads contains a system key`, async ({ page }) => {
            const bodies: Array<{ url: string; text: string }> = [];
            page.on('response', async response => {
                const type = response.headers()['content-type'] || '';
                const url = response.url();
                if (url.startsWith(BASE) && (type.includes('javascript') || type.includes('html'))) {
                    bodies.push({ url, text: await response.text().catch(() => '') });
                }
            });
            await page.goto(`${BASE}/examples.php?example=${example}`);
            await page.waitForLoadState('networkidle');
            bodies.push({ url: 'rendered DOM', text: await page.content() });

            expect(bodies.length).toBeGreaterThan(1);
            for (const { url, text } of bodies) {
                expect(text.includes(SYSTEM_KEY), `${url} contains the system key value`).toBe(false);
                expect(text, `${url} contains a system-key-shaped string`).not.toMatch(SYSTEM_KEY_SHAPE);
            }
        });
    }

    test('the page carries the examples client key, not the site one', async ({ page }) => {
        await page.goto(`${BASE}/examples.php?example=JavaScript`);
        expect(await page.evaluate('ExamplesClientKey')).toBe(EXAMPLES_CLIENT_KEY);
    });

    for (const example of ['JavaScript', 'FullCalendar']) {
        test(`${example}: keyed API requests carry the examples client key`, async ({ page }) => {
            test.skip(!examplesPresent, 'examples/ is not checked out');
            const seen: Request[] = [];
            page.on('request', request => {
                if (isApi(request.url())) seen.push(request);
            });
            await page.goto(`${BASE}/examples.php?example=${example}`);
            await page.waitForLoadState('networkidle');

            const keyed = seen.filter(r => ['GET', 'HEAD', 'POST'].includes(r.method()) && !UNKEYED_ROUTES.includes(routeOf(r.url())));
            expect(keyed.length, 'the example made no keyed API request').toBeGreaterThan(0);
            for (const request of keyed) {
                expect(new URL(request.url()).searchParams.get('client_key'), `${request.method()} ${request.url()}`).toBe(EXAMPLES_CLIENT_KEY);
                expect(request.headers()['x-api-key'], `${request.url()} must not carry a system key`).toBeUndefined();
            }
        });
    }
});
