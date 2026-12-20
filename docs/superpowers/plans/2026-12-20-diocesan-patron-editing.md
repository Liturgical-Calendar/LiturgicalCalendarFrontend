# Editing diocesan patron rows Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the diocesan editor add, change and remove a diocese's `makePatron` rows, and save them with their titles
in every locale.

**Architecture:** The patron rows become an editor state, an array kept in `extending.js` and handled by pure functions
in `assets/js/diocesanPatronRows.js` (state changes, validation, payload, HTML). `extending.js` renders the state into
`#diocesanPatronCelebrations`, updates it from the inputs, and builds the save's patron rows and titles from it. Adding
a row goes through the shared `#makePatronActionPrompt` pop-up, marked as diocesan while open.

**Tech Stack:** vanilla ES modules, Bootstrap 5 modals, jQuery bootstrap-multiselect, PHP gettext strings, vitest +
jsdom.

**Spec:** `docs/superpowers/specs/2026-12-20-diocesan-patron-editing-design.md`

## Global Constraints

- A saved patron row is `{ liturgical_event: { event_key, grade }, metadata: { action: 'makePatron', since_year, form_rownum[, until_year][, url] } }`;
  no `name`, `day`, `month`, `color` or `common`.
- `grade` is an integer, at most 6. The grade select offers 2 to 6; a loaded grade outside that range is kept.
- `since_year` is required, an integer from 1970 to 9999. `until_year` is optional; when given, an integer at most
  9999 and greater than `since_year`.
- At most one patron row per `event_key`.
- An empty title writes no key; never `""` or `"undefined"`. Titles go in `i18n[locale][event_key]`, every locale of
  `metadata.locales` gets a map.
- `form_rownum` is the row's 0-based position in the patron table at save time.
- The national form's behaviour is unchanged; the only shared code edited is `validateActionPromptInput` (Task 4).
- #707's guards stay: `diocesanSaveReady` for PATCH, `cancelDiocesanLoads`, the per-load `TranslationData` reset.
- Interface strings go in `includes/messages.php` with a `/** translators: … */` comment, numbered placeholders.
- Commits are signed (`. ~/.keychain/MissioDigitalis-sh` in the same command as `git commit -S`); never `--no-verify`.
- Before each commit: `npx vitest run`, `yarn lint`, `yarn typecheck`, and `composer lint` when PHP changed.

## Review Focus

1. A title typed in one locale, then the current locale switched (reload): the edit is gone, and nothing typed is
   saved into the wrong locale. Pinned in Task 3 ("drops unsaved patron edits on a locale reload").
2. A patron row removed, then the same celebration added again: one row, no duplicate key, titles empty. Pinned in
   Task 4 ("offers a removed celebration again, with empty titles").
3. A title cleared to empty in another locale whose cache has one: the save writes no key for it. Pinned in Task 1
   (`titleOf` "an explicit empty title wins over the cache") and Task 3.
4. The national form after a diocesan pop-up was opened and closed: its list is the full catalog. Pinned in Task 4
   ("leaves the national pop-up's list as it was").
5. A calendar of patron rows alone, new (PUT): saves. Pinned in Task 3 ("creates a calendar of patron rows alone").

---

### Task 1: Patron state, validation and payload (pure functions)

**Files:**

- Modify: `assets/js/diocesanPatronRows.js`
- Test: `assets/js/__tests__/diocesanPatronRows.test.js`

**Interfaces:**

- Produces (all exported from `diocesanPatronRows.js`):
    - `@typedef PatronRow { event_key: string, grade: number, since_year: number|null, until_year: number|null, url?: string, titles: Object<string,string> }`.
      `titles` holds only the locales whose title is known from the load or was typed; a locale absent from it falls back
      to the cache.
    - `patronStateFromLoad(patronRows: Array<litcalRow>, currentLocale: string): PatronRow[]` — `titles[currentLocale]` is
      the row's `liturgical_event.name` when a non-empty string, otherwise `titles` is `{}`.
    - `titleOf(row: PatronRow, locale: string, cached: Object<string,string>|undefined): string` — `row.titles[locale]`
      if the key is present (even `''`), else `cached?.[row.event_key] ?? ''`.
    - `addPatron(state, { event_key, grade, year }): PatronRow[]` — appends `{ event_key, grade: clampGrade(grade), since_year: year, until_year: null, titles: {} }`;
      returns `state` unchanged if `event_key` is already in it.
    - `clampGrade(grade: number): number` — `Math.min(6, Math.max(2, grade))`.
    - `updatePatron(state, eventKey: string, changes: Partial<PatronRow>): PatronRow[]` — `changes.titles` merges into the
      row's titles.
    - `removePatron(state, eventKey: string): PatronRow[]`.
    - `patronRowErrors(row: PatronRow): { since_year?: string, until_year?: string }` — values are the message keys
      `'Patron since year invalid'` and `'Patron until year invalid'`.
    - `patronPayloadRows(state): Array<litcalRow>` — the saved shape in Global Constraints, `form_rownum` = index.
    - `addPatronTitles(i18n, state: PatronRow[], locales: string[], cachedFor: (locale) => Object|undefined)` — replaces
      the current signature: for each locale, `titleOf(row, locale, cachedFor(locale))`, written only when non-empty.
    - `patronCandidates(catalog: Array<{event_key, name}>, excludedKeys: Set<string>): Array<{event_key, name}>`.
- Removed: `ownTitlesOf` (its job moves to `patronStateFromLoad`), once Task 3 stops using it. Keep it exported until
  Task 3.

- [ ] **Step 1: Write the failing tests**

```js
describe('patronStateFromLoad', () => {
    it('keeps the key, grade, years, url, and the current locale\'s own title', () => {
        const rows = [
            { liturgical_event: { event_key: 'StsPeterPaulAp', grade: 6, name: 'Santi Pietro e Paolo, patroni' },
              metadata: { action: 'makePatron', since_year: 1970, form_rownum: 0, url: 'https://example.org/%s' } },
            { liturgical_event: { event_key: 'StPiusV', grade: 3 },
              metadata: { action: 'makePatron', since_year: 1980, until_year: 2030, form_rownum: 1 } },
        ];
        expect(patronStateFromLoad(rows, 'it_IT')).toEqual([
            { event_key: 'StsPeterPaulAp', grade: 6, since_year: 1970, until_year: null, url: 'https://example.org/%s',
              titles: { it_IT: 'Santi Pietro e Paolo, patroni' } },
            { event_key: 'StPiusV', grade: 3, since_year: 1980, until_year: 2030, titles: {} },
        ]);
    });
});

describe('titleOf', () => {
    const row = { event_key: 'StPiusV', titles: { en_US: '' } };
    it('an explicit empty title wins over the cache', () => {
        expect(titleOf(row, 'en_US', { StPiusV: 'Saint Pius V, patron' })).toBe('');
    });
    it('falls back to the cache, else empty', () => {
        expect(titleOf(row, 'de_DE', { StPiusV: 'Hl. Pius V.' })).toBe('Hl. Pius V.');
        expect(titleOf(row, 'de_DE', undefined)).toBe('');
    });
});

describe('addPatron / updatePatron / removePatron', () => {
    it('adds once per key, clamps the grade into 2..6, and starts with no titles', () => {
        let s = addPatron([], { event_key: 'Willibrord', grade: 7, year: 2026 });
        s = addPatron(s, { event_key: 'Willibrord', grade: 3, year: 2026 });
        expect(s).toEqual([{ event_key: 'Willibrord', grade: 6, since_year: 2026, until_year: null, titles: {} }]);
        expect(addPatron([], { event_key: 'X', grade: 0, year: 2026 })[0].grade).toBe(2);
    });
    it('merges titles on update and removes by key', () => {
        let s = addPatron([], { event_key: 'Willibrord', grade: 6, year: 2026 });
        s = updatePatron(s, 'Willibrord', { titles: { nl_NL: 'Willibrord, patroon' } });
        s = updatePatron(s, 'Willibrord', { titles: { en_US: '' }, until_year: 2040 });
        expect(s[0].titles).toEqual({ nl_NL: 'Willibrord, patroon', en_US: '' });
        expect(s[0].until_year).toBe(2040);
        expect(removePatron(s, 'Willibrord')).toEqual([]);
    });
});

describe('patronRowErrors', () => {
    const row = y => ({ event_key: 'K', grade: 3, titles: {}, ...y });
    it.each([
        [{ since_year: null, until_year: null }, { since_year: 'Patron since year invalid' }],
        [{ since_year: 1969, until_year: null }, { since_year: 'Patron since year invalid' }],
        [{ since_year: 1970.5, until_year: null }, { since_year: 'Patron since year invalid' }],
        [{ since_year: 2000, until_year: 2000 }, { until_year: 'Patron until year invalid' }],
        [{ since_year: 2000, until_year: 10000 }, { until_year: 'Patron until year invalid' }],
        [{ since_year: 1970, until_year: 9999 }, {}],
        [{ since_year: 1970, until_year: null }, {}],
    ])('%o gives %o', (years, errors) => expect(patronRowErrors(row(years))).toEqual(errors));
});

describe('patronPayloadRows', () => {
    it('writes the saved shape, numbered by position, with until_year and url only when present', () => {
        const s = [
            { event_key: 'A', grade: 5, since_year: 1970, until_year: null, url: 'https://e.org', titles: { it_IT: 'x' } },
            { event_key: 'B', grade: 3, since_year: 1990, until_year: 2001, titles: {} },
        ];
        expect(patronPayloadRows(s)).toEqual([
            { liturgical_event: { event_key: 'A', grade: 5 }, metadata: { action: 'makePatron', since_year: 1970, form_rownum: 0, url: 'https://e.org' } },
            { liturgical_event: { event_key: 'B', grade: 3 }, metadata: { action: 'makePatron', since_year: 1990, form_rownum: 1, until_year: 2001 } },
        ]);
    });
});

describe('patronCandidates', () => {
    it('drops the excluded keys and keeps the catalog order', () => {
        const catalog = [{ event_key: 'A', name: 'a' }, { event_key: 'B', name: 'b' }, { event_key: 'C', name: 'c' }];
        expect(patronCandidates(catalog, new Set(['B']))).toEqual([catalog[0], catalog[2]]);
    });
});
```

Rewrite the existing `addPatronTitles` tests for the new signature: a typed title, a cached title, an explicit `''`
over a cached title (no key), `"undefined"` never written, and every locale getting a map.

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run assets/js/__tests__/diocesanPatronRows.test.js`
Expected: FAIL, `patronStateFromLoad` (and the others) not exported.

- [ ] **Step 3: Implement the functions listed under Interfaces in `assets/js/diocesanPatronRows.js`**

Return new arrays and row objects; never mutate the state passed in. Update the module's doc comment: the rows are
edited now, not read-only.

- [ ] **Step 4: Run them and see them pass**

Run: `npx vitest run assets/js/__tests__/diocesanPatronRows.test.js` → PASS. `extendingDiocesanPatronRows.test.js`
calls the old `addPatronTitles`: adapt that one call in `extending.js` to the new signature now, passing
`patronStateFromLoad(saveObj.payload.litcal.filter(isPatronRow), API.locale)` with `DiocesanPatronTitles` as its
current-locale titles, so the whole suite stays green until Task 3 replaces it.

- [ ] **Step 5: Commit** — `feat(diocesan): patron row state, validation and payload functions (#702)`

### Task 2: The editor's HTML (pure function)

**Files:**

- Modify: `assets/js/diocesanPatronRows.js` (replace `patronCelebrationsHtml`)
- Test: `assets/js/__tests__/diocesanPatronRows.test.js`

**Interfaces:**

- Consumes: `PatronRow`, `titleOf`, `patronRowErrors` (Task 1).
- Produces: `patronEditorHtml(state: PatronRow[], options): string`, with these options:

    ```js
    options = {
        locales: string[], currentLocale: string, unloadedLocales: Set<string>,
        cachedFor: (locale) => Object|undefined, catalogName: (key) => string|undefined,
        messages: Object, localeName: (locale) => string,
    }
    ```

    `locales` is the live selection, current locale first. The markup contract later tasks rely on:
    - each row `<tr data-event-key="…">`;
    - fields carry `class="patronField"` and `data-field` = `grade` | `since_year` | `until_year` | `title`; title inputs
      also `data-locale`;
    - grade `<select>` options 2..6 with `messages.GradeNames[g]`, plus the row's grade as an extra selected option when
      outside 2..6;
    - `since_year` input `type="number" required min="1970" max="9999" step="1"`; `until_year` the same without
      `required`;
    - a title input for a locale in `unloadedLocales` is `disabled`, empty, with `title="${messages['Calendar not loaded in this language']}"`;
    - a field with an error from `patronRowErrors` gets `is-invalid` and a following `.invalid-feedback` with
      `messages[errorKey]`;
    - remove button `<button type="button" class="btn btn-sm btn-outline-danger removePatronRow" aria-label="${messages['Remove patronal celebration']}">`;
    - after the table, `<button type="button" id="addDiocesanPatron" class="btn btn-sm btn-primary" data-bs-toggle="modal" data-bs-target="#makePatronActionPrompt">`
      labelled `messages['Add patronal celebration']`;
    - heading `messages['Patronal celebrations']` and help `messages['Patronal celebrations help']`, as now;
    - with an empty state: the heading, help and add button, no table.

- [ ] **Step 1: Write the failing tests** — `describe('patronEditorHtml')`, rendering into a `<div>` and asserting:
    - "one title input per selected locale, current first, filled by `titleOf`" (current from `titles`, another from
      `cachedFor`);
    - "disables, empties and labels the title input of an unloaded locale";
    - "selects the row's grade, and keeps one outside 2..6 as an extra option" (grade 1 → 6 options, `1` selected);
    - "marks year errors" (since 1969 → `[data-field="since_year"].is-invalid` and its feedback text);
    - "shows the add button and no table without rows";
    - "escapes event keys, names and titles" (a title `<b>"x"</b>` appears as text, not markup).
- [ ] **Step 2: Run, see them fail** — `npx vitest run assets/js/__tests__/diocesanPatronRows.test.js`, FAIL.
- [ ] **Step 3: Implement `patronEditorHtml`**, with `escapeHtml` on every interpolated value; delete
      `patronCelebrationsHtml` and its tests, and point `showDiocesanPatronRows` in `extending.js` at the new function with
      a state built as in Task 1 Step 4, so the suite stays green.
- [ ] **Step 4: Run, see them pass**, then the full `npx vitest run`.
- [ ] **Step 5: Commit** — `feat(diocesan): editable patron rows markup (#702)`

### Task 3: Wire the editor into the diocesan form

**Files:**

- Modify: `assets/js/extending.js`, `includes/messages.php`
- Test: `assets/js/__tests__/extendingDiocesanPatronRows.test.js`

**Interfaces:**

- Consumes: everything from Tasks 1–2.
- Produces in `extending.js`:
    - `let DiocesanPatronState = []`, replacing `DiocesanPatronTitles`;
    - `renderDiocesanPatronRows(): void`, replacing `showDiocesanPatronRows`: renders `patronEditorHtml` into
      `#diocesanPatronCelebrations`, which is visible whenever a diocese is chosen (`diocesanCalendarChosen()`), hidden
      otherwise;
    - `diocesanPatronLocales(): { locales: string[], unloadedLocales: Set<string> }` — `locales` = the selected options of
      `#diocesanCalendarLocales`, current first; `unloadedLocales` = those, other than the current, that are in
      `CalendarData.metadata?.locales` while `API.method === 'PATCH'` and have no entry in `TranslationData.get(API.path)`;
    - `diocesanEventCount()` counts `DiocesanPatronState.length` instead of `CalendarData.litcal`'s patron rows.

Changes:

1. `fillDiocesanFormWithData`: `DiocesanPatronState = patronStateFromLoad(patronRows, API.locale)`, then render.
2. Each place that runs `showDiocesanPatronRows([])` (the two form resets) sets `DiocesanPatronState = []` and renders.
   Choosing a diocese renders too, so a new diocese shows the add button.
3. Where `loadDiocesanCalendarData` stores another locale's names in `TranslationData` (`requestPath`), render again,
   so cached titles and the unloaded state update; skip when the load is stale.
4. The `calendarLocales` change handler, when `API.category === 'diocese'`, renders again.
5. Delegated listeners on `#diocesanPatronCelebrations`: `input` on `.patronField` → `updatePatron` (grade and years as
   integers, `''` → `null`; title → `{ titles: { [locale]: value } }`) without re-rendering, but set or clear
   `is-invalid` on the two year inputs of that row from `patronRowErrors`; click on `.removePatronRow` →
   `removePatron` and render.
6. `saveDiocesanCalendar_btnClicked`:
    - before the overlay: if any row has `patronRowErrors`, render (to show them), toast
      `Messages['Patron rows invalid']` with `Messages['Error']`, return;
    - `saveObj.payload.litcal` = the non-patron rows of `CalendarData.litcal` followed by
      `patronPayloadRows(DiocesanPatronState)`;
    - `addPatronTitles(saveObj.payload.i18n, DiocesanPatronState, metadata.locales, locale => TranslationData.get(API.path)?.get(locale))`;
    - remove the `isPatronRow` special case in the `i18n[API.locale]` reduce (patron rows are no longer in the
      reduced list's names; the reduce must skip them).
7. After a successful save, keep the state (the calendar now holds it); the following load replaces it as today.
8. `includes/messages.php`: replace the `'Patronal celebrations help'` text with

    ```php
    _('The diocese keeps these celebrations of the General Roman Calendar or of the nation at a grade of its own, '
        . 'and may give them a title of its own in each language. Leave a title empty to keep the celebration\'s usual name.')
    ```

    and add, each with a translators comment: `'Add patronal celebration'`, `'Remove patronal celebration'`,
    `'Title in %1$s'` (column heading, the language name), `'Patron since year invalid'`
    (`_('Enter a year from 1970 to 9999.')`), `'Patron until year invalid'`
    (`_('Leave empty, or enter a year after the start year, up to 9999.')`), `'Patron rows invalid'`
    (`_('Correct the patronal celebrations marked in red before saving.')`). Remove `ownTitlesOf` from
    `diocesanPatronRows.js` and its tests.

- [ ] **Step 1: Write the failing tests** in `extendingDiocesanPatronRows.test.js` (the fixture's two-locale diocese;
      add `Messages` keys the stub lacks):
    - "changes a patron row's grade, years and titles, and saves them" — load, set Rome's `StsPeterPaulAp` grade to 5,
      until to 2040, its `en_US` title to `'Saints Peter and Paul, patrons'`; save → PATCH whose `litcal` patron row is
      `{ liturgical_event: { event_key: 'StsPeterPaulAp', grade: 5 }, metadata: { action: 'makePatron', since_year: …, form_rownum: …, until_year: 2040 } }`
      and `i18n.en_US.StsPeterPaulAp === 'Saints Peter and Paul, patrons'`, `i18n.it_IT` keeps its loaded title.
    - "clearing a title writes no key for it" — clear the `it_IT` title → `i18n.it_IT` has no `StsPeterPaulAp`.
    - "removes a patron row" — click its remove button, save → no row and no title for that key in any locale.
    - "refuses a save with an invalid year, and marks it" — since `1969` → no write, toast
      `Messages['Patron rows invalid']`, the input `.is-invalid`.
    - "follows the locale selection: a locale added shows an empty title column, a removed one is not saved".
    - "disables the title inputs of a locale whose names failed to load" (use `served`'s failure switch for `en_US`).
    - "drops unsaved patron edits on a locale reload" — type an `en_US` title, switch the current locale, back, save →
      the loaded title, not the typed one.
    - "shows the add button for a new diocese, and still refuses an empty save" — a diocese with no calendar (the PUT
      path the file's other tests use): `#addDiocesanPatron` is visible and a save is refused with
      `Messages['Add at least one liturgical event before saving']`. (Adding a row there is Task 4's test.)
    - Every existing #707 test still passes unchanged in what it asserts (saving back unchanged rows and titles).
- [ ] **Step 2: Run, see the new ones fail** — `npx vitest run assets/js/__tests__/extendingDiocesanPatronRows.test.js`.
- [ ] **Step 3: Implement the changes listed above.**
- [ ] **Step 4: Run, see them pass**; then `npx vitest run`, `yarn lint`, `yarn typecheck`, `composer lint`.
- [ ] **Step 5: Commit** — `feat(diocesan): edit, remove and save patron rows (#702)`

### Task 4: Add a patron row through the "Designate patron" pop-up

**Files:**

- Modify: `assets/js/extending.js`, `extending.php`
- Test: `assets/js/__tests__/extendingDiocesanPatronRows.test.js`, and a national regression test in the same file or
  in the existing national test that drives `validateActionPromptInput` if one exists

**Interfaces:**

- Consumes: `addPatron`, `patronCandidates` (Task 1), `renderDiocesanPatronRows`, `DiocesanPatronState` (Task 3).
- Produces:
    - `<datalist id="diocesanPatronCandidatesList"></datalist>` in `extending.php`, beside `#existingLiturgicalEventsList`;
    - `catalogEventGrade(eventKey): number|undefined`, beside `catalogEventName`, same lookup order;
    - `diocesanOwnEventKeys(): Set<string>` — the `data-valuewas` of the carousel's `.litEventName` inputs with a value,
      plus the `event_key` of `CalendarData.litcal`'s non-patron rows.

Changes:

1. `show.bs.modal` on `#makePatronActionPrompt` whose `relatedTarget` is `#addDiocesanPatron`: set
   `modal.dataset.patronTarget = 'diocesan'`; fill `#diocesanPatronCandidatesList` with
   `patronCandidates(<the diocese's catalog for API.locale, as catalogEventName reads it>, new Set([...diocesanOwnEventKeys(), ...DiocesanPatronState.map(r => r.event_key)]))`
   as `<option value="event_key">name</option>` (escaped); set the pop-up's `.existingLiturgicalEventName` input's
   `list` attribute to `diocesanPatronCandidatesList` and `required = true`.
2. `hidden.bs.modal` (existing handler): when `patronTarget` is set, delete it and set the input's `list` back to
   `existingLiturgicalEventsList`; focus the new row's first title input instead of the last `.litEventName`.
3. `validateActionPromptInput`: look the value up in `input.list` (`Array.from(input.list?.options ?? []).some(o => o.value === input.value)`)
   instead of `#existingLiturgicalEventsList`. For the national form `input.list` is that same datalist.
4. `actionPromptButtonClicked`: first thing, if `modal.dataset.patronTarget === 'diocesan'` →
   `DiocesanPatronState = addPatron(DiocesanPatronState, { event_key: value, grade: catalogEventGrade(value) ?? 6, year: new Date().getUTCFullYear() })`,
   render, hide the modal, return. The national code below is not reached.
5. The add button is disabled, like the other action buttons, while the user is not authenticated
   (`data-requires-auth`), and while a diocesan load is pending.

- [ ] **Step 1: Write the failing tests:**
    - "adds a patron celebration from the pop-up, at its catalog grade, from this year" — open the pop-up via
      `#addDiocesanPatron` (dispatch `show.bs.modal` with `relatedTarget`). A key that is already a patron row of the
      fixture is absent from `#diocesanPatronCandidatesList`; a catalog celebration not in the calendar is present.
      Choose it and click `#designatePatronButton` → a new `<tr data-event-key>` with the catalog grade (6 if higher)
      and Since = the current UTC year; save → its `makePatron` row with `form_rownum` = the last index.
    - "does not offer the diocese's own celebrations" — the fixture's `createNew` keys are absent from
      `#diocesanPatronCandidatesList`.
    - "offers a removed celebration again, with empty titles" — remove a row, open, it is listed; add it → titles empty
      in every locale, and the save writes no title for it.
    - "creates a calendar of patron rows alone" — new diocese (PUT), add one row, save → PUT with `litcal` = that one row
      and `i18n` a map per locale.
    - "leaves the national pop-up's list as it was" — after a diocesan open/close, the input's `list` is
      `existingLiturgicalEventsList` and `validateActionPromptInput` enables `#designatePatronButton` for a value in that
      list only.
- [ ] **Step 2: Run, see them fail.**
- [ ] **Step 3: Implement the changes listed above.**
- [ ] **Step 4: Run, see them pass**; then `npx vitest run`, `yarn lint`, `yarn typecheck`, `composer lint`, and the E2E
      specs that open the patron pop-up on the national form: `yarn playwright test --project=chromium-ci -g "patron"` if
      the local stack is up, otherwise rely on CI's E2E jobs.
- [ ] **Step 5: Commit** — `feat(diocesan): add patron celebrations through the designate-patron pop-up (#702)`

### Task 5: Pull request

- [ ] Push the branch and open a PR to `development` titled
      `feat(diocesan): edit the patron rows of a diocesan calendar (#702)`; body: what changed, the design doc's path,
      the new strings to translate on Weblate, and that it closes #702. End with the attribution lines.
- [ ] Watch CodeRabbit with `review_watch.py`; fix, prove each new test fails on the old code, push once per round.
