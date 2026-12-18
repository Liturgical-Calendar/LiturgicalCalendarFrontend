import { test, expect } from '@playwright/test';

/**
 * extending.js builds its reads as `new Request(...)` objects, not `fetch(url)`:
 * the missals index (choice=national) and the calendar GETs. They must carry the
 * key too, and a signed-in save (PUT/PATCH/DELETE) must not.
 *
 * Runs in `chromium-ci-auth`: extending.php redirects a signed-out visitor.
 */

const BASE = process.env.FRONTEND_URL || 'http://localhost:3000';
const API_BASE = `${process.env.API_PROTOCOL || 'http'}://${process.env.API_HOST || 'localhost'}:${process.env.API_PORT || '8000'}`;
const CLIENT_KEY = process.env.LITCAL_CLIENT_KEY || '';

test('extending.php?choice=national - Request-object reads carry the key, none sends it to /auth', async ({ page }) => {
    const seen: { method: string; url: string }[] = [];
    page.on('request', r => {
        if (r.url().startsWith(API_BASE)) seen.push({ method: r.method(), url: r.url() });
    });
    await page.goto(`${BASE}/extending.php?choice=national&calendar=IT`);
    await page.waitForLoadState('networkidle');

    const missals = seen.filter(r => r.method === 'GET' && new URL(r.url).pathname.startsWith('/missals'));
    expect(missals.length).toBeGreaterThan(0);
    for (const r of seen.filter(r => r.method === 'GET' && !/^\/(auth|admin|applications|_ops|health)(\/|$)/.test(new URL(r.url).pathname))) {
        expect(new URL(r.url).searchParams.get('client_key'), r.url).toBe(CLIENT_KEY);
    }
    for (const r of seen.filter(r => new URL(r.url).pathname.startsWith('/auth'))) {
        expect(new URL(r.url).searchParams.has('client_key'), r.url).toBe(false);
    }
});
