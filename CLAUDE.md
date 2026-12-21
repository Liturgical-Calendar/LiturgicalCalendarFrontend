# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Critical Instructions

**Branching Strategy:** Feature branches must be created from `development` and PRs must target `development`.
The `main` branch is reserved for production releases only.

```bash
# CORRECT
gh pr create --base development

# INCORRECT - will be rejected
gh pr create --base main
```

**Never skip git hooks.** Do not use `--no-verify` when committing. Pre-commit hooks run `composer lint` and
`composer lint:md` to enforce code standards. If a hook fails, fix the issue and create a new commit — do not
bypass the hook.

**Push once per batch, then check CodeRabbit's rate limit.** CodeRabbit reviews every push to a PR and is
rate-limited, so pushing fixes one at a time can use up the limit. No push request is needed. Instead:

1. Commit all the fixes and changes for the current round first, then push them together in one push.
2. After pushing, check whether CodeRabbit reports a rate limit on the PR. Match its HTML marker rather than the
   wording, which varies:

    ```bash
    gh api repos/{owner}/{repo}/issues/<PR>/comments --paginate \
      --jq '.[] | select(.user.login == "coderabbitai[bot]")
            | select(.body | contains("rate limited by coderabbit.ai")) | {updated_at, body}'
    ```

3. If there is one, read the wait it states. It is phrased either as "Please wait **9 minutes and 12 seconds**
   before requesting another review" or as "More reviews will be available in 44 minutes and 10 seconds". Add the
   wait to the comment's `updated_at`, not its `created_at`. CodeRabbit writes the notice by editing its summary
   comment in place, so `updated_at` is when the wait started.
4. Once that moment has passed, ask for the review again by commenting `@coderabbitai review` on the PR.

## Project Overview

The **LiturgicalCalendarFrontend** is a PHP-based website frontend that presents liturgical calendar data from the
LiturgicalCalendar API. It uses Bootstrap for theming and provides an interactive user interface for exploring
liturgical events, creating custom calendars, and more.

- **Production**: <https://litcal.johnromanodorazio.com/>
- **Staging**: <https://litcal-staging.johnromanodorazio.com/>

For architecture details, component library methods, and shared code standards, see the
[parent CLAUDE.md](../CLAUDE.md).

## Project Structure

```text
LiturgicalCalendarFrontend/
├── assets/              # CSS, JavaScript, images
│   ├── css/            # Stylesheets
│   └── js/             # JavaScript files
├── includes/           # PHP includes and partials
├── layout/             # Common layout components (header, footer)
├── src/                # PHP source classes
├── i18n/               # Internationalization files (gettext .po/.mo)
├── cache/              # Cache directory (gitignored)
├── logs/               # Log files (gitignored)
└── docs/               # Documentation

Main PHP files: index.php, extending.php, admin.php, etc.
```

## Development Setup

### Prerequisites

- PHP >= 8.4
- Composer
- The system locales of the interface languages (the Docker image installs `locales-all`). Latin has no system locale and
  borrows another one, so at least one of these is needed, in UTF-8: `en_US`, `es_ES`, `pt_PT`, `fr_FR`, `it_IT`, `de_DE`,
  `nl_NL`, `sk_SK` (the regions in `I18n::PRIMARY_REGIONS`)
- Node.js and Yarn (for E2E tests and markdown linting)
- Access to LiturgicalCalendar API (default: <http://localhost:8000>)

### Installation

```bash
composer install
```

### Environment Configuration

Copy `.env.example` to `.env.development` and configure:

```env
APP_ENV=development
API_PROTOCOL=http
API_HOST=localhost
API_PORT=8000
FRONTEND_URL=http://localhost:3000
```

### Running the Development Server

```bash
php -S localhost:3000 router.php
```

Always pass `router.php` and keep the server bound to `localhost`: the built-in server serves dotfiles, so without the router
`/.env.development` (which holds `LITCAL_API_KEY`) is readable by anyone who can reach the port.

### Using Local liturgy-components-js Library

In development mode, the frontend can use a local version of `liturgy-components-js`:

```bash
cd assets
ln -sf ../../liturgy-components-js/dist components-js
```

When `APP_ENV=development`, the import map automatically points to `assets/components-js/index.js`.

## Code Quality

### Available Scripts

```bash
# PHP
composer parallel-lint       # Syntax checking
composer lint                # Check code standards (PSR-12)
composer lint:fix            # Auto-fix code standards
composer analyse             # PHPStan level 7

# Markdown (yarn lint:md / lint:md:fix are the same commands)
composer lint:md             # Check markdown
composer lint:md:fix         # Auto-fix markdown
yarn format:md               # Format with prettier (aligns tables)
# Which files get linted is config, not script arguments: .markdownlint-cli2.jsonc
# sets "gitignore": true (rules stay in .markdownlint.yaml), and prettier reads
# .gitignore plus .prettierignore. Do not add inline exclusion globs to the
# composer/yarn scripts — that is how they drifted apart in issue #447.

# JavaScript/TypeScript
yarn typecheck               # Type check e2e tests
yarn lint                    # ESLint
node --check assets/js/file.js  # Syntax check
```

### Before Committing

```bash
composer parallel-lint && composer lint:fix && composer analyse && composer lint:md:fix && yarn typecheck && yarn format:md
```

### Git Hooks (CaptainHook)

Pre-commit hooks automatically run PHP linting, code standards, and markdown linting.
Configuration: `captainhook.json`

## Code Standards

**PHP:** PSR-12 with modifications. See [parent CLAUDE.md](../CLAUDE.md#php-all-projects) for details.

**JavaScript:** ES6+ syntax, vanilla JS. Global variables are declared in `eslint.config.mjs` (not inline comments).

**Markdown:** See [parent CLAUDE.md](../CLAUDE.md#markdown) for formatting rules. Write emphasis as `_text_` and strong
as `**text**`: those are the styles prettier produces (it has no option for either), and `.markdownlint.yaml` enforces
them (MD049, MD050). `.prettierrc` turns off `embeddedLanguageFormatting` for Markdown, so `yarn format:md` leaves code
samples inside documents as written.

## Authentication

The frontend uses **cookie-only JWT authentication** (no Authorization headers or localStorage):

- `assets/js/auth.js` - Authentication module
- `includes/login-modal.php` - Login UI
- `layout/header.php` - Auth status in navbar

Key features: HttpOnly cookies, auth state caching via `checkAuthAsync()`, automatic token refresh,
protected UI elements with `data-requires-auth` attribute.

API requests use `credentials: 'include'` - the API reads tokens from HttpOnly cookies automatically.

## Important Patterns

### API Communication

**Authenticated endpoints** (require JWT):

```javascript
const response = await fetch(apiUrl, {
    method: 'POST',
    headers: { Accept: 'application/json' },
    credentials: 'include', // Sends HttpOnly cookies automatically
});
```

**Public endpoints** (MetadataUrl, MissalsUrl, DecreesUrl, TemporaleUrl):

```javascript
import { withClientKey } from './apiKey.js';

const response = await fetch(withClientKey(MetadataUrl), {
    headers: { Accept: 'application/json' },
    credentials: 'omit', // Required: API returns Access-Control-Allow-Origin: *
});
```

Public API endpoints use wildcard CORS (`Access-Control-Allow-Origin: *`) which is incompatible with
`credentials: 'include'`. Browsers block credential requests to wildcard-CORS endpoints. Always use
`credentials: 'omit'` explicitly for these endpoints to make the intent clear.

**API keys.** With the API's `REQUIRE_API_KEY` switch on, GET/HEAD/POST to the API base need a key, except the routes
`auth`, `admin`, `applications`, `_ops` and `health`; PUT/PATCH/DELETE are never keyed. Pages get the public key as the page
global `ClientKey` (`layout/footer.php`) and `withClientKey(url, method)` applies that rule. Server-side PHP uses
`ApiClient::forApi()` (secret `LITCAL_API_KEY`, sent as `X-Api-Key`); top-level links to a keyed route get `client_key` appended in PHP.
Every `ApiClient.init` must pass `{ clientKey: ClientKey ?? null }`: the library refuses a different key for the same base once set.

### Internationalization

Uses PHP gettext with **numbered placeholders** for translator flexibility:

```php
// CORRECT
sprintf(_('There are %1$d items at %2$s.'), $count, $url);

// WRONG - cannot be reordered by translators
sprintf(_('There are %d items at %s.'), $count, $url);
```

### Accept-Language Header and CalendarSelect

When `ApiClient` listens to `ApiOptions`, the `Accept-Language` header is set automatically from `_localeInput`.

- **CalendarSelect standalone**: Vatican = General Roman Calendar (user's locale, not forced Latin)
- **With PathBuilder**: `/calendar` = General Roman, `/calendar/nation/VA` = Vatican (Latin)

### Particular calendars navigator

The hub page (`extending.php` with no `choice` parameter) presents a unified entry point for managing
particular calendars. It shows each user the calendars they can work on and lets them browse the
hierarchy of regions, nations, and dioceses.

**Hub behavior:**

- **"My calendars" view (default):** Lists only calendars the user holds rights on, with ancestors
  greyed for context. Global admins start in "Show all" mode.
- **Filter and browse:** A text filter on labels and an accordion of regions, each with nations;
  expanding a nation loads its dioceses on first open.
- **Single sidebar entry:** "Particular Calendars" in the left nav points to the hub (`extending.php`
  with no `choice`) and replaces the three separate entry points.

**Deep-link parameters** (all forms validate and reject invalid/unknown calendars with a "Calendar
not found" toast):

- `?choice=widerRegion&calendar={id}[&locale=]` — region editor
- `?choice=national&calendar={ISO}` — national calendar editor
- `?choice=diocesan&calendar={id}&rite=roman` — diocesan calendar editor

Each form shows a breadcrumb linking back to the hub and to the calendars above the current one.

**The two editors per nation:**

A nation's data lives in two places, both authorised by `national_calendar:{rite}/{ISO}`:

1. **National calendar** (`extending.php?choice=national&calendar={ISO}`): operations like
   `moveEvent`, `createNew`, `makePatron`.
2. **Proper of Saints** (`sanctorale.php#rite={rite}&calendar={ISO}`): fixed-date entries from the
   national Missal edition, available only where `/missals/{rite}` lists an edition (e.g. `IT_1983`,
   `US_2011`).

A nation without Missal data (e.g. the Netherlands) is edited by the national calendar editor alone.

**Rights and actions** (no cascade; each item's actions are decided on its own rights):

| Action       | Offered when                                                                           |
| ------------ | -------------------------------------------------------------------------------------- |
| `edit`       | Calendar exists AND user is editor/admin on it OR is global admin                      |
| `create`     | Calendar does not exist AND user is admin on it OR is global admin                     |
| `sanctorale` | Nation has Missal edition AND user is editor/admin on `national_calendar:{rite}/{ISO}` |
| `translate`  | Region exists, user cannot edit whole region, but can edit a member nation             |
| `request`    | Authenticated user with none of the above                                              |

The `request` action links to `permission-requests.php?object_type=…&object_id=…` and preselects role
`calendar_editor` and the first permission row. `assets/js/accessRequestPrefill.js` parses the query string
and validates: non-Roman rite on Roman-only types (`national_calendar`, `wider_region`), an unknown type, or
a malformed id leaves the form untouched. Nothing is submitted automatically. Cross-checks against
`roleObjectTypes.calendar_editor` happen in `assets/js/permission-requests.js` after the user's existing
requests have loaded.

**Implementation:**

- **Tree model:** `assets/js/particularCalendarsTree.js` — pure module (no DOM, no fetching) that
  builds the `NavigatorNode[]` tree from metadata, prospective regions, nations, dioceses, rights,
  and national Missal editions. Exports: `buildNavigatorTree()`, `filterMine()`, `parseDeepLink()`,
  `actionUrl()`, `breadcrumbSegments()`, plus helpers for regions, nations, dioceses.
- **Renderer:** `assets/js/particularCalendarsNavigator.js` — renders the hub UI (toolbar, filter,
  accordion, status indicators, action buttons).
- **Server:** `src/NavigatorData.php` — shapes `AuthHelper::dashboardScopes()` and `/missals/{rite}`
  into the `rights` and national missal `missals` objects the tree expects.
- **Vatican excluded:** The Vatican (`VA`) is the Roman rite's own calendar, not a particular one,
  and does not appear in the navigator.
- **Groups:** Nations belonging to no wider region are grouped under `no-region`. The Ambrosian rite has
  diocesan calendars but no national tier or regions, so they are grouped under `ambrosian`; these dioceses
  offer Edit (opening the diocesan form with `rite=ambrosian`) but never Create.

### Redundant access requests

The API drops permissions that are already granted or duplicated within the same request, and reports them in `skipped_permissions`
(see `assets/js/skippedPermissions.js`). Requests under different roles never block each other;
a second pending request for the same role is refused, as before. A user lacking the role still gets a `role_only` request, and an all-redundant request is a 409,
which `permission-requests.js` shows as a warning without resetting the form or leaving resubmit mode.

### Read access by role

People read admin data through the role they hold, not through a `viewer` tuple (LiturgicalCalendarAPI #1049).
`AuthHelper::canViewType()` is the rule: a global `admin` reads everything, and any other role reads the types
`AuthHelper::ROLE_READABLE_TYPES` lists for it, a copy of the API's `AccessRequestRepository::ROLE_OBJECT_TYPES`. The
`canView*` methods answer from it, so the object id no longer matters for reading, and pages pass it to JS through
their config. `viewer` is neither offered nor accepted for people: the request and grant forms offer `editor` and
`admin` only, and a resubmit drops stored `viewer` rows. It stays in the model for applications (API #1050), and the
display maps and the permissions page's relation filter keep it, so history renders and leftover tuples stay findable.

### Rite awareness

The API routes a rite as a bare path segment between `calendar` and any nation or diocese pair —
`/calendar/ambrosian/diocese/lugano_ch`. There is no `/calendar/rite/{rite}` spelling and no query
parameter.

`usage.php` emits the segment for **every** rite, `roman` included, so users transition onto
rite-explicit URLs. The implicit spelling keeps resolving, so subscription URLs already pasted into
calendar apps are unaffected.

The Ambrosian rite has no national tier and its own set of diocesan calendars (`milano_it`, `bergam_it`,
`novara_it`, `lugano_ch`), so a `CalendarSelect` must be linked to a `RiteSelect` — via
`calendarSelect.linkToRiteSelect(riteSelect)`, or `ApiOptions.linkToCalendarSelect().linkToRiteSelect()`
when an `ApiOptions` form is already present — to repartition its list when the rite changes.

Ambrosian diocesan calendars open in the diocesan form from the hub's Edit link
(`?choice=diocesan&calendar={id}&rite=ambrosian`). The form reads and writes `/data/ambrosian/diocese/{id}`, and reads the
catalogs `/events/ambrosian/diocese/{id}` then `/events/ambrosian` — never the nation's or the General Roman Calendar's.
It locks the nation and the diocese, offers the calendar's own locales (`la_VA` is not in `AvailableLocalesWithRegion`,
hence `CalendarOwnLocales` and `localeLabel`), and never creates a calendar.

The diocesan form (any diocese) edits `setProperty` rows (grade, common, name) through `assets/js/diocesanPropertyRows.js`;
a loaded line left untouched is saved exactly as loaded. Patron rows, dated rows and property changes exclude each other:
neither pop-up offers the diocese's dated keys, the property pop-up offers no patron key, the patron pop-up no key with
property lines, and a dated row may not be named or renamed to a patron key or one with property lines. A loaded patron or
dated key with property lines keeps both, and the patron's or dated row's name wins: its name line's titles are disabled.

### PHP vs JS components

Frontend pages use **liturgy-components-js**. The PHP library (`liturgical-calendar/components`) is a
dependency solely for the embedded PHP example: `examples/php/index.php` detects that it is being included
rather than requested directly, skips its own autoloader and its own `ApiClient` singleton, and resolves
both from the host. `includes/common.php` therefore keeps its `ApiClient::getInstance()` bootstrap, gated
to `examples.php`. Do not remove the composer dependency — the example crashes without it.

### Meta-components

liturgy-components-js 2.2.0 ships two meta-components that bundle wiring this repo used to re-derive by
hand:

- **`DayViewer`** — the whole "liturgy of any day" page. Used by `assets/js/liturgyOfAnyDay.js`.
- **`CalendarResourcePicker`** — a `RiteSelect` plus a filtered `CalendarSelect`, for choosing a national
  or diocesan resource id.

Prefer them over hand-wiring. A `RiteSelect` needs **two** wires — `linkToRiteSelect()` AND
`apiClient.listenTo(riteSelect)` — and wiring only the first fails silently: the form reads `ambrosian`
while every request still goes to `/calendar/roman/`. The meta-components own that.

Five call sites still hand-wire a `RiteSelect` plus a `CalendarSelect`. They fall into two groups, and
the difference matters: one group is a permanent exception, the other is simply not converted yet.

**Permanently hand-wired — do not "fix" these:**

- `assets/js/usage.js` — `CalendarResourcePicker` rejects `CalendarSelectFilter.NONE` and makes the
  empty option a disabled placeholder. The subscription card needs an all-calendars list and a
  _selectable_ empty option meaning the rite-level calendar. Asked upstream as
  liturgy-components-js#42.
- `assets/js/index.js` — a PathBuilder/API-explorer page; neither meta-component models it.

**Awaiting migration to `CalendarResourcePicker`** — these three are picker-shaped and should be
converted, just not yet. Treat their current hand-wiring as debt, not as a pattern to copy:

- `assets/js/admin-permissions.js` — the permission-grant resource-id picker.
- `assets/js/permission-requests.js` — the permission-request picker, including a hand-rolled
  `is-invalid` failure control the component now provides.
- `assets/js/admin-tests.js` — the test-scope picker.

The first two are RBAC-critical and covered only by the `rbac` e2e project, which is why they were
deferred to their own PR rather than bundled with the `DayViewer` conversion.

In both permission pickers the `national_calendar` scope is deliberately **not** a `CalendarSelect`: it
uses `assets/js/nationObjectIdSelect.js`, which also offers nations whose calendar does not exist yet,
because requesting `admin` on one is how a new national calendar gets created (API #669). The nation
list comes from `src/CatholicNations.php`, the same list `extending.php` offers for creation. Keep it
that way when migrating these files — `CalendarResourcePicker` only lists existing calendars.

The `diocesan_calendar` scope is likewise **not** a `CalendarSelect` (issue #563): it uses
`assets/js/dioceseObjectIdPicker.js`, a rite → nation → diocese picker that offers dioceses whose calendar
does not exist yet, but only of nations that **have** a national calendar — a diocesan calendar cannot be
created before the national one it depends on. The dioceses come from `assets/data/WorldDiocesesByNation.json`,
fetched on demand. The Ambrosian rite has no national tier, so under it the nation step hides and only
existing calendars are offered. The `*_test` scopes keep the existing-only `CalendarSelect`.

**Theme bag notes:** The theme bag's keys are HTML roles (`select`, `label`, `input`, `wrapper`) with
per-child overrides named for the public getters. Two sharp edges: `label()` is **one-shot**, so once the
theme bag has themed a child, custom label text must go through the per-child `labelText` key rather than
`viewer.<child>.label({ text })`, which throws; and `id()` is not one-shot. Separately,
`Theme.resolveChildTheme()` currently forwards only `class`/`labelClass`/`labelText`/`wrapperClass`/`wrapper`,
so the eight `LiturgyOfAnyDay` styling keys `DayViewer`'s own constructor tries to read are silently dropped
— `assets/js/liturgyOfAnyDay.js` sets them post-mount instead. Filed upstream as liturgy-components-js#43;
move them into the theme bag once that lands.

## E2E Tests (Playwright)

Test files in `e2e/` verify form submissions match API contracts.

### Running Tests

```bash
# CI mode - auto-starts servers (recommended)
yarn test:ci:chromium

# Manual mode - requires servers running
yarn test:chromium

# Interactive
yarn test:ui
```

### Test Configuration

Requires in `.env.development`:

```env
FRONTEND_URL=http://localhost:3000
```

The **authenticated** projects additionally need the `ZITADEL_*` settings, because their setup
seeds a Zitadel user and logs it in through the OIDC flow rather than using test credentials
against the API's legacy HS256 `/auth/login`, whose tokens `auth/me.php` could never accept
(issue #448):

- `chromium`, `chromium-ci-auth`, `firefox`, `webkit` — via `e2e/auth.setup.ts`
- `rbac` — via `e2e/rbac/rbac.setup.ts`

`chromium-ci` needs none of them: it declares no `storageState` and no `setup` dependency, so it
runs without Zitadel. That is deliberate — it keeps the login-free specs green even when Zitadel
is unavailable.

### Source-data write mode (disk vs. queue)

Since LiturgicalCalendarAPI #902 a `PUT`/`PATCH`/`DELETE` against `/data/*`, `/decrees/*` or
`/tests/*` does not necessarily reach disk. With `SOURCEDATA_CHANGE_REQUESTS=true` the API records
the write as a change request awaiting review and answers **the same 2xx**, saying which it did in
the response's `disposition` field (`applied` | `submitted` | `approved`).

So a spec asserting `response.ok()` passes in both modes. That is issue #502: flipping the shared
stack into queue mode turned the write specs green while nothing was written, and
`gitRestoreApiData()` dutifully restored nothing. Every write assertion therefore goes through
`e2e/support/writeMode.ts`, which imports `readDisposition()` from the app's own
`assets/js/writeDisposition.js` (frontend #501) so a spec and the page it tests cannot disagree
about what "applied" means. That import is why `e2e/tsconfig.json` sets `allowJs`.

- **Disk mode** (default, and what CI runs) — `expectApplied()` / `expectWriteApplied()`. Used by
  every project except `rbac-queue`.
- **Queue mode** — `--project=rbac-queue` (specs in `e2e/rbac/queue/`), which skips itself unless
  `E2E_WRITE_MODE=queue`. It sits under `rbac` because a review flow needs two identities and
  `rbac-setup` is the only seed that provisions distinct users.

Turning queue mode on takes both halves — the stack and the suite:

```bash
# .env: SOURCEDATA_CHANGE_REQUESTS=true
docker compose up -d --force-recreate litcal-api   # compose re-reads .env on CREATE only
E2E_WRITE_MODE=queue yarn playwright test --project=rbac-queue
```

`e2e/rbac/queue/00-queue-mode-precondition.spec.ts` checks the two agree by reading the live
`GET /health`, because the flag alone does not settle it: the API falls back to disk writes (and
reports itself misconfigured) when Postgres or OpenFGA is unreachable.

Cleanup differs by mode, and both halves know it: `truncateAppTables()` clears
`sourcedata_change_requests` so queued batches cannot accumulate across runs, and both
`gitRestoreApiData()` implementations (`e2e/fixtures.ts` and `e2e/rbac/support/cleanup.ts` — kept
separate because their absent-repo fallbacks differ on purpose) return early in queue mode with a
log line saying nothing was written.

### Calendar Schema Differences

| Calendar Type | Allowed Actions                                                                              |
| ------------- | -------------------------------------------------------------------------------------------- |
| National      | `setProperty`, `createNew`, `createNewFromExisting`, `moveEvent`, `makeDoctor`, `makePatron` |
| Wider Region  | `createNew`, `makePatron` only                                                               |
| Diocesan      | `createNew`, `makePatron`, `setProperty`                                                     |

Wider region **ids** (lowercase kebab-case: `^[a-z]+(-[a-z]+)*$`, API #1018) identify regions; **labels**
(`metadata.labels`, per language) display them. Prospective regions (all five continents) are curated in
`assets/data/ProspectiveWiderRegions.json` (read by `src/ProspectiveWiderRegions.php`). The extending page
edits labels one field per language. M.49 codes (africa `002`, oceania `009`, north-africa `015`,
southern-africa `018`, americas `019`, asia `142`, europe `150` via `m49_codes`) provide ICU-suggested
labels for empty language fields, seeded on save. Label fields are editable only by whole-region editors;
the per-locale save path cannot carry labels.

## Troubleshooting

### API Connection Issues

1. Verify API running on configured host/port
2. Check `.env.development` settings
3. Verify CORS configuration on API

### Linting Failures

```bash
composer lint:fix      # PHP
composer lint:md:fix   # Markdown
```

### CaptainHook Issues

```bash
vendor/bin/captainhook install -f
```

## Docker Stack Operations

The local docker stack (`docker-compose.yml` plus `docker-compose.override.yml`) bundles
Postgres, Zitadel, OpenFGA, the API (built from the local `../LiturgicalCalendarAPI` repo
via the override), and the frontend. A few non-obvious workflows:

### After `docker compose down -v` (clean slate)

When you wipe volumes, Zitadel and OpenFGA come back empty. The local `.env`,
`service-account.pat`, and `test-service-account-key.json` files still hold the OLD
PAT/project/store IDs from before the wipe. You **must** re-bootstrap and recreate
the dependent containers:

```bash
./scripts/setup-zitadel.sh --force-secrets --update-env
docker compose up -d --force-recreate litcal-api litcal-frontend litcal-tests
```

Notes:

- **Always pass `--force-secrets`** when Zitadel volumes were just wiped. Without it,
  the script reuses the local `service-account.pat` which Zitadel no longer recognizes,
  silently writing an invalid PAT to `.env`. (Tracked upstream in the API repo.)
- **Recreate all three app containers**, not just `litcal-api`. The frontend and
  tests containers also read `ZITADEL_CLIENT_ID`/`ZITADEL_PROJECT_ID` and will
  serve stale values otherwise — login flow breaks because the OIDC client_id
  doesn't exist in fresh Zitadel.
- `litcal-api` healthcheck (`GET /health`) doesn't depend on Zitadel, so it
  reports healthy even when its PAT is invalid. Verify Zitadel auth explicitly:

    ```bash
    docker compose exec litcal-api bash -c '
      curl -sS -X POST http://zitadel:8080/management/v1/users/_search \
        -H "Authorization: Bearer $ZITADEL_MACHINE_TOKEN" \
        -H "Host: localhost" \
        -H "Content-Type: application/json" \
        -d "{\"limit\":1}" | head -c 200
    '
    ```

    A 401 / `Errors.Token.Invalid` means the PAT is stale and you need
    `--force-secrets`.

### After re-running `setup-zitadel.sh`

Same recreate step — `litcal-api litcal-frontend litcal-tests`. Compose only
re-evaluates env from `.env` on container creation, not restart.

### API keys (local stack)

The stack makes its own test keys, so it works with the API's `REQUIRE_API_KEY` switch on or off:

- `./scripts/setup-zitadel.sh` with `--update-env` or `--docker-init` first runs `./scripts/setup-api-keys.sh` (it also
  runs alone), which writes
  `LITCAL_API_KEY` and `WS_API_KEY` (`litcal_test_` + 32 hex) and `LITCAL_CLIENT_KEY` and `LITCAL_EXAMPLES_CLIENT_KEY`
  (`litclient_test_` + 64 hex) into `.env`, **only where missing or empty**, and copies them into `.env.development`
  where that file lacks them, so Playwright expects the keys the containers send. It stops before writing if the
  frontend at `FRONTEND_URL` serves this folder's dotfiles (it asks for a throwaway one, following redirects; a `php -S`
  without `router.php` returns it), and when it cannot tell: no `curl`, or a frontend that connects but does not answer.
  It checks only when it has a key to write.
  Running it again keeps every key,
  and `--force-secrets` does not regenerate them either: to change one, edit it in `.env`, then update the same key in
  `.env.development` (the script keeps a different value there and warns), and recreate the containers with
  `docker compose up -d --force-recreate litcal-keys litcal-api litcal-frontend litcal-tests` (compose reads `.env` only when a container is created;
  registration happens each time `litcal-keys` starts). A key already there that is
  not well formed is kept, with a warning.
- The one-shot `litcal-keys` service registers them in the API database on **every** start (after `litcal-migrate`;
  `litcal-api` waits for it) with the API's `mint-official-key.php` / `mint-client-key.php --key=… --if-absent`, so a
  key already registered is success and a wiped database gets them back. An empty key is skipped while the switch is off
  and fails the start while it is on (run `setup-api-keys.sh`). It needs an API
  image with `--if-absent` (LiturgicalCalendarAPI #1187). On an older image it registers nothing: with `REQUIRE_API_KEY`
  on it fails, and so does the start, saying to rebuild the image (`docker compose build litcal-api`); with the switch
  off it only warns and exits 0, since the API then lets every request through. A key revoked by hand, or registered
  under another application/component, is not registered, with the reason in `docker compose logs litcal-keys`; the
  service still tries the other keys, and fails the start only when the switch is on.
- **Turning the switch on locally:** `REQUIRE_API_KEY=true` in `.env`, then
  `docker compose up -d --force-recreate litcal-api`. Then `GET /calendars` without a key answers 401, the pages keep
  working (the frontend sends its keys), and `GET /health` reports `"api_keys": {"required": true, …}`. Remove the
  line (or set it to `false`) and recreate again to turn it off.
- **Rate limits.** Once its client key is registered, every page read counts against the API's client-key buckets
  (by default 300 per IP and 5000 per website, per hour), which a suite run exhausts: the pages then get 429 and render
  nothing. `litcal-api` therefore sets `CLIENT_KEY_PER_IP_LIMIT`, `CLIENT_KEY_PER_SITE_LIMIT` and
  `SUBSCRIPTION_RATE_LIMIT` as high as `UNAUTHENTICATED_RATE_LIMIT`.
- **E2E with the switch on.** CI runs `chromium-ci` a second time with the switch on (the `on` leg of the `suite`
  matrix in `.github/workflows/e2e.yml`, added once the API's `development` has #1187). A spec's own reads of the API,
  made from the test process rather than a page, send `API_KEY_HEADERS` from `e2e/support/apiKey.ts` (the system key;
  never give it to a page). A `page.route()` stub for a keyed GET must match a query string, since the page adds
  `?client_key=…`: use a regex, as a glob such as `'**/tests'` misses `/tests?client_key=…`.
- The healthcheck of `litcal-api` is `GET /health`, which stays open with the switch on (when a keyless `/calendars`
  answers 401) and fails only when the database is unreachable.
- These are test keys for this stack's database only. Calling **staging** from a local machine needs a system key
  minted on staging for that purpose; keep it outside the repositories (an untracked env file of your own, or a
  variable with a name of its own such as `LITCAL_STAGING_API_KEY`), never in a committed file. Never export it as
  `LITCAL_API_KEY` or another of the stack's key names in a shell that runs `docker compose`: compose prefers an
  exported variable to `.env`, so the local containers would get it. `setup-api-keys.sh` stops while one is exported
  with a value different from `.env`'s.

### Single-file bind-mount inode-pinning gotcha

`docker-compose.override.yml` (gitignored, local) bind-mounts each top-level PHP file
individually so JS/CSS/PHP edits propagate to the container without a rebuild.
Directory mounts (`./assets`, `./includes`, `./layout`, etc.) work cleanly: the
directory inode is stable.

**Top-level PHP files are mounted as individual files**, and Docker's single-file
bind-mount pins the host inode at container start. When the Edit tool (or vim, or
any editor using atomic temp+rename) writes to such a file, a new inode is created
and the container keeps serving the OLD inode's content.

If a top-level PHP edit doesn't appear in the browser:

```bash
docker compose up -d --force-recreate litcal-frontend
```

### Useful diagnostic commands

```bash
# What's actually in the container right now?
docker compose exec litcal-frontend grep -c "<some-marker>" /var/www/html/some-file.php

# Compare host vs container env values
docker compose exec litcal-api bash -c 'echo "$ZITADEL_MACHINE_TOKEN"' | tail -c 12
grep "^ZITADEL_MACHINE_TOKEN=" .env | tail -c 12

# Confirm a service has come up healthy after recreate
until docker compose ps litcal-api --format '{{.Status}}' | grep -q "healthy"; do sleep 1; done
```

## Additional Documentation

- [Parent monorepo CLAUDE.md](../CLAUDE.md) - Architecture and component library methods
- `docs/AUTHENTICATION_ROADMAP.md` - JWT implementation details
- `README.md` - Project overview
