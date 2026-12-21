# Ambrosian diocesan calendars in the diocesan form

## Intent

Editors holding rights on an Ambrosian diocesan calendar (Milano, Bergamo, Novara, Lugano) cannot
work on it today: the particular calendars hub lists the four dioceses but offers them no action
(`ambrosian-unsupported`), because the diocesan form reads and writes only the Roman rite's
`/data/diocese/{id}`. This change lets the hub open an existing Ambrosian diocesan calendar in the
diocesan form, edit it, and save it, as a Roman diocese can be.

## Goals

- The hub offers **Edit** on an existing Ambrosian diocese to a user who may edit it (same rule as
  a Roman diocese: editor/admin on it, or global admin).
- The diocesan form, opened by `extending.php?choice=diocesan&calendar={id}&rite=ambrosian`,
  loads, edits, saves and deletes that calendar through the Ambrosian rite's routes.
- Its dated rows and patron rows are edited as a Roman diocese's are (the patron editor of
  #715/#717 included).
- Its `setProperty` rows (9 across Bergamo, Novara and Lugano: grade, common and name of
  StsProtaseGervase and StFrancisOfAssisi) are **shown read-only and saved back unchanged**.

## Non-goals

- Editing `setProperty` rows (the user's call: a follow-up, "B").
- Creating a new Ambrosian diocesan calendar: no `create` action, no rite choice on the form.
- A Roman/Ambrosian rite select on the form (option 2 of the approaches, possible later on top).
- Any API change: the routes exist.

## Anti-goals

- A save of an Ambrosian calendar that drops, reorders the meaning of, or alters its `setProperty`
  rows, or writes it to the Roman rite's path (creating a Roman `milano_it`).
- Any change in how Roman dioceses load, save or behave.

## What exists

- API (development): `GET/PUT/PATCH/DELETE /data/ambrosian/diocese/{id}` and
  `/data/ambrosian/diocese/{id}/{locale}`; events catalog `/events/ambrosian/diocese/{id}`
  (and `/events/ambrosian`). Diocesan metadata may carry `rite: 'roman'|'ambrosian'`; the four
  files have `rite: 'ambrosian'`, a `nation` (IT or CH) and locales `it_IT`, `la_VA`.
- The diocesan `litcal` schema allows dated rows (no action), `makePatron` and
  `setProperty` (`grade`, `name`, `common`).
- Frontend: the `API` proxy derives `path` from `category` and `key` only
  (`buildRegionalDataPath`). `openDiocesanDeepLink` refuses any rite but Roman. The breadcrumb
  already labels the Ambrosian segment. `fillDiocesanFormWithData` puts every non-patron row into
  the dated carousel, where a `setProperty` row does not fit. `catalogsInLookupOrder` reads
  `${EventsUrl}/${API.category}/${API.key}`, then the nation's catalog, then the General Roman
  Calendar's; the patron pop-up's candidates come from the nation's catalog.
- Hub: `particularCalendarsTree.js` builds diocese nodes; for `rite === 'ambrosian'` it empties the
  actions of a user with rights and sets `note = 'ambrosian-unsupported'`. `actionUrl` already
  emits `rite` on diocesan links.

## Approaches

1. **The existing diocesan form learns the rite; the hub opens it** — chosen. One code path for
   both rites; the patron editor and save logic are reused; Ambrosian dioceses are reached from
   the hub (or its link) only.
2. Option 1 plus a Roman/Ambrosian choice on the form — more UI and tests, mainly useful for
   creating calendars, which is out of scope; can be added later.
3. A separate Ambrosian form — duplicates the dated rows, patron editor and save; ruled out.

## Design (decided)

1. **Rite in the API object.** `API` gains `rite` (`roman` default, sanitized to
   `roman|ambrosian`). `path` is derived from category, key and rite: unchanged for Roman
   (`/data/diocese/{id}`), `/data/ambrosian/diocese/{id}` for Ambrosian. Every place that resets
   the category/key resets the rite to Roman.
2. **Entering the form.** `openDiocesanDeepLink` accepts `rite=ambrosian` for a diocese that
   exists in `LitCalMetadata.diocesan_calendars` with `rite === 'ambrosian'` (an unknown
   Ambrosian id still gets "Calendar not found"). It sets `API.rite` and fills nation and diocese
   from that metadata. The nation select lists only nations with a Roman national calendar, and CH
   has none, so the form adds the calendar's nation and diocese as options when they are missing,
   and selects them, rather than going through the Roman nation check. _(Builder's call.)_
   If the Ambrosian GET answers 404, the form does not fall back to creating it (no PUT): it shows
   "Calendar not found" and stays locked. _(Builder's call.)_
3. **Locked identity.** While an Ambrosian calendar is open, the nation and diocese fields are
   shown but disabled, with an "Ambrosian rite" label beside the diocese; the locales offered are
   the calendar's own (`metadata.locales`, `it_IT` and `la_VA`), taken as they are, not filtered
   by the nation's region or by the official-locale gate, which serve national calendar creation.
   _(Builder's call.)_
4. **Catalogs.** The diocese's own catalog is `${EventsUrl}/ambrosian/diocese/{id}`. No national
   catalog is read (the nation is not a liturgical tier); the fallback is `${EventsUrl}/ambrosian`,
   not the General Roman Calendar. The Ambrosian sanctorale (254 events) holds the keys the
   `setProperty` rows name (`StFrancisOfAssisi`, `StsProtaseGervase`), so no Roman fallback is
   needed. The patron pop-up's candidates and the prefetch use the
   Ambrosian catalog.
5. **`setProperty` rows, read-only.** On load they are kept apart (like patron rows) and listed
   read-only in the form: celebration (catalog name), property, value, since/until. They are not
   counted as editable rows and are not put into the carousel. The save sends them back as loaded,
   with only `form_rownum` changed: renumbered after the dated and patron rows, as the save already
   numbers every row (a value the API does not read for meaning). _(Builder's call.)_
   **Their names are kept in every locale:** the i18n files hold a name for the event key of each
   `setProperty` row, not only for `name` rows (Bergamo and Novara have `StsProtaseGervase` with
   only grade and common rows). The save copies, per locale, the loaded `i18n` entry of every
   `setProperty` row's event key into `payload.i18n`, and the per-locale translation loads keep
   those entries so a save after a locale reload still carries them.
6. **Save, delete, per-locale loads** use `API.path`, so they follow the rite.
7. **Hub.** An existing Ambrosian diocese gets `edit` under the Roman rule; never `create`;
   `request` unchanged. The `ambrosian-unsupported` note goes. No server change: `NavigatorData`
   already passes rite-qualified rights such as `ambrosian/lugano_ch`.

## Left to the builder

- Where the read-only `setProperty` list sits in the form and its exact markup.
- Whether the Epiphany/Ascension/Corpus Christi overrides show for an Ambrosian calendar (keep
  them unless they break the save).
- Test layout: unit tests (vitest) for the path, deep link, load/save round trip of `setProperty`
  rows and their names, and the hub actions. No new e2e: the e2e API image is not known to carry
  the four calendars. _(Builder's call.)_
- New UI strings, numbered placeholders, translators' comments, as in `includes/messages.php`.
