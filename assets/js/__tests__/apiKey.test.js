import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { withClientKey, keyedRequest } from '../apiKey.js';

const K = 'litclient_live_' + 'a'.repeat(64);
const BASE = 'http://localhost:8000/api/dev';

describe('withClientKey', () => {
    beforeEach(() => {
        globalThis.ClientKey = K;
        globalThis.BaseUrl = BASE;
    });
    afterEach(() => {
        delete globalThis.ClientKey;
        delete globalThis.BaseUrl;
    });

    it('adds the key to a bare API url', () => {
        expect(withClientKey(`${BASE}/calendars`)).toBe(`${BASE}/calendars?client_key=${K}`);
    });
    it('appends to an existing query', () => {
        expect(withClientKey(`${BASE}/calendar?year=2026`)).toBe(`${BASE}/calendar?year=2026&client_key=${K}`);
    });
    it('keeps the fragment last', () => {
        expect(withClientKey(`${BASE}/calendars#x`)).toBe(`${BASE}/calendars?client_key=${K}#x`);
    });
    it('does not add a second key', () => {
        const u = `${BASE}/calendars?client_key=other`;
        expect(withClientKey(u)).toBe(u);
    });
    it('allows GET, HEAD, POST in any case', () => {
        for (const m of ['get', 'HEAD', 'Post']) {
            expect(withClientKey(`${BASE}/calendars`, m)).toContain('client_key=');
        }
    });
    it('skips PUT, PATCH, DELETE', () => {
        for (const m of ['PUT', 'PATCH', 'DELETE']) {
            expect(withClientKey(`${BASE}/calendars`, m)).toBe(`${BASE}/calendars`);
        }
    });
    it('skips excluded routes', () => {
        for (const p of ['auth/me', 'admin/x', 'applications', 'applications/1', '_ops/x', 'health']) {
            expect(withClientKey(`${BASE}/${p}`)).toBe(`${BASE}/${p}`);
        }
    });
    it('skips other hosts and prefix lookalikes', () => {
        expect(withClientKey('https://example.com/calendars')).toBe('https://example.com/calendars');
        expect(withClientKey('http://localhost:8000/api/devx/calendars')).toBe('http://localhost:8000/api/devx/calendars');
    });
    it('returns input unchanged with no ClientKey', () => {
        globalThis.ClientKey = null;
        expect(withClientKey(`${BASE}/calendars`)).toBe(`${BASE}/calendars`);
        delete globalThis.ClientKey;
        expect(withClientKey(`${BASE}/calendars`)).toBe(`${BASE}/calendars`);
    });
});

describe('keyedRequest', () => {
    beforeEach(() => {
        globalThis.ClientKey = K;
        globalThis.BaseUrl = BASE;
    });
    afterEach(() => {
        delete globalThis.ClientKey;
        delete globalThis.BaseUrl;
    });

    it('keeps method, headers and body', async () => {
        const req = new Request(`${BASE}/calendars`, {
            method: 'POST',
            headers: { 'X-Test': '1', 'Content-Type': 'application/json' },
            body: '{"a":1}'
        });
        const out = keyedRequest(req);
        expect(out).not.toBe(req);
        expect(out.url).toBe(`${BASE}/calendars?client_key=${K}`);
        expect(out.method).toBe('POST');
        expect(out.headers.get('X-Test')).toBe('1');
        expect(await out.text()).toBe('{"a":1}');
    });
    it('returns the same request when no key applies', () => {
        const put = new Request(`${BASE}/calendars`, { method: 'PUT', body: 'x' });
        expect(keyedRequest(put)).toBe(put);
        const auth = new Request(`${BASE}/auth/me`);
        expect(keyedRequest(auth)).toBe(auth);
    });
});
