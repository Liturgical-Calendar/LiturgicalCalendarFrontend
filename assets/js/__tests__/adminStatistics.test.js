/**
 * The admin statistics page: the pure renderers behind admin-statistics.js.
 *
 * Totals and component rows come from GET /admin/installations/summary. Component
 * names are set by whoever mints a key, so they are escaped like any other text.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderTotals, renderComponentRows, renderApplicationRows, renderUsageNote, escapeHtml } from '../admin-statistics-render.js';

const i18n = {
    locale: 'en',
    websites: 'Websites',
    activeWebsites: 'Active',
    newWebsites: 'New',
    blockedWebsites: 'Blocked',
    requests: 'Requests',
    noComponents: 'No components yet',
    never: 'Never',
    system: 'System',
    noApplications: 'No applications yet.',
    usageNote: 'Also %1$s subscription requests, %2$s without a key and %3$s from deleted keys.',
};

const component = (overrides = {}) => ({
    component: 'liturgy-of-the-day-react',
    active_keys: 1,
    versions: ['1.0.0', '1.1.0'],
    websites: 10,
    active_websites: 8,
    new_websites: 2,
    requests: 4000,
    ...overrides,
});

describe('renderTotals', () => {
    it('formats every total with its label', () => {
        const html = renderTotals({ websites: 1234, active_websites: 9, new_websites: 3, blocked_websites: 1, requests: 45210 }, i18n);
        expect(html).toContain('1,234');
        expect(html).toContain('45,210');
        for (const label of ['Websites', 'Active', 'New', 'Blocked', 'Requests']) {
            expect(html).toContain(label);
        }
    });
});

describe('renderComponentRows', () => {
    it('renders one row per component with its versions', () => {
        const html = renderComponentRows([component()], i18n);
        expect(html.match(/<tr/g)).toHaveLength(1);
        expect(html).toContain('liturgy-of-the-day-react');
        expect(html).toContain('1.0.0, 1.1.0');
        expect(html).toContain('4,000');
    });

    it('says so when there are no components', () => {
        const html = renderComponentRows([], i18n);
        expect(html).toContain('colspan="7"');
        expect(html).toContain('No components yet');
    });

    it('escapes component names and versions', () => {
        const html = renderComponentRows([component({ component: '<img src=x onerror=alert(1)>', versions: ['<b>1</b>'] })], i18n);
        expect(html).not.toContain('<img');
        expect(html).not.toContain('<b>');
        expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    });
});

describe('escapeHtml', () => {
    it('escapes the five HTML-significant characters', () => {
        expect(escapeHtml(`"&'<>`)).toBe('&quot;&amp;&#39;&lt;&gt;');
    });
});

describe('the page module', () => {
    const originalFetch = globalThis.fetch;
    const originalConfig = window.AdminStatisticsConfig;
    afterEach(() => {
        globalThis.fetch = originalFetch;
        window.AdminStatisticsConfig = originalConfig;
    });

    const page = `
        <select id="daysSelect"><option value="7">7</option><option value="30" selected>30</option></select>
        <span id="sinceNote"></span><button id="refreshBtn"></button>
        <div id="loadError" class="d-none"></div><div id="totalsRow"></div><table><tbody id="componentsTableBody"></tbody></table>
        <table><tbody id="applicationsTableBody"></tbody></table><div id="usageNote"></div>`;
    const stats = (applications = []) => new Response(JSON.stringify({
        days: 30, applications, components: [], routes: [], subscriptions: 2, anonymous: 3, deleted_keys: 4,
    }), { status: 200 });

    async function loadPage(fetchImpl) {
        vi.resetModules();
        document.body.innerHTML = page;
        window.AdminStatisticsConfig = { apiUrl: 'http://api.test', i18n: { ...i18n, loadFailed: 'Could not load statistics: %s', since: 'Since %s' } };
        globalThis.fetch = vi.fn(fetchImpl);
        await import('../admin-statistics.js');
        await vi.waitFor(() => expect(document.getElementById('refreshBtn').disabled).toBe(false));
    }

    it('shows the API problem detail when the load fails, and no stale table', async () => {
        await loadPage(async () => new Response(JSON.stringify({ status: 401, detail: 'Invalid or expired token' }), { status: 401 }));
        const error = document.getElementById('loadError');
        expect(error.classList.contains('d-none')).toBe(false);
        expect(error.textContent).toBe('Could not load statistics: Invalid or expired token');
        expect(document.getElementById('componentsTableBody').innerHTML).toBe('');
        expect(document.getElementById('applicationsTableBody').innerHTML).toBe('');
        expect(document.getElementById('usageNote').textContent).toBe('');
    });

    it('shows the error when only the applications route fails', async () => {
        await loadPage(async (url) => (url.includes('/admin/statistics')
            ? new Response(JSON.stringify({ status: 403, detail: 'Forbidden' }), { status: 403 })
            : new Response(JSON.stringify({ days: 30, totals: {}, components: [] }), { status: 200 })));
        expect(document.getElementById('loadError').textContent).toBe('Could not load statistics: Forbidden');
        expect(document.getElementById('componentsTableBody').innerHTML).toBe('');
    });

    it('shows an error text with replacement patterns as written', async () => {
        await loadPage(async () => new Response(JSON.stringify({ status: 422, detail: "costs $& and $' and $1" }), { status: 422 }));
        expect(document.getElementById('loadError').textContent).toBe("Could not load statistics: costs $& and $' and $1");
    });

    it('shows a network error the same way', async () => {
        await loadPage(async () => { throw new TypeError('Failed to fetch'); });
        expect(document.getElementById('loadError').textContent).toBe('Could not load statistics: Failed to fetch');
    });

    it('asks for the selected period with credentials and renders the result', async () => {
        await loadPage(async (url) => (url.includes('/admin/statistics')
            ? stats([{ id: 'a', name: 'Parish', owner_id: 'u1', is_system: false, requests: 12, last_used_at: null }])
            : new Response(JSON.stringify({
                days: 30, since: '2026-11-06',
                totals: { websites: 3, active_websites: 2, new_websites: 1, blocked_websites: 0, requests: 9 },
                components: [component()],
            }), { status: 200 })));
        expect(globalThis.fetch).toHaveBeenCalledWith('http://api.test/admin/statistics?days=30',
            expect.objectContaining({ credentials: 'include' }));
        expect(document.getElementById('applicationsTableBody').innerHTML).toContain('Parish');
        expect(document.getElementById('usageNote').textContent).toContain('2 subscription requests');
        expect(globalThis.fetch).toHaveBeenCalledWith('http://api.test/admin/installations/summary?days=30',
            expect.objectContaining({ credentials: 'include' }));
        expect(document.getElementById('loadError').classList.contains('d-none')).toBe(true);
        expect(document.getElementById('componentsTableBody').innerHTML).toContain('liturgy-of-the-day-react');
        expect(document.getElementById('sinceNote').textContent).toBe('Since November 6, 2026');
    });

    it('keeps the latest period when an earlier, slower load finishes last', async () => {
        const answer = (days, websites) => new Response(JSON.stringify({
            days, since: '2026-11-06',
            totals: { websites, active_websites: 0, new_websites: 0, blocked_websites: 0, requests: 0 },
            components: [],
        }), { status: 200 });
        let releaseSlow;
        await loadPage(async (url) => (url.includes('/admin/statistics') ? stats() : answer(30, 1)));
        globalThis.fetch = vi.fn(async (url) => {
            if (url.includes('/admin/statistics')) {
                return stats();
            }
            if (url.endsWith('days=365')) {
                return new Promise((resolve) => { releaseSlow = () => resolve(answer(365, 365)); });
            }
            return answer(7, 7);
        });
        const select = document.getElementById('daysSelect');
        select.innerHTML = '<option value="7">7</option><option value="365">365</option>';
        select.value = '365';
        select.dispatchEvent(new Event('change'));
        select.value = '7';
        select.dispatchEvent(new Event('change'));
        await vi.waitFor(() => expect(document.querySelector('#totalsRow .h4')?.textContent).toBe('7'));
        releaseSlow();
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(document.querySelector('#totalsRow .h4').textContent).toBe('7');
    });
});

describe('renderApplicationRows', () => {
    it('renders the heaviest first as given, escaping names', () => {
        const html = renderApplicationRows([
            { id: 'a', name: '<b>Parish</b>', owner_id: 'u1', is_system: false, requests: 4200, last_used_at: '2026-12-17T10:00:00+00:00' },
            { id: 'b', name: 'Quiet', owner_id: 'u2', is_system: false, requests: 3, last_used_at: null },
        ], i18n);
        expect(html.indexOf('&lt;b&gt;Parish')).toBeLessThan(html.indexOf('Quiet'));
        expect(html).not.toContain('<b>Parish');
        expect(html).toContain('4,200');
        expect(html).toContain('Never');
    });
    it('formats the last use and lists an idle application with 0 requests', () => {
        const iso = '2026-12-17T10:00:00+00:00';
        const html = renderApplicationRows([{ id: 'i', name: 'Idle', owner_id: 'u', is_system: false, requests: 0, last_used_at: iso }], i18n);
        expect(html).toContain(new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)));
        expect(html).not.toContain('Never');
        expect(html).toContain('Idle');
        expect(html).toContain('<td class="text-end">0</td>');
    });
    it('marks our own applications', () => {
        const html = renderApplicationRows([{ id: 's', name: 'Frontend', owner_id: 'u', is_system: true, requests: 1, last_used_at: null }], i18n);
        expect(html).toContain('System');
    });
    it('says so when no application made a request', () => {
        expect(renderApplicationRows([], i18n)).toContain('colspan="4"');
        expect(renderApplicationRows([], i18n)).toContain('No applications yet.');
    });
});

describe('renderUsageNote', () => {
    it('fills the three numbered placeholders', () => {
        expect(renderUsageNote({ subscriptions: 1200, anonymous: 5, deleted_keys: 0 }, i18n))
            .toBe('Also 1,200 subscription requests, 5 without a key and 0 from deleted keys.');
    });
});
