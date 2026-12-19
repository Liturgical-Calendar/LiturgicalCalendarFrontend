import { test, expect, Request } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { examplesKeyMissingReason } from '../support/serverKeys';

/**
 * examples.php: the JavaScript examples send their own public client key, and the secret
 * system key (LITCAL_API_KEY) never reaches a browser.
 *
 * Runs everywhere (CI included, which has no `examples/` checkout): examples.php's own output,
 * its HTML and the same-origin scripts it loads, holds no system key and prints ExamplesClientKey.
 * Runs only with `examples/` checked out AND served by the frontend server (a local `php -S` with it
 * symlinked, or a container with it mounted; the docker image does not hold it): the examples'
 * own scripts and the PHP include are scanned for the system key, and the JavaScript examples'
 * API requests are asserted to carry the examples client key. Those tests skip otherwise.
 *
 * Needs LITCAL_EXAMPLES_CLIENT_KEY and LITCAL_API_KEY in the frontend server's environment
 * (playwright.config.ts, .github/workflows/e2e.yml).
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

const examplesCheckedOut = fs.existsSync(path.resolve(__dirname, '../../examples/javascript/main.js'));
// Whether the frontend server serves them: checked out here is not enough when the server is the
// docker stack's frontend, whose image does not hold the (symlinked) examples/. Set in beforeAll.
let examplesPresent = false;
// Set when the server holds no examples client key and the spec's is only the config fallback.
let examplesKeySkip: string | null = null;
const EXAMPLES = ['JavaScript', 'FullCalendar', 'FullCalendarMessages', 'PHP'];

test.describe('api keys - examples', () => {
    test.beforeAll(async ({ request }) => {
        if (examplesCheckedOut) {
            // A missing file is answered by the site's own fallback page, so check the type.
            const script = await request.get(`${BASE}/examples/javascript/main.js`);
            examplesPresent = script.ok() && (script.headers()['content-type'] || '').includes('javascript');
        }
        examplesKeySkip = await examplesKeyMissingReason(request);
        expect(EXAMPLES_CLIENT_KEY, 'LITCAL_EXAMPLES_CLIENT_KEY must be set for the e2e run').toMatch(/^litclient_(live|test)_[0-9a-f]{64}$/);
        expect(SYSTEM_KEY, 'LITCAL_API_KEY must be set for the e2e run').toMatch(/^litcal_(live|test)_[0-9a-f]{32}$/);
        expect(EXAMPLES_CLIENT_KEY).not.toMatch(SYSTEM_KEY_SHAPE);
    });

    for (const example of EXAMPLES) {
        test(`${example}: neither the page nor any script it loads contains a system key`, async ({ page }) => {
            // Without examples/ only the JavaScript case is checked: it is examples.php's own output.
            test.skip(!examplesPresent && example !== 'JavaScript', 'examples/ is not served: its scripts and the PHP include are not checked');
            const pending: Array<Promise<{ url: string; text: string }>> = [];
            page.on('response', response => {
                const type = response.headers()['content-type'] || '';
                const url = response.url();
                if (url.startsWith(BASE) && (type.includes('javascript') || type.includes('html'))) {
                    pending.push(response.text().then(text => ({ url, text }), () => ({ url, text: '' })));
                }
            });
            await page.goto(`${BASE}/examples.php?example=${example}`);
            await page.waitForLoadState('networkidle');
            const bodies = await Promise.all(pending);
            bodies.push({ url: 'rendered DOM', text: await page.content() });

            expect(bodies.length).toBeGreaterThan(1);
            for (const { url, text } of bodies) {
                expect(text.includes(SYSTEM_KEY), `${url} contains the system key value`).toBe(false);
                expect(text, `${url} contains a system-key-shaped string`).not.toMatch(SYSTEM_KEY_SHAPE);
            }
        });
    }

    test('the page carries the examples client key, not the site one', async ({ page }) => {
        test.skip(examplesKeySkip !== null, examplesKeySkip ?? '');
        await page.goto(`${BASE}/examples.php?example=JavaScript`);
        expect(await page.evaluate('ExamplesClientKey')).toBe(EXAMPLES_CLIENT_KEY);
        expect(await page.content()).toContain('const ExamplesClientKey');
    });

    for (const example of ['JavaScript', 'FullCalendar']) {
        test(`${example}: keyed API requests carry the examples client key`, async ({ page }) => {
            test.skip(!examplesPresent, 'examples/ is not served by the frontend server');
            test.skip(examplesKeySkip !== null, examplesKeySkip ?? '');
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
