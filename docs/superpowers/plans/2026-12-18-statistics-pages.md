# Statistics Pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.
> Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show the API's usage statistics on the frontend: applications and their requests on the admin statistics page (PR #660), and a new public
`statistics.php` with the headline figures, a monthly chart and the same figures as tables.

**Architecture:** Two pull requests. **PR A** finishes #660 on its branch `feat/admin-statistics` (worktree `worktrees/frontend-admin-statistics`): the page
already reads `GET /admin/installations/summary`; it also reads `GET /admin/statistics?days=` (cookie auth, no key) for the same period and renders an
applications table. **PR B** is a new branch `feat/public-statistics` from `development` **after frontend #693 has merged** (it needs `assets/js/apiKey.js`):
`statistics.php` reads `GET /statistics` from the browser with the public client key. Every renderer is a pure function in a `*-render.js` module tested
with Vitest; the page modules only fetch and write to the DOM.

**Tech Stack:** PHP 8.4 pages with gettext, Bootstrap 5 (sb-admin), ES modules, Vitest + jsdom, Playwright (`chromium-ci` for the public page).

**Spec:** `LiturgicalCalendarAPI/docs/superpowers/specs/2026-12-17-required-api-keys-design.md`, sections "Statistics routes" and "Frontend" (the last two
bullets), step 4 of "Order of work". The API side (API #1183) is merged; its OpenAPI schemas `StatisticsResponse` and `AdminStatisticsResponse` are the
contract.

## Global Constraints

- `GET /statistics` answers `{since: "YYYY-MM-DD"|null, applications: int, websites: {total, active_30_days}, requests: {monthly: [{month: "YYYY-MM",
  external, own, subscriptions}]}}`. `monthly` has one entry per month, without gaps, from `since`'s month to the current month; it is `[]` when `since`
  is null. It may answer 503 (no database).
- `GET /admin/statistics?days=N` (1–365, default 30) answers `{days, applications: [{id, name, owner_id, is_system, requests, last_used_at|null}],
  components, routes, subscriptions, anonymous, deleted_keys}`; `applications` is already sorted heaviest first. Admin only, `credentials: 'include'`.
- Spec, public page: "three figures (applications, websites, requests since the start), a chart by month, totals by year, and the same figures as
  tables. Subscriptions and our own traffic are shown apart. Translated like the other pages." Linked from the menu.
- Spec: "`own` is the project's own traffic … Showing it apart keeps the public figure honest." So the headline "requests since the start" is the
  sum of `external` only; `own` and `subscriptions` are shown as their own figures, never added into it.
- Spec, admin page: "adds applications and their requests, the heaviest users first."
- Names of applications are chosen by their owners: escape every API string (reuse `escapeHtml` from `admin-statistics-render.js`).
- Browser fetch of `/statistics`: `fetch(withClientKey(`${BaseUrl}/statistics`), { credentials: 'omit', headers: { Accept: 'application/json' } })`
  (public route, wildcard CORS; `withClientKey` and `BaseUrl` come from #693).
- Gettext with numbered placeholders when there is more than one (`%1$s`, `%2$s`); every new page is added to the `xgettext` file list in
  `.github/workflows/main.yml` (line 25) and whitelisted in `.gitignore` (`!statistics.php`).
- Chart (dataviz skill): stacked columns by month, bottom to top `external` `#257de0`, `own` `#f47230`, `subscriptions` `#00b894` (validated default
  slots 1–3, light mode only: the site has no dark mode). One y axis starting at 0, recessive grid, 2px white gap between segments, legend with the three
  names, a hover/focus tooltip per month, and the table view. Text in the text colours, never the series colour.
- Dates: parse `YYYY-MM` as `${month}-01T00:00:00+00:00` and format with `Intl.DateTimeFormat(locale, {…, timeZone: 'UTC'})`.
- Commits signed (`. ~/.keychain/MissioDigitalis-sh` then `git commit -S`), never `--no-verify`, PRs to `development`, one push per round of fixes.

## Review Focus

1. **No figures yet** (`since: null`, `monthly: []`; production starts empty at v6.0): the public page shows zeros and one "No requests have been
   counted yet." line, no empty chart, no `NaN`. → Task 2 test `renders the empty state when nothing has been counted`.
2. **The API answers 503** (no database) or the network fails: a translated "Statistics are not available right now." alert, the figures and chart left
   empty, nothing raw. → Task 3 e2e `shows a notice when the API has no statistics`.
3. **A long history** (36 months): the chart stays inside its card (SVG `viewBox`, `width="100%"`) and the x labels do not collide: label every month up
   to 12 months, else only Januaries and the first month. → Task 2 test `labels only Januaries and the first month past 12 months`.
4. **All-zero months and a single huge month**: the y scale never divides by zero (max 0 → axis 0–1 with no ticks above 0) and ticks are round numbers.
   → Task 2 tests `draws an all-zero history without NaN` and `rounds the axis maximum up to a nice number`.
5. **An application that never made a request** (`last_used_at: null`, `requests: 0`) and **our own applications** (`is_system: true`): "Never" in the
   last-used column, and a "System" badge so the admin does not read our traffic as a customer's. → Task 1 tests.

---

## PR A: finish #660 (branch `feat/admin-statistics`)

### Task 1: Applications on the admin statistics page

**Files:**

- Modify: `assets/js/admin-statistics-render.js` (add `renderApplicationRows`, `renderUsageNote`)
- Modify: `assets/js/admin-statistics.js` (second fetch, same period, same `latestLoad` guard)
- Modify: `admin-statistics.php` (applications card, i18n keys, docblock naming both routes)
- Modify: `.github/workflows/main.yml` line 25 (add `admin-statistics.php` to the `xgettext` list: the open CodeRabbit thread on #660)
- Test: `assets/js/__tests__/adminStatistics.test.js`

**Interfaces:**

- Produces: `renderApplicationRows(applications: Array<{id, name, owner_id, is_system, requests, last_used_at}>, i18n): string` (rows for a 4-column
  table: name with a `System` badge when `is_system`, owner id in `<code>`, requests right-aligned, last used as a localized date-time or
  `i18n.never`; one `colspan="4"` row with `i18n.noApplications` when empty).
- Produces: `renderUsageNote({subscriptions, anonymous, deleted_keys}, i18n): string` (one sentence from `i18n.usageNote`, a template with `%1$s`
  subscriptions, `%2$s` anonymous requests, `%3$s` requests by deleted keys, numbers formatted for `i18n.locale`).

- [ ] **Step 1: Write the failing tests** in `adminStatistics.test.js`, with `i18n` extended by `never: 'Never'`, `system: 'System'`,
  `noApplications: 'No application has made a request in this period.'`, `usageNote: 'Also %1$s subscription requests, %2$s without a key and %3$s from deleted keys.'`:

    ```js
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
        it('marks our own applications', () => {
            const html = renderApplicationRows([{ id: 's', name: 'Frontend', owner_id: 'u', is_system: true, requests: 1, last_used_at: null }], i18n);
            expect(html).toContain('System');
        });
        it('says so when no application made a request', () => {
            expect(renderApplicationRows([], i18n)).toContain('colspan="4"');
            expect(renderApplicationRows([], i18n)).toContain('No application has made a request');
        });
    });
    describe('renderUsageNote', () => {
        it('fills the three numbered placeholders', () => {
            expect(renderUsageNote({ subscriptions: 1200, anonymous: 5, deleted_keys: 0 }, i18n))
                .toBe('Also 1,200 subscription requests, 5 without a key and 0 from deleted keys.');
        });
    });
    ```

- [ ] **Step 2: Run** `yarn test:unit assets/js/__tests__/adminStatistics.test.js`. Expected: FAIL, the two functions are not exported.
- [ ] **Step 3: Implement both renderers** in `admin-statistics-render.js`, reusing `escapeHtml` and `formatNumber`; format `last_used_at` with
  `Intl.DateTimeFormat(i18n.locale, { dateStyle: 'medium', timeStyle: 'short' })` (local time is right for an instant). Fill placeholders with a function
  replacer, as `fill()` in the page module does, so `$&` in a value is not read as a pattern.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Wire the page.** In `admin-statistics.php` add, after the components card, a card "Applications" (`fa-key` icon) with a table
  (Application, Owner, Requests, Last used) whose body is `#applicationsTableBody`, and a `card-footer small text-muted` `#usageNote`. Add the i18n keys
  of Step 1 to `window.AdminStatisticsConfig.i18n`, each with a `translators:` comment where a placeholder is used. In `admin-statistics.js`, `load()`
  fetches both routes with `Promise.all` for the selected `days`; a failure of either shows the existing error alert; only the latest load writes
  (`isLatest()`), and `showError` also empties the new table and note. Update both modules' and the page's docblocks to name both routes.
- [ ] **Step 6: Translations list.** Add `admin-statistics.php` to the `xgettext` file list in `.github/workflows/main.yml` after `admin-changes.php`.
- [ ] **Step 7: Verify.** `yarn test:unit`, `yarn lint`, `composer lint`, `composer analyse`, `composer lint:md` all pass. Then on the local stack with an
  admin login, open `admin-statistics.php`, switch the period, and see the applications table fill (take a screenshot; an empty table with the
  "No application…" row is acceptable on a fresh stack).
- [ ] **Step 8: Commit** `feat(admin): applications and their requests on the statistics page`, push, then reply on the CodeRabbit thread on
  `admin-statistics.php` that the page is now in the `xgettext` list, and resolve it.

---

## PR B: public statistics page (branch `feat/public-statistics`, from `development` after #693 merged)

### Task 2: Pure renderers for the public figures, chart and tables

**Files:**

- Create: `assets/js/statistics-render.js`
- Test: `assets/js/__tests__/statistics.test.js`

**Interfaces:**

- Produces: `escapeHtml(value): string` — import it from `./admin-statistics-render.js` only if PR A has merged; otherwise copy the five-character
  version with the same map (do not add a third copy anywhere else).
- Produces: `sumRequests(monthly): {external: number, own: number, subscriptions: number}`.
- Produces: `yearlyTotals(monthly): Array<{year: string, external, own, subscriptions}>` (years ascending).
- Produces: `niceMax(value: number): number` — the smallest of 1, 2, 2.5, 5 × 10ⁿ that is ≥ `value`; `niceMax(0) === 1`.
- Produces: `renderFigures(summary, i18n): string` — three cards: applications, websites (with "%1$s active in the last 30 days" under it), requests
  since the start (= `sumRequests().external`), and below them one line "Our own websites made %1$s requests and calendar subscriptions %2$s."
- Produces: `renderMonthlyChart(monthly, i18n): string` — an `<svg viewBox="0 0 W H" width="100%" role="img" aria-labelledby=…>` with a `<title>` from
  `i18n.chartTitle`, y gridlines at 0, ½ and 1 × `niceMax(max column total)` with formatted labels, one `<g class="stat-month" data-month="YYYY-MM"
  data-external=… data-own=… data-subscriptions=… tabindex="0">` per month holding its stacked `<rect>`s (fills from Global Constraints, white
  `stroke-width="2"` gap) and a transparent full-height hit `<rect>`, and the month labels; `''` when `monthly` is empty.
- Produces: `renderLegend(i18n): string`, `renderYearRows(yearly, i18n): string`, `renderMonthRows(monthly, i18n): string` (4 columns: period,
  external, own, subscriptions).
- `i18n` keys used: `locale`, `applications`, `websites`, `activeWebsites`, `requestsSinceStart`, `ownAndSubscriptions`, `external`, `own`,
  `subscriptions`, `chartTitle`, `nothingCounted`, `since`.

- [ ] **Step 1: Write the failing tests:**

    ```js
    const months = (n, start = [2027, 1]) => Array.from({ length: n }, (_, i) => {
        const d = new Date(Date.UTC(start[0], start[1] - 1 + i, 1));
        return { month: d.toISOString().slice(0, 7), external: 10 * (i + 1), own: 5, subscriptions: 1 };
    });
    it('sums each kind apart', () => expect(sumRequests(months(3))).toEqual({ external: 60, own: 15, subscriptions: 3 }));
    it('totals by year', () => expect(yearlyTotals(months(14, [2026, 12])).map((y) => y.year)).toEqual(['2026', '2027', '2028']));
    it('rounds the axis maximum up to a nice number', () => {
        expect([0, 1, 7, 26, 2400, 2600].map(niceMax)).toEqual([1, 1, 10, 50, 2500, 5000]);
    });
    it('keeps own traffic out of the headline', () => {
        const html = renderFigures({ applications: 4, websites: { total: 12, active_30_days: 9 }, since: '2027-01-01', requests: { monthly: months(2) } }, i18n);
        expect(html).toContain('30'); // external 10 + 20
        expect(html).not.toContain('40'); // never external + own
    });
    it('renders the empty state when nothing has been counted', () => {
        const summary = { applications: 0, websites: { total: 0, active_30_days: 0 }, since: null, requests: { monthly: [] } };
        expect(renderFigures(summary, i18n)).toContain(i18n.nothingCounted);
        expect(renderMonthlyChart([], i18n)).toBe('');
    });
    it('draws an all-zero history without NaN', () => {
        const zero = months(3).map((m) => ({ ...m, external: 0, own: 0, subscriptions: 0 }));
        expect(renderMonthlyChart(zero, i18n)).not.toContain('NaN');
    });
    it('draws one group per month with its figures', () => {
        const svg = renderMonthlyChart(months(3), i18n);
        expect(svg.match(/class="stat-month"/g)).toHaveLength(3);
        expect(svg).toContain('data-month="2027-02" data-external="20" data-own="5" data-subscriptions="1"');
    });
    it('labels only Januaries and the first month past 12 months', () => {
        const svg = renderMonthlyChart(months(36, [2026, 6]), i18n); // 2026-06 … 2029-05
        const labels = [...svg.matchAll(/class="stat-x-label"[^>]*>([^<]+)</g)];
        expect(labels).toHaveLength(4); // Jun 2026, Jan 2027, Jan 2028, Jan 2029
    });
    it('formats month names in UTC', () => {
        expect(renderMonthRows(months(1), { ...i18n, locale: 'en-US' })).toContain('January 2027');
    });
    ```

- [ ] **Step 2: Run** `yarn test:unit assets/js/__tests__/statistics.test.js`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** `assets/js/statistics-render.js`. Geometry: `W = 720`, `H = 280`, left margin wide enough for the formatted maximum, column
  width `(plotWidth / n) * 0.7`; month labels `Intl.DateTimeFormat(locale, { month: 'short', year: 'numeric', timeZone: 'UTC' })`, table periods with
  `{ month: 'long', year: 'numeric' }`. Escape every string that lands in markup.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(statistics): renderers for the public statistics page`.

### Task 3: The public `statistics.php` page

**Files:**

- Create: `statistics.php`, `assets/js/statistics.js` (auto-loaded by `layout/footer.php` because it matches the page name)
- Modify: `layout/header.php` (a "Statistics" top-nav item after "Translations", `fa-chart-bar`, same markup as its neighbours, `id="topNavBar_Statistics"`)
- Modify: `.gitignore` (`!statistics.php`), `.github/workflows/main.yml` line 25 (`statistics.php` after `translations.php`)
- Modify: `playwright.config.ts` (add `statistics` to the `chromium-ci` project's `testMatch`, which lists its specs by name, or the new spec never
  runs there)
- Modify: `assets/css/` only if the chart needs a rule (`.stat-month:focus` outline, tooltip); put it in the file the other page styles use
- Test: `e2e/statistics.spec.ts` (runs in `chromium-ci`, with `page.route` stubbing the API's `/statistics` by pathname: a glob like
  `**/statistics*` would also catch `statistics.php` itself)

**Interfaces:**

- Consumes: everything Task 2 produces; `withClientKey` from `assets/js/apiKey.js`; the page globals `BaseUrl` and `ClientKey` from `layout/footer.php`.
- Produces: `window.StatisticsConfig = { i18n: {…every key Task 2 lists, plus notAvailable, showMonthly} }` in `statistics.php`.

- [ ] **Step 1: Write the failing e2e spec** `e2e/statistics.spec.ts`, stubbing the route:

    ```ts
    test('shows the figures, the chart and the tables', async ({ page }) => {
        await page.route((url) => url.pathname.endsWith('/statistics'), (route) => route.fulfill({ json: {
            since: '2027-01-04', applications: 4, websites: { total: 12, active_30_days: 9 },
            requests: { monthly: [{ month: '2027-01', external: 1200, own: 300, subscriptions: 80 }, { month: '2027-02', external: 900, own: 200, subscriptions: 60 }] },
        } }));
        await page.goto(`${BASE}/statistics.php`);
        await expect(page.locator('#statisticsFigures')).toContainText('2,100');
        await expect(page.locator('#statisticsChart .stat-month')).toHaveCount(2);
        await expect(page.locator('#statisticsYears tr')).toHaveCount(1);
        await page.locator('#statisticsChart .stat-month').first().hover();
        await expect(page.locator('#statisticsTooltip')).toContainText('1,200');
    });
    test('shows a notice when the API has no statistics', async ({ page }) => {
        await page.route((url) => url.pathname.endsWith('/statistics'), (route) => route.fulfill({ status: 503, json: { detail: 'Usage statistics are not available' } }));
        await page.goto(`${BASE}/statistics.php`);
        await expect(page.locator('#statisticsError')).toBeVisible();
        await expect(page.locator('#statisticsChart svg')).toHaveCount(0);
    });
    test('the menu links to it', async ({ page }) => {
        await page.goto(`${BASE}/index.php`);
        await expect(page.locator('#topNavBar_Statistics a')).toHaveAttribute('href', './statistics.php');
    });
    ```

    Add the request to the client-key matrix: in `e2e/api-keys/pages.spec.ts` add a `statistics.php` case asserting the `/statistics` request carries
    `client_key` when the key is configured, in the same shape as its neighbours.

- [ ] **Step 2: Run** `npx playwright test e2e/statistics.spec.ts --project=chromium-ci`. Expected: FAIL (404 page).
- [ ] **Step 3: Write `statistics.php`** in the shape of `about.php`/`usage.php` (public, no auth check): title `_('Statistics')`, a short lead
  paragraph saying the figures come from requests to the API and name no website or application, `#statisticsError` (hidden `alert-warning`),
  `#statisticsFigures` (`row`, `aria-live="polite"`), a card "Requests by month" holding the legend and `#statisticsChart` plus an absolutely positioned
  `#statisticsTooltip` (`role="status"`), a card "Requests by year" with a table body `#statisticsYears`, and a `<details>` "Show every month" with a
  table body `#statisticsMonths`. Table headers: Period, Websites and applications, Our own websites, Calendar subscriptions. The config script lists
  every i18n string with `translators:` comments on the templates.
- [ ] **Step 4: Write `assets/js/statistics.js`**: fetch as in Global Constraints; on a non-2xx answer or a thrown error show `i18n.notAvailable`
  (log the detail with `console.warn`, never print it); on success fill the four targets with Task 2's renderers. Tooltip: on `pointerover`/`focusin` of
  a `.stat-month`, write its month (long format) and the three formatted figures with their series names into `#statisticsTooltip` and place it above
  the column; hide it on `pointerout`/`focusout` and on Escape.
- [ ] **Step 5: Menu, `.gitignore`, `xgettext` list** as listed under Files.
- [ ] **Step 6: Run** the e2e spec again, then `yarn test:unit`, `yarn lint`, `yarn typecheck`, `composer lint`, `composer analyse`, `composer lint:md`.
  Expected: all pass.
- [ ] **Step 7: Look at it.** On the local stack open `statistics.php` at 1280px and 390px wide with the stubbed two-month answer and with a 36-month
  one (`page.route` in a scratch script or the browser tools); screenshot both, check that labels do not collide, the chart stays in its card, the
  tooltip stays on screen, and the language switcher translates the page chrome.
- [ ] **Step 8: Commit** `feat(statistics): public statistics page`, push, open the PR to `development` with screenshots.

## Out of scope

- The admin `components` and `routes` breakdowns from `GET /admin/statistics` (the page already has per-component figures from the installations
  summary; a routes table can follow if wanted).
- Owner names for application owners (the API returns ids only).
- Dark mode (the site has none).
