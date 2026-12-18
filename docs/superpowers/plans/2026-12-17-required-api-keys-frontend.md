# Required API keys: frontend, test interface and local stack — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every page of the frontend, its examples, the test interface and the local Docker stack work with the
API's `REQUIRE_API_KEY` switch on, and unchanged with it off.

**Architecture:** Server-side PHP sends the frontend's system key (`LITCAL_API_KEY`) as `X-Api-Key`, only to API
addresses. Pages receive the public `frontend` client key (`LITCAL_CLIENT_KEY`) in their configuration; the components
library gets it through its new `clientKey` option, and the pages' own `fetch` calls add it through one shared helper
that knows which requests need it. The local stack generates its own test keys on setup and registers them in its
database with a one-shot service, so a fresh checkout works with the switch on or off.

**Tech Stack:** PHP 8.4, vanilla ES modules, Bootstrap, Playwright, Docker Compose; API scripts in PHP.

**Spec:** `LiturgicalCalendarAPI/docs/superpowers/specs/2026-12-17-required-api-keys-design.md`, sections "Frontend",
"Local development", "What counts as a key", "The switch" and "Done when". Step 3 of its "Order of work". Depends on
`docs/superpowers/plans/2026-12-17-api-key-options.md` in `liturgy-components-js` (step 2).

## Global Constraints

- Repositories and branches: frontend `feat/api-keys` → `development`; API from `development` → `development`; test
  interface (`UnitTestInterface`) from `main` → `main`.
- Environment variables (exact names): `LITCAL_API_KEY` (system key, secret), `LITCAL_CLIENT_KEY` (the `frontend` client
  key, public), `LITCAL_EXAMPLES_CLIENT_KEY` (the `examples` client key, public), `REQUIRE_API_KEY` (API switch, default
  off), `WS_API_KEY` (the API's WebSocket test server).
- The system key must never appear in a page's source or in any script sent to the browser.
- A client key goes in the `client_key` query parameter; the system key in the `X-Api-Key` header.
- Which browser requests take the client key: method `GET`, `HEAD` or `POST`, to the API base, on any route except
  `auth`, `admin`, `applications`, `_ops`, `health`. Never on `PUT`, `PATCH` or `DELETE`: the API refuses a client key
  on those methods, which would turn a signed-in write into a 401.
- Calendar subscription addresses on the usage page stay without a key.
- Key formats: client `litclient_(live|test)_` + 64 lowercase hex; system/project `litcal_(live|test)_` + 32 lowercase
  hex. The local stack uses `test` keys only.
- With the switch off, existing tests pass unchanged.
- Strings shown to visitors are translated with gettext and numbered placeholders.
- Never skip git hooks; signed commits; PR bodies end with the attribution lines.
- Ordering: Tasks 3–5 need `@liturgical-calendar/components-js` with `clientKey` (2.12.0, published by the maintainer as
  a pre-release from plan step 2); Task 6 needs `liturgical-calendar/components` with `apiKey` (4.3.0). Until those are
  published the tasks run against local builds (`assets/components-js` symlink in development; a Composer path
  repository) and the PR pins the pre-release once it exists.

## Review Focus

1. A page that calls a keyed route through jQuery or a `new Request(...)` object rather than a plain `fetch(url)` (e.g.
   `extending.js` lines ~588, 2306, 2729, 4103) must still get the key. Task 4 lists every call site and tests one of
   each shape.
2. `src/ApiClient.php` is also used for GitHub's API (`includes/common.php:39`): the system key must never be sent
   there. Task 2 tests a non-API address.
3. The API's internal address (`API_INTERNAL_URL`, used in Docker) differs from the public one: server-side calls
   through `ApiConfig::toInternal()` must still carry the key. Task 2 tests both.
4. A signed-in editor saving a calendar (`PUT`/`PATCH` on `/data`, `/missals`, `/decrees`, `/tests`, `/temporale`) must
   not get a `client_key`. Task 4 tests a `PUT`.
5. Running `setup-zitadel.sh` (or the key step) twice must keep the same keys and not fail on the second registration.
   Tasks 1 and 7 test it.

---

### Task 1: Register given keys, idempotently (API)

**Files (API repo, branch `feat/register-given-keys` from `development`):**

- Modify: `scripts/mint-official-key.php`, `scripts/mint-client-key.php`
- Modify: `README.md` (key scripts section), `CHANGELOG.md` (v6.0 block)
- Test: `phpunit_tests/Scripts/MintOfficialKeyScriptTest.php` (new), extend
  `phpunit_tests/Scripts/MintClientKeyScriptTest.php`

**Interfaces:**

- Produces:
    - `php scripts/mint-official-key.php --name=NAME --key=litcal_(live|test)_<32 hex> [--owner=ID] [--if-absent]` —
      registers the given system key under the official application instead of minting one; never prints it.
    - `--if-absent` on both scripts: when a key with the same prefix is already registered, print a one-line notice and
      exit 0 without changes (instead of the current error, exit 1).

- [ ] **Step 1: Write failing tests** in the style of `MintClientKeyScriptTest` (the sandbox that cannot reach a
      database for argument errors; `test:isolated`'s database for registration): `--key` with a malformed value exits 1
      before any database access; a valid `--key` registers a key whose hash matches and whose plaintext is not in the
      output; a second run with `--if-absent` exits 0 and changes nothing; a second run without it exits 1 as today.
- [ ] **Step 2: Run** `composer test:isolated -- --filter 'Mint(Official|Client)KeyScript'` → FAIL.
- [ ] **Step 3: Implement**, reusing `ApiKeyRepository`'s hashing and prefix rules (do not duplicate the format:
      validate with the repository's own pattern, adding a public constant there if none exists).
- [ ] **Step 4: Run** the focused tests, then the full
      `composer test:isolated -- --exclude-group slow --exclude-group golden-master-generate`, `composer analyse`,
      `composer lint`, `composer lint:md` → all pass.
- [ ] **Step 5: Commit** — `feat(scripts): register a given system key; --if-absent`. Open the PR against `development`.

### Task 2: Server-side calls carry the system key (frontend)

**Files:**

- Modify: `src/ApiClient.php`, `extending.php`, `easter.php`, `.env.example`
- Test: `tests/ApiClientKeyTest.php` (new)

**Interfaces:**

- Produces:
    - `new ApiClient(?string $locale = null, int $timeout = 10, int $connectTimeout = 5, ?string $apiKey = null)`
    - `ApiClient::forApi(?string $locale = null): self` — reads `LITCAL_API_KEY` (getenv, then `$_ENV`); an empty value
      means no key.
    - `fetchJson()` adds `X-Api-Key` only when the URL starts with `ApiConfig::getInstance()->apiBaseUrl` or its
      internal base (`toInternal()` of it), and the caller did not pass one.

- [ ] **Step 1: Write failing tests** with a mocked Guzzle handler (see how existing tests build `ApiClient`, or inject
      a `HandlerStack`): an API URL gets the header; the internal URL gets it; `https://api.github.com/...` does not; no
      key configured → no header.
- [ ] **Step 2: Run** `composer test -- --filter ApiClientKeyTest` → FAIL.
- [ ] **Step 3: Implement**; `extending.php` and `easter.php` use `ApiClient::forApi(...)`; `includes/common.php`'s
      GitHub client stays `new ApiClient(...)` without a key.
- [ ] **Step 4: `.env.example`**: document `LITCAL_API_KEY` (secret, server-side only, from `mint-official-key.php`),
      `LITCAL_CLIENT_KEY` and `LITCAL_EXAMPLES_CLIENT_KEY` (public, from
      `mint-client-key.php --component=frontend|examples`).
- [ ] **Step 5: Run** `composer test && composer analyse && composer lint` → pass. **Commit** —
      `feat(api): send the system key on server-side API calls`.

### Task 3: The page configuration and the shared helper (frontend)

**Files:**

- Modify: `layout/footer.php` (the `<script>` block at lines ~24–48; the import map version at ~130)
- Create: `assets/js/apiKey.js`
- Test: `e2e/api-keys/helper.spec.ts` (new; pure-module tests run in the browser context the e2e suite already provides
  — or a Node test if the repo has a JS unit runner; use whichever exists)

**Interfaces:**

- Produces:
    - Page globals: `const ClientKey = <json of LITCAL_CLIENT_KEY or null>;` (declared in `eslint.config.mjs` globals,
      like `BaseUrl`).
    - `assets/js/apiKey.js` exports `withClientKey(url: string, method = 'GET'): string` and
      `keyedRequest(request: Request): Request`, applying the Global Constraints rule (base prefix, route, method); with
      no `ClientKey`, both return their input unchanged.
    - `ApiClient.init(BaseUrl, { clientKey: ClientKey ?? null })` is the only way pages initialise the library (Task 4
      applies it).

- [ ] **Step 1: Write failing tests** for `withClientKey`: `${BaseUrl}/calendars` → `…/calendars?client_key=K`;
      `${BaseUrl}/calendar?year=2026` → `&client_key=K`; `${BaseUrl}/auth/me`, `/admin/x`, `/applications`, `/health` →
      unchanged; `PUT` and `DELETE` → unchanged; another host → unchanged; `ClientKey === null` → unchanged.
      `keyedRequest` keeps method, headers and body.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** the helper and the footer globals. The footer prints only `LITCAL_CLIENT_KEY`; it never
      reads `LITCAL_API_KEY`. Pin the import map to the components release with `clientKey` (Global Constraints,
      ordering).
- [ ] **Step 4: Run** the tests → pass. **Commit** —
      `feat(pages): the client key in the page configuration, and one helper to add it`.

### Task 4: Every page's API calls (frontend)

**Files:** every file in `assets/js/` that calls `ApiClient.init` (`index.js`, `admin-tests.js`, `usage.js`,
`liturgyOfAnyDay.js`, `permission-requests.js`, `admin-permissions.js`) or fetches a keyed route (`admin-dashboard.js`,
`admin-decrees.js`, `admin-module-base.js`, `temporale.js`, `admin-tests.js`, `extending.js`, `sanctorale.js`,
`change-request-common.js`, `change-requests.js`, `admin-locales.js`, `developer-dashboard.js`, and any jQuery
`$.ajax`/`$.getJSON` to the API found by `grep -rn "BaseUrl\|apiUrl\|Url\b" assets/js`).

- [ ] **Step 1: Inventory.** List each call site with its route and method in the PR description; mark which get the key
      under the rule. `auth`, `admin`, `applications` calls and writes are listed as "no key".
- [ ] **Step 2: Write failing e2e tests** (`e2e/api-keys/pages.spec.ts`, project `chromium-ci`): with `page.route`
      observing requests to the API, load the homepage, `extending.php` (signed out), the usage page and the
      liturgy-of-any-day page, and assert every observed `GET` to a keyed route carries `client_key`, and every request
      to `/auth/*` does not.
- [ ] **Step 3: Run** `yarn test:ci:chromium --grep api-keys` → FAIL.
- [ ] **Step 4: Implement**: `ApiClient.init(BaseUrl, { clientKey: ClientKey ?? null })` everywhere; wrap each keyed
      `fetch(url, opts)` as `fetch(withClientKey(url, opts?.method), opts)` and each `fetch(request)` as
      `fetch(keyedRequest(request))`. Leave subscription addresses on the usage page untouched (the library already
      keeps them keyless).
- [ ] **Step 5: Run** the e2e tests and `yarn lint` → pass. **Commit** —
      `feat(pages): send the client key on keyed reads`.

### Task 5: The API explorer's address and the developer dashboard (frontend)

**Files:** `index.php` (or the partial that renders the explorer card), `assets/js/index.js`, the developer dashboard
page and `assets/js/developer-dashboard.js`, i18n template.

The developer dashboard gains a short explanation (spec "Documentation") where keys are created: a **project key** is
secret, for servers and scripts, sent in `X-Api-Key`; a **client key** is public, for code in a web page, sent as
`client_key`, and the component libraries carry one already; calendar subscriptions need no key. A failing e2e test
asserts the text is present (in English) on the dashboard.

- [ ] **Step 1: Failing e2e test**: on the homepage, the displayed API address contains no `client_key`; the "open"
      button's `href` does (when `ClientKey` is set); a note next to the address says a key is needed and links to the
      developer dashboard (`developer.php` or the dashboard's actual page).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** the note (translatable:
      `_('Requests to the API need a key. Get one from the developer dashboard.')` with the link as a numbered
      placeholder). The button's key comes from the library's `PathBuilder` (plan step 2, Task 2). **Step 4: Run** →
      pass. **Commit** — `feat(explorer): say a key is needed; the button adds the client key`.

### Task 6: Examples (frontend)

**Files:** `examples/javascript/main.js`, `examples/fullcalendar/script.js`, `examples/php/index.php`,
`examples/README.md`, `examples/CLAUDE.md`, `layout/footer.php` or the examples page that defines their globals,
`includes/common.php` (the components `ApiClient::getInstance` call at ~388), `composer.json`.

- [ ] **Step 1:** The two browser examples call
      `ApiClient.init(url, { clientKey: typeof ExamplesClientKey !== 'undefined' ? ExamplesClientKey : 'YOUR_CLIENT_KEY' })`,
      with a comment: this is a public client key; get your own from the developer dashboard; never put a secret key
      here. The examples page prints `ExamplesClientKey` from `LITCAL_EXAMPLES_CLIENT_KEY`.
- [ ] **Step 2:** `includes/common.php` passes `'apiKey' => <LITCAL_API_KEY or null>` to
      `LiturgicalCalendar\Components\ApiClient::getInstance()`; `examples/php/index.php` (standalone mode) does the same
      from its own environment; `composer.json` requires `liturgical-calendar/components` `^4.3`.
- [ ] **Step 3: Test:** an e2e check that `examples.php`'s HTML and every script it loads contain neither the
      `LITCAL_API_KEY` value nor the string `litcal_live_`/`litcal_test_` (Global Constraints), and that the JS
      examples' requests carry `client_key`.
- [ ] **Step 4: Run** `composer test && yarn test:ci:chromium --grep examples` → pass. Update both READMEs. **Commit** —
      `feat(examples): their own client key; the PHP example sends the system key`.

### Task 7: The local stack (frontend)

**Files:** `docker-compose.yml`, `scripts/setup-zitadel.sh` (or a new `scripts/setup-api-keys.sh` it calls),
`.env.example`, `CLAUDE.md` (Docker Stack Operations), `README.md`.

**Interfaces:**

- Produces: a one-shot service `litcal-keys` that runs after `litcal-migrate` and before `litcal-api` is healthy-gated
  consumers start:
  `php scripts/mint-official-key.php --name=local-frontend --key=$LITCAL_API_KEY --owner=local-stack --if-absent`, the
  same for `WS_API_KEY` (`--name=local-ws`), and
  `php scripts/mint-client-key.php --component=frontend --version=local --key=$LITCAL_CLIENT_KEY --if-absent`, the same
  for `examples`.

- [ ] **Step 1:** The setup step generates, only when empty in `.env`, `LITCAL_API_KEY` and `WS_API_KEY` as
      `litcal_test_` + 32 hex and `LITCAL_CLIENT_KEY`, `LITCAL_EXAMPLES_CLIENT_KEY` as `litclient_test_` + 64 hex
      (`openssl rand -hex`), and writes them with the script's existing `.env` writer. Running it twice keeps the
      values.
- [ ] **Step 2:** Compose: add `litcal-keys`; pass `WS_API_KEY` and `REQUIRE_API_KEY` (default empty, i.e. off) to
      `litcal-api`; `LITCAL_API_KEY`, `LITCAL_CLIENT_KEY`, `LITCAL_EXAMPLES_CLIENT_KEY` to `litcal-frontend`;
      `LITCAL_API_KEY` and `API_PROXY_ENABLED=true` to `litcal-tests`. Change `litcal-api`'s healthcheck from
      `/calendars` to `/health` (spec "The switch").
- [ ] **Step 3: Verify** by hand and record the output in the PR: `docker compose down -v`, setup,
      `docker compose up -d`; `litcal-keys` exits 0; run setup and `up` again, `litcal-keys` exits 0 again; with
      `REQUIRE_API_KEY=true` (recreate `litcal-api`), `curl localhost:8000/calendars` → 401, the homepage loads its
      calendar select, `/health` shows `api_keys.required: true`.
- [ ] **Step 4: Docs**: `CLAUDE.md` and `README.md`: how to turn the switch on locally, that the keys are generated,
      that `--force-secrets` does not regenerate them, and that calling staging from a local machine needs a system key
      minted for that purpose and kept outside the repositories (spec "Local development"). **Commit** —
      `feat(stack): local keys, registered on start; healthcheck on /health`.

### Task 8: The test interface (UnitTestInterface)

**Files (branch `feat/api-keys` from `main`):** `.env.example`, `README.md`, `api-proxy.php` (only if a check below
fails), `e2e/` (one spec).

- [ ] **Step 1:** Failing e2e (or scripted) check against a local API with `REQUIRE_API_KEY=true`: with
      `API_PROXY_ENABLED=true` and `LITCAL_API_KEY` set, `index.php` loads `/calendars`, `/tests`, `/missals` and
      `/validations` through the proxy with 200s, and the page's HTML contains no `litcal_` key.
- [ ] **Step 2:** Fix whatever fails. Expected: nothing in code, since the proxy already sends `X-Api-Key`; if a page
      `fetch` bypasses the proxy for a keyed route, route it through `api-proxy.php` (extend `ROUTES` exactly, no
      wildcard).
- [ ] **Step 3: Docs**: `.env.example` and README say that with the API requiring keys the proxy must be on, with
      `LITCAL_API_KEY` a system key from `mint-official-key.php`, and the WebSocket server needs `WS_API_KEY` on the API
      side. **Commit**; open the PR against `main`.

### Task 9: The whole frontend with the switch on

- [ ] **Step 1:** In CI, add an e2e matrix entry (or a second job in `e2e.yml`) that runs `chromium-ci` with the API's
      `REQUIRE_API_KEY=true` and the keys registered as in Task 7. If the companion-skip workflow lists paths, keep it
      in step with `e2e.yml`.
- [ ] **Step 2:** Run the authenticated projects (`chromium`, `rbac`) locally with the switch on and record the result
      in the PR; fix what fails.
- [ ] **Step 3:** Push `feat/api-keys`, open the PR against `development`, follow the CodeRabbit review loop.
