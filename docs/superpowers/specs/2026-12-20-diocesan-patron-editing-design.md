# Editing the patron rows of a diocesan calendar (issue #702, step 2)

## Intent

A diocesan calendar can keep a celebration that already exists, of the General Roman Calendar or of its nation, at a
grade and a title of its own: a `makePatron` row. Since LiturgicalCalendarAPI #1206, nine dioceses carry such rows, and
Rome has twelve of them. Frontend #707 made the diocesan editor safe with them: it lists them read-only, in a
"Patronal celebrations" table, and saves them back unchanged.

Step 2 lets an editor manage them: add a patron celebration, change its grade, years and titles, and remove it. A
diocese that gains a new patron, or raises a saint's celebration for its territory, should not need someone to edit the
API's JSON by hand.

## Goals

- Add a patron row: choose an existing celebration of the General Roman Calendar or of the nation, then set its grade,
  its start year, an optional end year, and an optional title for each of the calendar's languages.
- Change any of those fields on an existing row, and remove a row.
- Any number of rows per diocese (Rome has 12, Agrigento 3). There is no single-patron rule.
- Save them as `makePatron` rows, with the titles in `i18n` for every locale, as #707 already does.

## Non-goals

- Diocesan `setProperty` rows (in the schema since API #1206, used today only by three Ambrosian calendars, which the
  diocesan form cannot load yet). Tracked separately.
- The Ambrosian rite: the schema refuses `makePatron` there, and the diocesan form does not load Ambrosian calendars.
- Changing the national form, its row builder (`FormControls.CreateRegionalFormRow`) or `NationalCalendarPayload.js`.
- Turning one of the diocese's own dated rows into a patron row, or the other way round.

## Anti-goals

- A save that loses or changes a patron row, or a title in any locale, that the editor did not touch. #707's guards
  (`diocesanSaveReady`, the per-locale translation cache, `addPatronTitles`) stay in force.
- A title written as `"undefined"` or `""`: an empty title field means "keep the celebration's usual name" and writes
  no key.
- Breaking the national form, which shares the "Designate patron" pop-up.

## Constraints

- The API's `DiocesanMakePatron` schema (on its `development`):
    - `liturgical_event`: `event_key` (required), `grade` (required, at most 6), `name` (optional);
    - `metadata`: `action: "makePatron"`, `since_year` (required, at least 1970), `form_rownum` (required),
      `until_year` (optional, at most 9999, exclusive: the first year the row no longer applies), `url` (optional).
- The API replaces each locale's names file with the save's `i18n`, and wants `i18n`'s locales to equal
  `metadata.locales`.
- A patron row's title lives in `i18n` under its `event_key`, so one diocese can have at most one row per `event_key`.
- Interface strings go through `includes/messages.php` and gettext, and are translated on Weblate.
- The existing pop-up is `#makePatronActionPrompt` in `extending.php`, with the `#existingLiturgicalEventsList`
  datalist, and `validateActionPromptInput` enabling `#designatePatronButton`.

## Approaches

1. **Make the existing "Patronal celebrations" table editable (chosen).** Each row gets inputs in place, plus an "Add
   patronal celebration" button that opens the shared pop-up. The state stays in `assets/js/diocesanPatronRows.js`, the
   module #707 added, so the load and save paths #707 tested keep working. The cost is a second kind of row in the
   diocesan form, beside the dated carousel rows.
2. **Reuse the national form's row builder.** The rows would look the same as the national form's, but that builder is
   tied to the national payload and to the global `FormControls.settings`. Bending it to the diocesan save risks the
   national form.
3. **A "Patronal" slide in the carousel.** Everything would be in one place, but the carousel is built around dates and
   grades, and a row with no date would need special cases through loading and saving: the problem #702 started from.

The user chose approach 1 on 2026-12-20.

## Design

### What the editor sees

```text
Patronal celebrations
The diocese keeps these celebrations of the calendar at a grade of its own, …

 Celebration                       Grade            Since   Until   Title (it_IT)             Title (en_US)
 Santi Pietro e Paolo, apostoli    [Solemnity  ▾]   [1970]  [    ]  [Santi Pietro e Paolo…]   [               ]  [🗑]
 Dedicazione della Basilica…       [Feast of… ▾]    [1970]  [    ]  [                     ]   [               ]  [🗑]

 [+ Add patronal celebration]
```

- **Celebration:** read-only, the catalog's name of the `event_key` in the current locale (else the key), as #707
  shows it today. To change the celebration, remove the row and add another.
- **Grade:** a select of grades 2 (optional memorial) to 6 (solemnity), with the page's grade names.
- **Since / Until:** number inputs. Since is required, 1970 to 9999. Until is optional, and when given it must be
  greater than Since.
- **Title:** one text input per locale the calendar keeps, the current locale first. Empty means no own title. The
  current locale's value comes from the loaded row's `name`, the other locales' from the translation cache.
- **Remove:** deletes the row from the editor's state; nothing changes on the server until Save.
- The table appears whenever a diocese is selected, even with no patron rows, so the add button is reachable.

### Adding a row

"Add patronal celebration" opens `#makePatronActionPrompt`. Its datalist offers the celebrations of the diocese's
events catalog **minus** the diocese's own celebrations (the keys of its `createNew` rows) and minus the keys that
already have a patron row. Choosing one and pressing "Designate patron" appends a row: grade preset to the
celebration's grade in the catalog when it is at most 6 (else 6), Since preset to the current year, no Until, and empty
titles.

The pop-up is shared with the national form, so the diocesan behaviour is chosen by the form being shown, without
changing the national path.

### Saving

The state holds, per row: `event_key`, `grade`, `since_year`, `until_year` (optional), `form_rownum`, and titles by
locale. A save builds the `makePatron` rows from that state instead of copying them from `CalendarData.litcal`, and puts
each non-empty title in `i18n[locale][event_key]`. Rows kept from the load keep their `form_rownum` and any `url`; new
rows get the next unused `form_rownum`.

The checks #707 added stay: the PATCH needs `diocesanSaveReady`, and a calendar whose only rows are patron rows is still
a calendar with rows. A row with a missing or out-of-range year blocks the save with a field error, like the dated rows'
validation.

### Locale changes and reloads

Changing the current locale reloads the calendar, as it does today, so unsaved edits to patron rows are lost, the same
as unsaved edits to dated rows. A failed or stale load behaves as #707 made it: the save is refused until a load
succeeds.

### Messages

New strings in `includes/messages.php`: the add button, the title column ("Title (%s)"), the remove button's label,
the year errors, and a new help text replacing "They cannot be changed here yet…".

## Settled after review (the author's calls)

1. **New calendars.** The patron table and its add button are there for a new diocese (PUT) too. The editor's state is
   reset whenever a diocese is chosen or the form is reset (where `showDiocesanPatronRows([])` runs today), and filled
   by a load. A calendar whose only rows are patron rows may be created and saved: `diocesanEventCount` counts the
   state's rows instead of `CalendarData.litcal`'s.
2. **Title columns follow the live locale selection** of `#diocesanCalendarLocales`, re-rendered from the state on each
   change, so typed values survive. A title typed in a locale that is then deselected stays in the state but is not
   saved, since the save keeps only the selected locales; selecting the locale again shows it.
3. **A locale whose names failed to load** shows its title inputs disabled and empty, with the existing "Calendar not
   loaded in this language" wording as their title, so no unseen title can be overwritten. The save stays refused, as
   `diocesanSaveReady` already does. A locale added since the load, which has no names on the server, is editable.
4. **The pop-up's list** is filtered each time the diocesan add opens it, not when the catalog loads. The diocesan path
   fills a datalist of its own (`#diocesanPatronCandidatesList`) and points the pop-up's input at it, and points it
   back to `#existingLiturgicalEventsList` when the pop-up closes, so the national form never sees the filtered list.
   "Own celebrations" are the event keys in the carousel's rows (`.litEventName[data-valuewas]`, including unsaved
   rows) together with the `createNew` keys of `CalendarData.litcal`.
5. **Telling the diocesan path apart:** the diocesan form and the national form are never on the page together
   (`?choice=diocesan`). The diocesan add button opens the pop-up with a marker (`data-patron-target="diocesan"` on
   the modal, set on open, removed on close); the click handler of `#designatePatronButton` checks the marker first and,
   when present, adds a row to the patron state and returns before the national code runs.
6. **Validation:** the patron inputs use native constraints (`required`, `min`, `max`) and `setCustomValidity` for
   Until > Since, shown with Bootstrap's `was-validated` on the patron table, inline. A save with an invalid patron
   field is refused with the same toast the dated forms use for invalid input.
7. **Grades:** the select offers 2 to 6. A loaded row with a grade outside that range (none exist today) keeps it: the
   select gets that grade as an extra option, selected, so the save writes it back unchanged.
8. **`form_rownum`:** the dated rows number themselves by their position within their grade's card
   (`card.querySelectorAll('.row')`), so the patron rows number theirs by position in the patron table, 0-based, renumbered
   on save. `url` is kept on a row loaded with one.

## Left to the builder

- Markup and Bootstrap classes, within the page's existing style.
- How the module exposes its state (pure functions over an array, rendered by `extending.js`, as #707 does).
- Unit tests in vitest beside `diocesanPatronRows.test.js` and `extendingDiocesanPatronRows.test.js`; an E2E spec if the
  existing diocesan specs make one cheap.
