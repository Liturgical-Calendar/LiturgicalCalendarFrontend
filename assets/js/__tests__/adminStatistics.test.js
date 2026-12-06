/**
 * The admin statistics page: the pure renderers behind admin-statistics.js.
 *
 * Totals and component rows come from GET /admin/installations/summary. Component
 * names are set by whoever mints a key, so they are escaped like any other text.
 */
import { describe, it, expect, vi } from 'vitest';
import { renderTotals, renderComponentRows, escapeHtml } from '../admin-statistics-render.js';

const i18n = {
    locale: 'en',
    websites: 'Websites',
    activeWebsites: 'Active',
    newWebsites: 'New',
    blockedWebsites: 'Blocked',
    requests: 'Requests',
    noComponents: 'No components yet',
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
    const page = `
        <select id="daysSelect"><option value="7">7</option><option value="30" selected>30</option></select>
        <span id="sinceNote"></span><button id="refreshBtn"></button>
        <div id="loadError" class="d-none"></div><div id="totalsRow"></div><table><tbody id="componentsTableBody"></tbody></table>`;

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
        await loadPage(async () => new Response(JSON.stringify({
            days: 30, since: '2026-11-06',
            totals: { websites: 3, active_websites: 2, new_websites: 1, blocked_websites: 0, requests: 9 },
            components: [component()],
        }), { status: 200 }));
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
        await loadPage(async () => answer(30, 1));
        globalThis.fetch = vi.fn(async (url) => (url.endsWith('days=365')
            ? new Promise((resolve) => { releaseSlow = () => resolve(answer(365, 365)); })
            : answer(7, 7)));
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
