# Editable Property Changes in the Diocesan Form Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the read-only list of a diocese's `setProperty` rows into an editor: change each line's value and years,
remove it, and add changes to celebrations of the rite.

**Architecture:** Pure state, validation, names and HTML live in `assets/js/diocesanPropertyRows.js` (as the patron
editor's live in `diocesanPatronRows.js`); `assets/js/extending.js` holds the state, draws it, wires events, the add
pop-up and the save; `extending.php` gains the pop-up's markup; `includes/messages.php` the strings.

**Tech Stack:** vanilla ES6 modules, Bootstrap 5 modals, PHP gettext, vitest (jsdom).

**Spec:** `docs/superpowers/specs/2026-12-21-diocesan-property-editor-design.md`

## Global Constraints

- Grades offered for a value: `[2, 3, 4, 6]` (`PROPERTY_GRADES`); a line's current and loaded grade stay on offer.
- Commons offered: the options of `Messages.commonsTemplate`; at least one required; `common` sent as an array once
  changed, as loaded otherwise.
- Name lines: a title in every selected locale, current locale first; none may be empty.
- Years: `since_year` integer 1970–9999, required; `until_year` empty or integer ≤ 9999 and > `since_year`; an empty
  `until_year` is open-ended.
- Only lines the editor added or changed are validated; a loaded, untouched line is sent exactly as loaded.
- Two lines with the same event key and property may not have overlapping years (checked on added/changed lines).
- Fields a line does not show (`url`, any other) survive a save untouched.
- Names sent per key: a name line's titles; else the names loaded for the key; else, for a key added this session, the
  catalog's name where the catalog has one; a key with no line left sends no name.
- The diocese's dated-row keys and patron keys are never offered to the property pop-up; keys with property lines are
  never offered to the patron pop-up; a dated row may not be renamed to a key with property lines.
- `extending.js` functions at complexity ≤ 8: `npx eslint --no-config-lookup --rule '{"complexity":["warn",8]}' -f json
  assets/js/extending.js` must show no new or changed function above 8.
- gettext strings with numbered placeholders and a translators' comment; ES6, vanilla JS.
- Commits signed (`. ~/.keychain/MissioDigitalis-sh && git commit -S`), never `--no-verify`, trailers
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and
  `Claude-Session: https://claude.ai/code/session_01MsFmrFCuw1MPipD5D8xVKU`; add files by path (the worktree's
  `vendor` and `node_modules` are symlinks).

## Review Focus

1. A Lugano load followed by a save with no edits sends the same `setProperty` rows (same order, fields, `url`) and the
   same `i18n` names as before this work. (Task 3)
2. Removing the last line of a celebration drops that celebration's name from every locale's `i18n`. (Task 3)
3. A locale added to the calendar after load leaves a name line without a title there: the save is refused until it is
   filled, and the title input is shown empty and invalid. (Task 3)
4. An Ambrosian diocese's pop-up offers celebrations of the Ambrosian catalog, never the Roman nation's. (Task 4)
5. A line whose years the editor makes invalid, then valid again, no longer blocks the save. (Task 3)

---

### Task 1: Property lines — state, validation and names

**Files:**

- Modify: `assets/js/diocesanPropertyRows.js`
- Test: `assets/js/__tests__/diocesanPropertyRows.test.js`

**Interfaces:**

- Produces (all exported from `diocesanPropertyRows.js`):
    - `PROPERTY_GRADES = [2, 3, 4, 6]`
    - `PropertyLine` typedef: `{ id: string, row: Object, touched: boolean, added: boolean,
      titles: Object<string,string>|null }`. `row` is the schema-shaped `setProperty` row (no merged name); `titles`
      only on name lines the editor touched or added (null means "the loaded names").
    - `propertyLinesFromLoad(litcal: Object[]) -> PropertyLine[]` (replaces `propertyStateFromLoad`; ids `'p0'…`).
    - `addPropertyLine(lines, { event_key, property, value, titles }) -> PropertyLine[]`; `value` is a grade number, a
      commons array, or unused for `name`; the new line has `added: true`, `since_year` null, a fresh id `'n<k>'`.
    - `updatePropertyLine(lines, id, changes: { value?, since_year?, until_year?, titles? }) -> PropertyLine[]` sets
      `touched: true`; `until_year: null` removes it.
    - `removePropertyLine(lines, id) -> PropertyLine[]`.
    - `propertyLineErrors(line, lines, locales: string[]) -> Object<field, messageKey>` with fields `value`,
      `since_year`, `until_year`, `overlap`, and `title:<locale>`; `{}` for a line neither touched nor added, except
      `title:<locale>` for a name line lacking a title in a selected locale (Review Focus 3).
    - `propertyPayloadRows(lines, firstRownum) -> Object[]` (now over lines; same numbering).
    - `propertySaveNames(lines, namesByLocale, locales, catalogName: (locale, key) => string|undefined)
      -> Object<locale, Object<key,string>>`, the rule in Global Constraints.
    - `propertyKeys(lines) -> Set<string>`.

- [ ] **Step 1: Write the failing tests** in `describe('property lines')`, using `luganoRows()`:
    - `propertyLinesFromLoad` keeps every field of a row (add `url: 'https://example.org/d'` to one fixture row and
      expect it back) and drops `liturgical_event.name`.
    - `addPropertyLine` → `added: true`, `metadata: { action: 'setProperty', property: 'grade', since_year: null }`,
      `liturgical_event: { event_key: 'StAmbrose', grade: 4 }`.
    - `updatePropertyLine` on a common line with `{ value: ['Martyrs'] }` → `row.liturgical_event.common` deep-equals
      `['Martyrs']`, `touched: true`; other lines unchanged (same object identity not required, equal values).
    - `propertyLineErrors`: untouched loaded line → `{}`; added line with `since_year` null →
      `{ since_year: 'Property since year invalid' }`; `until_year` 2000 with `since_year` 2005 →
      `until_year: 'Property until year invalid'`; common `[]` → `value: 'Property common required'`; two grade lines
      for `StsProtaseGervase`, one 1970–open, an added one since 2000 → `overlap: 'Property change overlaps'`; the same
      with the first until 2000 → no overlap; a name line with titles `{ it_IT: 'X' }` and locales
      `['it_IT', 'la_VA']` → `'title:la_VA': 'Property title required'`.
    - `propertySaveNames`: Lugano untouched with loaded names → equals the loaded names of the lines' keys; a touched
      name line's titles win for its key; a key added this session without a name line takes the catalog name; after
      removing both `StsProtaseGervase` lines, neither locale has that key.
    - `propertyPayloadRows` numbers from `firstRownum` and returns copies (mutating the result leaves `lines` intact).
- [ ] **Step 2: Run** `yarn vitest run assets/js/__tests__/diocesanPropertyRows.test.js` — expect the new tests to FAIL
  (missing exports).
- [ ] **Step 3: Implement** the interfaces above. Keep `isPropertyRow` and `propertyNames` callers working until Task 3
  replaces them (export the old names as thin wrappers, or update `extending.js` call sites minimally so the suite
  stays green).
- [ ] **Step 4: Run** the file, then `yarn vitest run` — all PASS, exit 0.
- [ ] **Step 5: Commit** `feat: property lines state, validation and names for the diocesan editor`.

### Task 2: The editor's HTML

**Files:**

- Modify: `assets/js/diocesanPropertyRows.js`
- Test: `assets/js/__tests__/diocesanPropertyRows.test.js`

**Interfaces:**

- Consumes: Task 1's `PropertyLine`, `propertyLineErrors`, `PROPERTY_GRADES`.
- Produces: `propertyEditorHtml(lines, { locales, eventName, messages, commonOptionsHtml, loadedValue,
  namesFor, rowErrors }) -> string`, replacing `propertyRowsHtml`:
    - `eventName(key)`; `commonOptionsHtml(selected: string[]) -> string` (option HTML from the commons template);
      `loadedValue(id) -> number|undefined` (a grade line's loaded grade, kept on offer); `namesFor(locale, key)` (the
      title shown for an untouched name line); `rowErrors(line)` (defaults to Task 1's with `locales`).
    - Markup: heading (`Diocesan property changes`), help (`Diocesan property changes help`), table only if lines exist,
      then `<button type="button" id="addDiocesanPropertyChange" data-bs-toggle="modal"
      data-bs-target="#diocesanPropertyPrompt">` (`Add a property change`).
    - Each line `<tr data-line-id="…" data-event-key="…">`; the celebration name only on a celebration's first line
      (lines grouped by celebration in first-appearance order, then grade, common, name); the property label; the value
      control with `data-field="value"` (a select for grade, a multiple select for common, one input per locale with
      `data-field="title" data-locale="…"` for name); year inputs `data-field="since_year"` / `"until_year"`; a remove
      button `data-property-action="remove"` with an `aria-label`.
    - Invalid fields carry `is-invalid`, `aria-invalid="true"`, `aria-describedby` to an `invalid-feedback` whose id is
      `propertyErrorId(lineId, field)` (export it), as `patronEditorHtml` does.
- [ ] **Step 1: Write the failing tests** in `describe('propertyEditorHtml')` (parse the HTML into a `template`):
    - Lugano: 5 `tr[data-line-id]`; the celebration name appears in the first cell of lines 1 and 3 only; line order
      grade, common for Protase; grade, common, name for Francis.
    - A grade line loaded at 7 offers options `2,3,4,6,7` with 7 selected.
    - A name line renders one `input[data-field="title"]` per locale, current locale first, values from `namesFor`.
    - An added line with null `since_year` has `is-invalid` and `aria-describedby` on its since-year input, and the
      feedback text is `messages['Property since year invalid']`.
    - No lines → no `table`, but the add button is present.
    - Every user-visible string goes through `escapeHtml` (a celebration name `<b>` comes out as text).
- [ ] **Step 2: Run** the file — the new tests FAIL.
- [ ] **Step 3: Implement** `propertyEditorHtml` and `propertyErrorId`; remove `propertyRowsHtml` and its tests once
  Task 3 no longer calls it (keep it until then if needed for a green suite).
- [ ] **Step 4: Run** the file and the full suite — PASS, exit 0.
- [ ] **Step 5: Commit** `feat: render the diocesan property editor`.

### Task 3: The editor on the page, and the save

**Files:**

- Modify: `assets/js/extending.js` (state at ~l.4776, `renderDiocesanPropertyRows` ~l.4804, load ~l.4740, save
  ~l.6355 and ~l.6449, the document `input`/`change`/`focusout`/`click` listeners), `extending.php` (~l.771 comment),
  `includes/messages.php`
- Test: `assets/js/__tests__/extendingAmbrosianDiocese.test.js` (and the Roman harness
  `extendingDiocesanPatronRows.test.js` where a Roman case is named)

**Interfaces:**

- Consumes: Tasks 1–2.
- Produces in `extending.js`: `DiocesanPropertyLines` (replacing `DiocesanPropertyState`),
  `renderDiocesanPropertyRows({ focus })`, `diocesanPropertySaveRefused() -> boolean` (called from
  `diocesanSaveRefused` after `diocesanPatronSaveRefused`), and `diocesanPropertyKeys() -> Set<string>` for Task 5.

- [ ] **Step 1: Write the failing page tests** (Ambrosian harness, Lugano unless said):
    - **no-edit round trip** (Review Focus 1): load, save; the PATCH's `setProperty` rows deep-equal the fixture's
      (with the added `url`), and `i18n` for their keys equals the loaded names.
    - changing Francis's grade select to 4 and saving sends `grade: 4` for that row only.
    - changing a common line to `['Martyrs']` sends `common: ['Martyrs']`.
    - editing Francis's la_VA title sends it in `i18n.la_VA.StFrancisOfAssisi`, and the it_IT name unchanged.
    - clicking remove on both Protase lines, saving: no Protase row, and no `StsProtaseGervase` in any `i18n` locale
      (Review Focus 2).
    - entering `since_year` 1960 on a line marks it invalid on focusout and a save shows the patron editor's refusal
      toast and sends nothing; setting 1980 and saving sends the row (Review Focus 5).
    - selecting a third locale through the harness's locale toggle (`keepLocale` pattern) leaves Francis's name line
      with an empty, invalid title in it, and the save is refused (Review Focus 3).
    - a Roman diocese with no property rows shows the heading, help and add button, and no table.
- [ ] **Step 2: Run** `yarn vitest run assets/js/__tests__/extendingAmbrosianDiocese.test.js` — new tests FAIL.
- [ ] **Step 3: Implement**:
    - Load builds `DiocesanPropertyLines = propertyLinesFromLoad(data.litcal)`; `forgetDiocesanPropertyRows` clears it.
    - `renderDiocesanPropertyRows` draws `propertyEditorHtml` into `#diocesanPropertyRows` (always shown once a diocese is
      selected; hidden when no diocese), with `commonOptionsHtml` built from `Messages.commonsTemplate`'s options and
      the commons-label helper added on the display-gaps branch; it restores focus as `renderDiocesanPatronRows` does.
    - Field handlers keyed on `[data-line-id] [data-field]` inside `#diocesanPropertyRows`: value/title on `change` and
      `input` update the state without re-rendering while typing; years parse on `focusout` and re-render; remove
      re-renders and moves focus to the next line's first control, or the add button.
    - Save: rows from `propertyPayloadRows(DiocesanPropertyLines, …)`; names from `propertySaveNames(…)` merged into the
      payload's `i18n` where `propertyNames` was used; `diocesanPropertySaveRefused` toasts
      `Messages['Property changes invalid']` and focuses the first invalid field.
    - Messages (in `includes/messages.php`, each with a translators' comment): `Diocesan property changes help`,
      `Add a property change`, `Remove property change` (aria-label, `%1$s` = celebration name),
      `Property since year invalid`, `Property until year invalid`, `Property common required`,
      `Property title required`, `Property change overlaps`, `Property changes invalid`; remove
      `Diocesan property changes read-only` and its use.
- [ ] **Step 4: Run** the file, `yarn vitest run` (exit 0), `yarn lint`, `yarn typecheck`, `composer lint`,
  `composer analyse`, and the complexity check.
- [ ] **Step 5: Commit** `feat: edit a diocese's property changes in the diocesan form`.

### Task 4: Adding a change through the pop-up

**Files:**

- Modify: `extending.php` (a new modal `#diocesanPropertyPrompt` beside the diocesan form's markup), `assets/js/extending.js`,
  `includes/messages.php`
- Test: `assets/js/__tests__/extendingAmbrosianDiocese.test.js`, `extendingDiocesanPatronRows.test.js` (Roman case)

**Interfaces:**

- Consumes: Task 1 `addPropertyLine`, Task 3 render, the patron pop-up's catalog loading (`loadEventsCatalog`,
  `patronCatalogUrl`, `diocesanEventsUrl`, `patronCandidates`).
- Produces: `openPropertyPromptForDiocese(modal)` and `addPropertyChangeFromPrompt(modal) -> boolean`.

The modal is its own (not the national `#setPropertyActionPrompt`): a celebration input with
`list="diocesanPropertyCandidatesList"` (required, must match a candidate's name), a property select (`grade`,
`common`, `name`, labelled with the existing `Grade`, `Common (or Proper)`, `Name` messages), and an Add button
(`#diocesanPropertyPromptAdd`), wording `Choose a celebration to change` and `Add a property change`.

- [ ] **Step 1: Write the failing tests**:
    - opening the pop-up from `#addDiocesanPropertyChange` on Lugano lists the Ambrosian catalog's celebrations minus
      the diocese's dated keys and patron keys, and still lists `StsProtaseGervase` (Review Focus 4: no request to a
      Roman `/events/nation` path).
    - choosing a celebration and `grade` adds a line with the catalog grade as value and an empty, focused since-year
      input; a save is refused until the year is set, then sends the row with `since_year` set.
    - choosing `name` adds a line whose titles start as the catalog's names, empty where the catalog has none.
    - adding the same property for the same celebration with years overlapping an existing line marks `overlap`.
    - Roman harness: the pop-up's candidates come from the nation's catalog, as the patron pop-up's do.
- [ ] **Step 2: Run** — new tests FAIL.
- [ ] **Step 3: Implement** the modal markup, the `show.bs.modal` handler (load candidates as the patron pop-up does,
  `aria-busy` and a loading placeholder meanwhile), the Add handler (validate the choice, `addPropertyLine`, close,
  render with focus on the new line's since-year input), and the messages.
- [ ] **Step 4: Run** the files, the full suite (exit 0), lint, typecheck, complexity.
- [ ] **Step 5: Commit** `feat: add property changes to a diocese's celebrations`.

### Task 5: Patrons, dated rows and property changes exclude each other; docs

**Files:**

- Modify: `assets/js/extending.js` (patron candidates' excluded keys; the dated-row rename refusal near
  `refusePatronEventKey`), `includes/messages.php`, `CLAUDE.md` (the diocesan form notes), the spec's status if useful
- Test: `assets/js/__tests__/extendingDiocesanPatronRows.test.js`, `extendingAmbrosianDiocese.test.js`

**Interfaces:**

- Consumes: Task 3 `diocesanPropertyKeys()`.
- Produces: `refusePropertyEventKey(eventKey, targetInput) -> boolean`.

- [ ] **Step 1: Write the failing tests**:
    - the patron pop-up does not list `StFrancisOfAssisi` while Lugano has lines for it, and lists it once all three
      are removed.
    - naming a blank dated row `St Francis of Assisi` (its `createEventKey` is `StFrancisOfAssisi`) empties the input,
      marks it invalid and toasts `Messages['Event key has property changes']`.
    - loaded data where a patron key also has a property line renders both editors and saves both unchanged.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** the exclusions, `refusePropertyEventKey` (called beside `refusePatronEventKey` in
  `createNewLiturgicalEvent` and the rename path), the message `Event key has property changes`, and the `CLAUDE.md`
  note that the diocesan form edits `setProperty` rows (grade, common, name) through `diocesanPropertyRows.js`.
- [ ] **Step 4: Run** everything: full suite (exit 0), `yarn lint`, `yarn typecheck`, `composer lint`,
  `composer analyse`, `composer lint:md`, complexity.
- [ ] **Step 5: Commit** `feat: keep patrons, dated rows and property changes apart`.
