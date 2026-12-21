# Ambrosian Diocesan Form Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan
> task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the particular calendars hub open an existing Ambrosian diocesan calendar in the diocesan form, and let the form load, edit, save
and delete it through the Ambrosian rite's routes, keeping its `setProperty` rows unchanged.

**Architecture:** The proxied `API` object gains a `rite`, from which the data path and the events catalogs are derived. The diocesan deep
link opens an Ambrosian diocese by its metadata, locks its identity, and offers its own locales. `setProperty` rows are kept apart on load
like patron rows, listed read-only, and appended to the save with their names in every locale.

**Tech Stack:** vanilla ES modules, Bootstrap 5, jQuery multiselect, PHP gettext (`includes/messages.php`), vitest + jsdom.

**Spec:** `docs/superpowers/specs/2026-12-21-ambrosian-diocesan-form-design.md`

## Global Constraints

- Roman dioceses load, save and behave exactly as before: every existing test passes unchanged, apart from the hub tests Task 2 rewrites.
- Ambrosian data path: `${RegionalDataUrl}/ambrosian/diocese/{id}` (and `/{locale}`); Roman stays `${RegionalDataUrl}/diocese/{id}`.
- Ambrosian catalogs: the diocese's `${EventsUrl}/ambrosian/diocese/{id}`, then `${EventsUrl}/ambrosian`; no national catalog, no General Roman
    Calendar catalog.
- No Ambrosian calendar is ever created: no `create` action, no PUT to an Ambrosian path, a 404 shows "Calendar not found".
- `setProperty` rows are saved as loaded, `form_rownum` aside; their event keys' names are kept in every locale of `payload.i18n`.
- An Ambrosian calendar's locales are its `metadata.locales` (`it_IT`, `la_VA`), not filtered by region, by `AvailableLocalesWithRegion`, or by
    the official-locale gate. `la_VA` is absent from `AvailableLocalesWithRegion` (ICU has no `la_VA`), so it must still be accepted and labelled.
- New UI strings go in `includes/messages.php` with a translators' comment; numbered placeholders only.
- Each new or changed function keeps ESLint complexity at 8 or below:
    `npx eslint --no-config-lookup --rule '{"complexity":["warn",8]}' -f json <file>`.
- vitest must exit 0 (unhandled errors fail CI even when every test passes); `yarn lint` and `yarn typecheck` stay clean.

## Review Focus

1. **Latin dropped on save.** A save of an Ambrosian calendar must keep `la_VA` in `metadata.locales` and send its names: the API replaces each
      locale's file, so losing it deletes the Latin names. Test in Task 3.
2. **Name of a grade-only `setProperty` row.** Bergamo's `StsProtaseGervase` has only grade and common rows, yet a name in each locale; the save
      must carry it. Test in Task 5.
3. **A save after reloading another locale.** Switching the current locale reloads names; the `setProperty` names must survive into the next
      save. Test in Task 5.
4. **The nation select lacks CH.** Lugano must open although Switzerland has no Roman national calendar. Test in Task 3.
5. **Breadcrumb and delete on the Ambrosian path.** Choosing the diocese must keep `rite` in the breadcrumb, and delete must go to the
      Ambrosian path. Tests in Tasks 1 and 3.

---

### Task 1: Rite in the proxied API object

**Files:**

- Modify: `assets/js/extending.js` (`buildRegionalDataPath`, `apiPropertySanitizers`, `sanitizeApiMethod`, `sanitizeProxiedAPI.get` `clear`,
    the `API` initial object and its typedef)
- Test: `assets/js/__tests__/extendingApiProxyAndCarouselReset.test.js`

**Interfaces:**

- Produces: `API.rite` (`'roman'` default; only `'roman'` or `'ambrosian'` accepted, others rejected with `console.error` as other fields);
    `buildRegionalDataPath(category = '', key = '', rite = ROMAN_RITE): string`; `API.clear()` resets `rite` to `'roman'`. `path` is re-derived when
    `rite` is set, exactly as for `category` and `key`.

- [ ] **Step 1: Write the failing tests** (in the existing `sanitizeProxiedAPI` describe, using the exported `sanitizeProxiedAPI` on a fresh target)
    - `derives the Ambrosian diocesan path from the rite`: set category `diocese`, key `lugano_ch`, rite `ambrosian` → path
        `http://localhost:8000/data/ambrosian/diocese/lugano_ch`; set rite `roman` → `http://localhost:8000/data/diocese/lugano_ch`.
    - `rejects an unknown rite`: rite `byzantine` leaves rite and path unchanged.
    - `clear() resets the rite to roman`.
    - The same path whichever order category, key and rite are set in.
- [ ] **Step 2: Run** `yarn vitest run assets/js/__tests__/extendingApiProxyAndCarouselReset.test.js` — the new tests FAIL.
- [ ] **Step 3: Implement.** The rite segment goes between `RegionalDataUrl` and the category only when it is not Roman, so Roman paths
    are byte-for-byte unchanged. A non-diocesan category with rite `ambrosian` has no route; the sanitizer leaves that to callers (only the
    diocesan form sets it).
- [ ] **Step 4: Run** the same file, then the whole suite `yarn vitest run`: PASS, exit 0.
- [ ] **Step 5: Commit** `feat: derive the regional data path from the rite`.

### Task 2: The hub offers Edit on Ambrosian dioceses

**Files:**

- Modify: `assets/js/particularCalendarsTree.js` (diocese node, ~l.250-258; the `note` typedef ~l.46), `assets/js/particularCalendarsNavigator.js`
    (remove the `ambrosian-unsupported` message and note mapping), `includes/messages.php` (remove `'Navigator - ambrosian-unsupported'`),
    `CLAUDE.md` (the "Groups" bullet: Ambrosian dioceses now have actions)
- Test: `assets/js/__tests__/particularCalendarsTree.test.js`, `assets/js/__tests__/particularCalendarsNavigator.test.js`

**Interfaces:**

- Produces: an existing Ambrosian diocese node gets `edit` under the Roman rule (editor/admin on `ambrosian/{id}`, or global admin);
    never `create` (a non-existent Ambrosian diocese with rights gets no action); `request` unchanged; no `note`. `actionUrl(node, 'edit')` already
    yields `extending.php?choice=diocesan&calendar={id}&rite=ambrosian`.

- [ ] **Step 1: Rewrite the failing tests** at l.148-201: replace `offers no action, with the ambrosian-unsupported note…` by
    - `offers edit on an existing Ambrosian diocese to a global admin` → `actions` equal `['edit']`, `note` undefined;
    - `offers edit to an editor of ambrosian/lugano_ch` and nothing to an editor of `roman/lugano_ch`;
    - `never offers create on an Ambrosian diocese`, even to a global admin, for an id not in the metadata;
    - `keeps request for a user without rights`;
    - `links edit to the diocesan form with rite=ambrosian` → `actionUrl(node,'edit')` is
        `extending.php?choice=diocesan&calendar=lugano_ch&rite=ambrosian`.
    Drop the `note !== 'ambrosian-unsupported'` filter at l.148. In the navigator test, remove the message fixture line.
- [ ] **Step 2: Run** `yarn vitest run assets/js/__tests__/particularCalendarsTree.test.js` — FAIL.
- [ ] **Step 3: Implement.** Replace the Ambrosian block with one that only removes `create`.
- [ ] **Step 4: Run** both test files and the suite: PASS, exit 0. `grep -rn ambrosian-unsupported assets includes` finds nothing.
- [ ] **Step 5: Commit** `feat(navigator): offer edit on Ambrosian diocesan calendars`.

### Task 3: Open an Ambrosian diocese in the form

**Files:**

- Modify: `assets/js/extending.js` (`openDiocesanDeepLink` ~l.742, the diocese-chosen handler ~l.5685-5735 for breadcrumb and locales,
    `sanitizeApiLocale` ~l.985, `translationTemplate` ~l.1110, `loadDiocesanCalendarData` 404 branch ~l.4285), `extending.php` (a hidden
    `#diocesanCalendarRiteBadge` beside the diocese field), `includes/messages.php`
- Create: `assets/js/__tests__/extendingAmbrosianDiocese.test.js`, built like `extendingDiocesanPatronRows.test.js` (jsdom fixture with the ids
    `extending.php` renders, stubbed `fetch`, the module imported once)

**Interfaces:**

- Consumes: `API.rite` (Task 1).
- Produces:
    - `CalendarOwnLocales: Set<string>` — the open Ambrosian calendar's `metadata.locales`; empty otherwise.
    - `localeLabel(locale: string): string` — `AvailableLocalesWithRegion[locale]`, else `new Intl.DisplayNames([LOCALE], { type: 'language' })`
        of the language plus the region's display name in parentheses, else the locale itself.
    - `isAmbrosianDiocese(): boolean` — `API.category === 'diocese' && API.rite === 'ambrosian'`.
    - `sanitizeApiLocale` also accepts a locale in `CalendarOwnLocales`.
- Messages: `'Ambrosian rite'` → `_('Ambrosian rite')` (translators: label beside a diocese whose calendar follows the Ambrosian rite).

Fixture: `LitCalMetadata.diocesan_calendars` holds `{ calendar_id: 'lugano_ch', nation: 'CH', diocese_name: 'Lugano', locales: ['it_IT','la_VA'],
timezone: 'Europe/Zurich', rite: 'ambrosian' }` and a Roman diocese; `national_calendars_keys` has `IT` but not `CH`; `DiocesesList` has Lugano
under CH; `AvailableLocalesWithRegion` has `it_IT` but **not** `la_VA`. The data stub serves Lugano's real shape (2 dated rows, 5 `setProperty`
rows, as in the API's `rite/ambrosian/calendars/dioceses/CH/lugano_ch/Lugano.json`); a second Ambrosian entry `milano_it` (IT) serves two
dated rows only, for the save tests before Task 5.

- [ ] **Step 1: Write the failing tests**
    - `opens lugano_ch from ?choice=diocesan&calendar=lugano_ch&rite=ambrosian` → the first data GET is
        `http://localhost:8000/data/ambrosian/diocese/lugano_ch` (any `client_key` query aside); nation field `CH`, diocese field `Lugano`, both
        `disabled`; `#diocesanCalendarRiteBadge` visible with text `Ambrosian rite`.
    - `offers the calendar's own locales, Latin included` → `#diocesanCalendarLocales` selected values `['it_IT','la_VA']`;
        `.currentLocalizationChoices` offers both; the `la_VA` option's label is not empty and not `undefined`.
    - `keeps la_VA in the saved metadata` → open `milano_it` (fixture: IT, `it_IT` and `la_VA`, two dated rows only, no `setProperty` rows,
        which Task 5 handles), click save: the PATCH goes to the Ambrosian path, `metadata.locales` equals
        `['it_IT','la_VA']`, `metadata.rite` is absent or `'ambrosian'` as loaded, and `i18n` has both `it_IT` and `la_VA` keys.
    - `keeps the rite in the breadcrumb` → the breadcrumb's middle segment is the Ambrosian label (`Messages['Navigator - ambrosian']`).
    - `refuses an Ambrosian id the metadata does not list` → toast `Calendar not found`, no data GET.
    - `does not offer to create on a 404` → stub the GET with 404: no PUT is ever sent on save, toast `Calendar not found`, fields stay locked.
    - `deletes on the Ambrosian path` → the delete request URL is `http://localhost:8000/data/ambrosian/diocese/lugano_ch`.
    - `a Roman deep link still opens as before` → `?choice=diocesan&calendar=<roman id>&rite=roman` GETs `/data/diocese/<roman id>`, fields enabled.
- [ ] **Step 2: Run** `yarn vitest run assets/js/__tests__/extendingAmbrosianDiocese.test.js` — FAIL.
- [ ] **Step 3: Implement.**
    - `openDiocesanDeepLink`: for `rite === 'ambrosian'`, require a metadata entry with that rite; set `API.rite`, fill `CalendarOwnLocales`, add
        the nation option to `#diocesanCalendarNationalDependency` if missing (label via `Intl.DisplayNames` region), select it as a user would, add the
        diocese option to `#DiocesesList` if missing, select the diocese, then disable both fields and show the badge. Keep the Roman branch as is.
    - Diocese-chosen handler: `updateBreadcrumb(API.key, API.rite)`; build the locale options from `diocesan_calendar.locales` with `localeLabel`
        when `isAmbrosianDiocese()`, rather than filtering `AvailableLocalesWithRegion`.
    - `translationTemplate`: use `localeLabel(locale)` for the title.
    - 404 branch: when `isAmbrosianDiocese()`, do not set `API.method = 'PUT'`; show `Calendar not found` and keep save disabled.
- [ ] **Step 4: Run** the new file and the suite: PASS, exit 0. Complexity check on `extending.js` shows no new function above 8.
- [ ] **Step 5: Commit** `feat: open Ambrosian diocesan calendars in the diocesan form`.

### Task 4: Ambrosian events catalogs

**Files:**

- Modify: `assets/js/extending.js` (`getEventsUrlForCategory` ~l.2678, `catalogsInLookupOrder` ~l.4663, `loadNationalEvents` ~l.4685 and
    `prefetchNationalEvents`, and every other reader of `nationalEventsUrl(diocesanNation())` in the diocesan form)
- Test: `assets/js/__tests__/extendingAmbrosianDiocese.test.js`

**Interfaces:**

- Consumes: `API.rite`, `isAmbrosianDiocese()` (Tasks 1, 3).
- Produces:
    - `diocesanEventsUrl(): string` — `${EventsUrl}/ambrosian/diocese/${API.key}` when Ambrosian, else `${EventsUrl}/${API.category}/${API.key}`.
    - `patronCatalogUrl(nation: string): string` — `${EventsUrl}/ambrosian` when Ambrosian, else `nationalEventsUrl(nation)`.
    - `catalogsInLookupOrder()` reads `[diocesanEventsUrl(), ${EventsUrl}/ambrosian]` when Ambrosian; the Roman order is unchanged.
    - `loadNationalEvents(nation, locale)` and the prefetch fetch `patronCatalogUrl(nation)`; the prefetch does not skip for an Ambrosian
        calendar whose nation has no national calendar.

- [ ] **Step 1: Write the failing tests**
    - `reads the diocese's Ambrosian catalog` → after open, a GET to `http://localhost:8000/events/ambrosian/diocese/lugano_ch`; none to
        `/events/nation/CH`, `/events/diocese/lugano_ch` or bare `/events`.
    - `offers patron candidates from the Ambrosian catalog` → the stubbed `/events/ambrosian` lists `StCharlesBorromeo`; opening the patron
        pop-up offers it; no request to `/events/nation/CH`.
    - `names a dated row from the Ambrosian catalog` when the diocese catalog lacks it but `/events/ambrosian` has it.
    - Roman: the existing `extendingDiocesanPatronRows.test.js` stays green unchanged.
- [ ] **Step 2: Run** the file — FAIL.
- [ ] **Step 3: Implement** the two URL helpers and route the readers through them.
- [ ] **Step 4: Run** the file and the suite: PASS, exit 0.
- [ ] **Step 5: Commit** `feat: read the Ambrosian events catalogs for Ambrosian dioceses`.

### Task 5: `setProperty` rows, read-only and saved unchanged

**Files:**

- Create: `assets/js/diocesanPropertyRows.js` (pure: no DOM reads, no fetch)
- Modify: `assets/js/extending.js` (`fillDiocesanFormWithData` ~l.4498, the per-locale translation loads, `saveDiocesanCalendar_btnClicked`
    ~l.5995), `extending.php` (a `#diocesanPropertyRows` container after the patron editor), `includes/messages.php`
- Test: `assets/js/__tests__/diocesanPropertyRows.test.js`, `assets/js/__tests__/extendingAmbrosianDiocese.test.js`

**Interfaces:**

- Produces, in `diocesanPropertyRows.js`:
    - `isPropertyRow(entry): boolean` — `entry?.metadata?.action === 'setProperty'`.
    - `propertyStateFromLoad(litcal: object[]): object[]` — deep copies of the `setProperty` rows, `liturgical_event.name` removed, in load order.
    - `propertyPayloadRows(state: object[], firstRownum: number): object[]` — deep copies with `metadata.form_rownum` = `firstRownum + index`,
        nothing else changed.
    - `propertyNames(state, namesByLocale: Object<string, Object<string,string>>): Object<string, Object<string,string>>` — per locale, the
        loaded name of each row's `event_key`, where the locale has one.
    - `propertyRowsHtml(state, { eventName: (key) => string, messages }): string` — a read-only table: celebration, property, value
        (grade label / common / "—" for name), since, until; empty string for no rows. Escapes all data.
- In `extending.js`: `DiocesanPropertyState` (array, reset where `DiocesanPatronState` resets); the names of property rows per locale kept from
    every load (the primary load's `liturgical_event.name` and each `TranslationData` locale map), so a later locale reload does not lose them.
- Messages (each with a translators' comment): `'Diocesan property changes'` → `_('Changes to existing celebrations')`;
    `'Diocesan property changes read-only'` → `_('These changes cannot be edited here yet: they are saved as they are.')`. Reuse the existing
    Messages for grade, common and name labels where present.

- [ ] **Step 1: Write the failing unit tests** (`diocesanPropertyRows.test.js`) on Lugano's 5 rows:
    - `propertyStateFromLoad` keeps exactly the 5 `setProperty` rows, in order, without `name`, and does not mutate its input.
    - `propertyPayloadRows(state, 3)` → `form_rownum` 3..7, every other field deep-equal to the loaded row.
    - `propertyNames` → for `it_IT` and `la_VA`, names of `StsProtaseGervase` and `StFrancisOfAssisi` only.
    - `propertyRowsHtml` escapes a name containing `<b>"` and returns `''` for no rows.
- [ ] **Step 2: Write the failing page tests** (`extendingAmbrosianDiocese.test.js`):
    - `lists setProperty rows read-only` → `#diocesanPropertyRows` shows 5 rows, no inputs inside; the dated carousel holds only the 2 dated rows.
    - `saves setProperty rows unchanged` → PATCH body `litcal` = dated rows, then patron rows, then the 5 rows equal to the load but for
        `form_rownum`.
    - `keeps a grade-only row's name in every locale` (Bergamo fixture: `StsProtaseGervase` with grade and common rows, names in `it_IT` and
        `la_VA`) → `i18n.it_IT.StsProtaseGervase` and `i18n.la_VA.StsProtaseGervase` equal the loaded names.
    - `keeps them after switching the current locale` → switch `.currentLocalizationChoices` to `la_VA` (reload), save: both locales still carry them.
    - Roman diocese with no `setProperty` rows: payload unchanged from before (existing tests).
- [ ] **Step 3: Run** both files — FAIL.
- [ ] **Step 4: Implement.** In `fillDiocesanFormWithData`, keep property rows out of the dated loop (as patron rows are) and fill
    `DiocesanPropertyState`. In the save, filter them out of `datedRows`, append `propertyPayloadRows(DiocesanPropertyState, datedRows.length +
    patron rows)` after the patron rows, and merge `propertyNames(...)` into `payload.i18n` for every locale in `metadata.locales`, after the dated
    and patron names, without overwriting a name already set.
- [ ] **Step 5: Run** both files and the suite: PASS, exit 0; lint, typecheck, complexity clean.
- [ ] **Step 6: Commit** `feat: keep the setProperty rows of a diocesan calendar on save`.

### Task 6: Strings and docs

**Files:**

- Modify: `CLAUDE.md` (Rite awareness / navigator notes: Ambrosian dioceses open in the diocesan form via the hub; `setProperty` rows are
    read-only), `includes/messages.php` (verify the new keys from Tasks 3 and 5)

- [ ] **Step 1:** `composer lint`, `composer analyse`, `composer lint:md`, `yarn lint`, `yarn typecheck`, `yarn vitest run` all exit 0.
- [ ] **Step 2: Commit** `docs: Ambrosian diocesan calendars in the diocesan form`.
