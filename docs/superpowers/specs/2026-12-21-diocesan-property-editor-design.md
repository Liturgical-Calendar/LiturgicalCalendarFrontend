# Editable property changes in the diocesan form

## Intent

A diocesan calendar can change a property of a celebration it inherits, through `setProperty` rows: the celebration's
**grade**, its **common** (or Proper), or its **name**. Lugano, for instance, keeps St Francis of Assisi as an
obligatory memorial with its own texts and its own name, and Bergamo, Novara and Lugano keep Sts Protase and Gervase as
a memorial with a Proper. PR #722 (follow-up A) lists these rows read-only and saves them unchanged. This work (follow-up
B) makes them editable, so that an editor can maintain a diocese's local adjustments without editing the JSON files by
hand, and add new ones.

It applies to every diocese, Roman or Ambrosian, as the read-only list already does.

## Goals

- Edit each existing property change: its value, its years, or remove it.
- Add a property change to any celebration of the rite the diocese inherits.
- Save exactly what the editor sees, and nothing less than what was loaded: a load followed by a save with no edits sends
  the same rows and names as today.

## Non-goals

- The national form's `setProperty` pop-ups, which offer grade and name only, stay as they are.
- Other actions (`createNew`, `makePatron`) are not touched; they have their own editors.
- The `url` and decree fields a row may carry are kept as loaded but not editable.

## Anti-goals

- Losing data on save: a field of a loaded row the editor did not touch (`url`, unknown metadata) must survive.
- Two kinds of row for one celebration: a celebration the diocese makes a patron, or creates itself, cannot also get
  property changes, and the reverse; the two would share one event key in `litcal` and one translation key in `i18n`
  (the issue #702 failure).

## Approaches

1. **A table like the patron editor (chosen).** One line per stored row, grouped by celebration, with its value editor,
   years and a remove button; an "Add a change" pop-up chooses the celebration, the property and the value. It matches
   how the data is stored (each row keeps its own years) and reuses the patron editor's pattern: the pop-up over the
   rite's catalog, year validation, per-language titles, saving from state.
2. **The national form's approach**, a form row per change through a pop-up per property. Rejected: those pop-ups offer
   only grade and name, and the diocesan form has moved away from keeping data in form rows; the page would mix two
   styles.
3. **One line per celebration, all its properties together.** Reads most naturally, but breaks when a celebration's
   changes have different years, which the files allow: they would have to be split or refused.

The user chose approach 1, and to include adding.

## Design

### What the editor sees

The read-only list of #722 (`#diocesanPropertyRows`) becomes an editable table, below the patron table:

```text
Changes to celebrations of the rite                        [+ Add a change]
Celebration                     Change     New value                From    Until
Ss. Protaso e Gervaso, martiri  Grade      [Memorial ▾]             [1970]  [    ]  ✕
                                Common     [Proprio ▾]              [1970]  [    ]  ✕
S. Francesco d'Assisi           Grade      [Memorial ▾]             [2005]  [    ]  ✕
                                Common     [Proprio ▾]              [2005]  [    ]  ✕
                                Name       it [S. Francesco...] la [...] [2005] [  ] ✕
```

- Lines are grouped by celebration (the celebration's name shown once), celebrations in the order of their first row,
  and within a celebration in the order grade, common, name. _Builder's call:_ whether to sort celebrations by name.
- The celebration's name is the one the current locale's catalog gives, as the read-only list shows it today.
- **Grade:** a select of optional memorial (2), memorial (3), feast (4) and solemnity (6), labelled as elsewhere in the
  form. A loaded row whose grade is outside that list keeps its value as an extra, selected option, so a load and save
  never change it. _Our call:_ commemoration, weekday, feast of the Lord and higher solemnity are not offered for new
  values; no diocesan row uses them.
- **Common:** the multi-select of commons the dated forms use (`Messages.commonsTemplate`, labels as in #722's display
  fix). At least one value is required.
- **Name:** one title input per locale of the calendar, current locale first, as the patron editor's titles. Every
  locale's title is required (an empty name has no meaning for a name change; the patron editor's "empty keeps the
  usual name" rule does not apply here).
- **Years:** `since_year` required, ≥ 1970; `until_year` optional, greater than `since_year`; validated as the patron
  editor validates years (on leaving the field), with the same messages.
- **Remove** deletes the line from the state.

### Adding a change

"+ Add a change" opens a pop-up:

1. **Celebration**, chosen from the rite's catalog the patron pop-up already uses (`patronCatalogUrl` /
   `diocesanEventsUrl`: for an Ambrosian diocese `/events/ambrosian/diocese/{id}` then `/events/ambrosian`; for a Roman
   one the nation's). The diocese's own celebrations (its dated rows) and its patron celebrations are not offered.
2. **Property:** grade, common or name.
3. The line is added with the celebration's current value as its starting value (its grade, its commons, its catalog
   name in each locale where the catalog has one, empty otherwise) and `since_year` empty, so the editor must set it;
   focus goes to the value.

A second change of the same property for the same celebration is refused when the years overlap (same rule and message
style as the patron editor's overlaps). _Our calls:_ non-overlapping years are allowed, because the files allow a
property to change over time; an empty `until_year` is open-ended; the check runs on lines the editor adds or changes,
so loaded rows never block a save. A celebration has one name change at most, whatever its years, because i18n holds
one name per key: the pop-up does not offer "Name" for a celebration that has a name line.

The catalog is the one the patron pop-up uses for the diocese, whatever it contains. A celebration that already has
changes is still offered, for its other properties.

### Mutual exclusion with patrons and dated rows

- The patron pop-up does not offer a celebration that has property changes, and the property pop-up does not offer a
  patron celebration or one of the diocese's dated rows.
- A dated row renamed so that its key is a celebration with property changes is refused, as a patron key already is
  (`refusePatronEventKey`), with its own message.
- _Our call:_ loaded data that already breaks this rule is left as it is, without a warning; the rule only governs
  what the pop-ups offer and what a rename may take.

### State and save

- `DiocesanPropertyState` stays the source of truth: the loaded rows (copies, as today), changed by the editor, plus
  added rows. Each added row has the shape of the schema's `DiocesanSetPropertyGrade` / `...Common` / `...Name`:
  `liturgical_event: { event_key, grade | common }` and `metadata: { action: 'setProperty', property, since_year,
  until_year? }`.
- Fields the editor cannot see (`url`, others) are kept on the row untouched.
- The save sends the state's rows as #722 does (`propertyPayloadRows`), after the patron rows.
- **Names in `i18n`:** a key has one name per locale, whatever rows it has. _Our calls:_
    - a key with a **name** row sends that row's titles; editing them changes the name sent for the key, which its
      grade and common rows share;
    - a key with only **grade** or **common** rows sends the names loaded for it, as today, or for a key added in this
      session, the catalog's name in each locale that has one (the files name such keys, as Lugano's does for Sts
      Protase and Gervase, and the catalog's name changes nothing);
    - a key whose last row is removed sends no name.
- Save is refused, with the reason shown as the patron editor shows it, while a line is invalid (missing or bad
  years, no common, an empty title). _Our call:_ only lines the editor added or changed are validated; a loaded line
  left as it was is sent as it was, so a load and save never fail on data the API already holds.
- `common` is always sent as an array; a loaded row's value is kept as loaded until the editor changes it.

### Messages

New strings go in `includes/messages.php` with translators' comments, and are translated in Weblate after merge. The
read-only notice (`Diocesan property changes read-only`) is removed.

## Constraints

- `extending.js` functions stay at complexity ≤ 8 (CodeFactor); pure logic goes in `assets/js/diocesanPropertyRows.js`,
  as the patron editor's does in its own module.
- Numbered placeholders in gettext strings; ES6, vanilla JS; vitest for the module and the page.
- Stacks on #722 and the display-gaps follow-up; it is opened after both merge.

## Left to the builder

- The exact layout and wording of the table and pop-up, within the sketch above and the patron editor's style.
- Whether to sort celebrations by name.
- How to split the module and page code, within the constraints.
