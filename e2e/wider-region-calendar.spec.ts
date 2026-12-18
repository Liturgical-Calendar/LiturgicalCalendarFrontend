import { test, expect, gitRestoreApiData } from './fixtures';
import { WIDER_REGION_ID_PATTERN } from './constants';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expectApplied } from './support/writeMode';
import { API_KEY_HEADERS } from './support/apiKey';

type ProspectiveRegion = {
    id: string;
    labels: Record<string, string>;
    roster: string[];
    locales: string[];
};

/** The prospective wider regions the extending page offers (assets/data/ProspectiveWiderRegions.json). */
function prospectiveWiderRegions(): ProspectiveRegion[] {
    const file = path.resolve(
        __dirname,
        '../assets/data/ProspectiveWiderRegions.json',
    );
    return JSON.parse(readFileSync(file, 'utf8')).wider_regions;
}

/**
 * A pattern-valid region id no stack will have, e.g. `testregion-kqbx`.
 */
function generatedRegionId(): string {
    const suffix = Array.from({ length: 4 }, () =>
        String.fromCharCode(97 + Math.floor(Math.random() * 26)),
    ).join('');
    return `testregion-${suffix}`;
}

/**
 * Tests for the Wider Region Calendar form on extending.php
 *
 * These tests verify that:
 * 1. The form can be loaded and populated correctly
 * 2. Form validation works as expected
 * 3. The payload structure matches the API contract (WiderRegionPayload)
 * 4. CREATE (PUT) requests return 201 and can be cleaned up with DELETE (200)
 * 5. UPDATE (PATCH) requests return 200 and changes are reverted with git restore
 *
 * DISK MODE ONLY — see the header of diocesan-calendar.spec.ts. Each write asserts
 * its `disposition` as well as its status, so a queue-mode stack cannot turn these
 * green without anything being written (issue #502).
 *
 * Note: Wider Region calendars are NOT standalone calendars but a layer
 * above national calendars containing liturgical events shared across
 * countries in a geographical/cultural region.
 */

test.describe('Wider Region Calendar Form', () => {
    test.beforeEach(async ({ extendingPage }) => {
        await extendingPage.goToWiderRegionCalendar();
    });

    test('should load the wider region calendar form', async ({ page }) => {
        // Wait for form to be ready
        await page.waitForSelector('#widerRegionCalendarName', { state: 'visible' });

        // Verify key form elements are present (some may be hidden in collapsed sections)
        await expect(page.locator('#widerRegionCalendarName')).toBeVisible();
        await expect(page.locator('#widerRegionLocales')).toBeAttached();
        await expect(page.locator('form#widerRegionForm')).toBeAttached();
        await expect(page.locator('#serializeWiderRegionData')).toBeAttached();
    });

    test('should have wider region datalist with options', async ({ page }) => {
        // Wait for the form to be ready first
        await page.waitForSelector('#widerRegionCalendarName', { state: 'visible' });

        // Verify the datalist exists
        const datalist = page.locator('#WiderRegionsList');
        await expect(datalist).toBeAttached();

        // Check that datalist has options
        const options = await datalist.locator('option').count();
        expect(options).toBeGreaterThan(0);
    });

    test('should load an existing wider region calendar', async ({ page, extendingPage }) => {
        // Select Americas region from the datalist
        await extendingPage.selectCalendar('#widerRegionCalendarName', 'americas');

        // Wait for data to load and locales to be populated
        await extendingPage.waitForCalendarDataLoad('#widerRegionLocales');

        // Verify locales are populated
        const localesSelect = page.locator('#widerRegionLocales');
        await expect(localesSelect).toBeVisible();
    });

    test('should validate locale selection', async ({ page }) => {
        // The locale select should be a multi-select
        const localesSelect = page.locator('#widerRegionLocales');
        await expect(localesSelect).toBeVisible();
        await expect(localesSelect).toHaveAttribute('multiple', 'multiple');
    });

    test('should UPDATE (PATCH) existing wider region calendar and verify 200 response', async ({ page, extendingPage }) => {
        // Track if we made changes that need to be reverted
        let needsGitRestore = false;

        // Set up request interception BEFORE loading the calendar
        const { getPayload, getMethod } = await extendingPage.interceptDataRequests();
        let responseStatus: number | null = null;
        let responseBody: any = null;

        // Load an existing wider region calendar (UPDATE scenario - should use PATCH)
        await extendingPage.selectCalendar('#widerRegionCalendarName', 'americas');
        await extendingPage.waitForCalendarDataLoad('#widerRegionLocales');

        // The label block shows the region's stored labels (metadata.labels). Fetched
        // independently here so the assertion tracks whatever the stack actually stores,
        // rather than a hard-coded snapshot of americas's labels.
        const apiBaseUrl = await page.evaluate(() => {
            // @ts-ignore - BaseUrl is a global variable set by the frontend
            return typeof BaseUrl !== 'undefined' ? BaseUrl : 'http://localhost:8000';
        });
        const americasMetadata = (
            await (await page.request.get(`${apiBaseUrl}/calendars`, { headers: API_KEY_HEADERS })).json()
        ).litcal_metadata.wider_regions.find(
            (r: { id?: string; name?: string }) => (r.id ?? r.name) === 'americas',
        );
        const storedLabelsResponse = await page.request.get(
            `${apiBaseUrl}/data/widerregion/americas?locale=${americasMetadata.locales[0]}`,
            { headers: API_KEY_HEADERS },
        );
        const storedLabels: Record<string, string> = (await storedLabelsResponse.json()).metadata?.labels ?? {};
        expect(
            Object.keys(storedLabels).length,
            'americas has stored labels to assert the label block against',
        ).toBeGreaterThan(0);
        for (const [key, value] of Object.entries(storedLabels)) {
            await expect(page.locator(`[data-label-key="${key}"]`)).toHaveValue(value);
        }

        // Dismiss any toast messages that might be blocking
        await extendingPage.dismissToasts();

        // Wait for action buttons to be enabled (indicates translations are available)
        const buttonsEnabled = await extendingPage.waitForActionButtonsEnabled(15000);
        if (!buttonsEnabled) {
            // Check if this is due to missing translations
            const hasMissingTranslations = await extendingPage.hasMissingTranslationsToast();
            if (hasMissingTranslations) {
                test.skip(true, 'Translations missing for Americas wider region locale - cannot test UPDATE');
                return;
            }
        }

        // Wait for the save button to be enabled (form must be fully loaded)
        const saveButton = page.locator('#serializeWiderRegionData');

        // Check if save button is enabled, skip if it remains disabled (form validation or translation issues)
        try {
            await expect(saveButton).toBeEnabled({ timeout: 15000 });
        } catch {
            // Save button remained disabled - check if translations issue
            const hasMissingTranslations = await extendingPage.hasMissingTranslationsToast();
            if (hasMissingTranslations) {
                test.skip(true, 'Translations missing for Americas wider region - save button disabled');
                return;
            }
            // Save button disabled for other reasons (form validation)
            test.skip(true, 'Save button remains disabled - form may have validation issues');
            return;
        }

        // Ordering assertion for issue #465: by the moment Save becomes enabled, the
        // secondary-locale inputs must already exist. The serializer builds
        // `payload.i18n` from those fields, so enabling Save any earlier permits a write
        // carrying fewer locales than `metadata.locales` declares, which the API rejects
        // with a 422. Every wider region is multi-locale (Americas declares 23), so this
        // is always meaningful here.
        //
        // A single page.evaluate() takes a point-in-time snapshot with no auto-retry,
        // deliberately: the translations do arrive eventually even when Save was enabled
        // too early, so a waiting assertion would pass either way. The i18n/locales check
        // further down catches the same defect from the payload side, but only if the
        // click lands inside the race window — the incidental waits above usually close
        // it, which is what kept this latent instead of a visible flake.
        //
        // The full locale SET is compared, not merely a positive count: the payload needs
        // every declared locale, so partial localization must not pass.
        //
        // Ids rather than the app's own `.calendarLocales` /
        // `.regionalNationalDataForm` class selectors, simply because naming the
        // wider-region controls states which card this scenario is on. Those classes are
        // unambiguous at runtime — extending.php's `switch ($_GET['choice'])` (:176)
        // emits exactly one of the wider-region, national and diocesan cards per
        // request, so only one element ever carries each class, which is what lets
        // extending.js drive all three cards through unscoped `querySelector` calls.
        const localeInputs = await page.evaluate(() => {
            const selected = Array.from(
                (document.querySelector('#widerRegionLocales') as HTMLSelectElement).selectedOptions
            ).map(option => option.value);
            const current = (document.querySelector('#currentLocalizationWiderRegion') as HTMLSelectElement).value;
            // One input per (event, locale) pair, so de-duplicate to a locale set.
            const present = Array.from(new Set(
                Array.from(document.querySelectorAll('#widerRegionForm input[data-locale]'))
                    .map(input => (input as HTMLElement).dataset.locale)
            ));
            return {
                expected: selected.filter(locale => locale !== current).sort(),
                present: present.sort()
            };
        });
        // Guards the assertion below against passing vacuously if the form ever loads
        // with a single locale selected — every wider region declares several.
        expect(
            localeInputs.expected.length,
            'this scenario must have secondary locales for the assertion below to mean anything'
        ).toBeGreaterThan(0);
        expect(
            localeInputs.present,
            'inputs for EVERY secondary locale must exist before Save is enabled (issue #465)'
        ).toEqual(localeInputs.expected);

        // Click the save button using page.evaluate for more reliable triggering
        await page.evaluate(() => {
            const btn = document.querySelector('#serializeWiderRegionData') as HTMLButtonElement;
            if (btn) btn.click();
        });

        // Wait for the response and capture status
        const response = await page.waitForResponse(
            response => response.url().includes('/data/') && ['PUT', 'PATCH'].includes(response.request().method()),
            { timeout: 15000 }
        );
        responseStatus = response.status();
        try {
            responseBody = await response.json();
        } catch {
            responseBody = await response.text();
        }
        // Any 2xx means the API accepted the write, so something may need restoring. Pinning this
        // to one exact status defeats the try/finally below: a run against an API that answers a
        // different 2xx (a deploy where API #913 has not landed yet still answers 201) writes to
        // the source data, fails the assertion, and then restores nothing.
        needsGitRestore = response.ok();

        // Wrap assertions in try/finally to ensure cleanup runs even if assertions fail
        try {
            // Verify the HTTP method is PATCH (UPDATE)
            expect(getMethod()).toBe('PATCH');
            console.log(`HTTP method used: ${getMethod()}`);

            // Verify response status is 200 — PATCH updates an existing calendar (API #913).
            // PUT, which creates, still answers 201; see the CREATE test below.
            expect(responseStatus).toBe(200);
            expect(responseBody).toHaveProperty('success');
            // ...and that it LANDED. `success` is emitted in queue mode too, where the write is
            // only a change request and gitRestoreApiData() has nothing to revert (issue #502).
            expectApplied(responseBody, 'PATCH /data/ (wider region UPDATE)');
            console.log(`UPDATE (PATCH) response: ${responseStatus} - ${JSON.stringify(responseBody)}`);

            // Validate payload structure
            const capturedPayload = getPayload();
            expect(capturedPayload).not.toBeNull();
            // Validate WiderRegionPayload structure
            expect(capturedPayload).toHaveProperty('litcal');
            expect(capturedPayload).toHaveProperty('national_calendars');
            expect(capturedPayload).toHaveProperty('metadata');
            expect(capturedPayload).toHaveProperty('i18n');

            // Validate litcal is an array
            expect(Array.isArray(capturedPayload.litcal)).toBe(true);

            // Validate national_calendars is an object
            expect(typeof capturedPayload.national_calendars).toBe('object');

            // Validate metadata structure
            expect(capturedPayload.metadata).toHaveProperty('locales');
            expect(capturedPayload.metadata).toHaveProperty('wider_region');

            // Validate locales is a non-empty array
            expect(Array.isArray(capturedPayload.metadata.locales)).toBe(true);
            expect(capturedPayload.metadata.locales.length).toBeGreaterThan(0);

            // Validate wider_region is a string
            expect(typeof capturedPayload.metadata.wider_region).toBe('string');

            // Validate i18n is an object
            expect(typeof capturedPayload.i18n).toBe('object');

            // Validate i18n has keys matching locales
            const i18nKeys = Object.keys(capturedPayload.i18n).sort();
            const localesSorted = [...capturedPayload.metadata.locales].sort();
            expect(i18nKeys).toEqual(localesSorted);
        } finally {
            // CLEANUP: Revert changes using git restore AND git clean in the API folder
            if (needsGitRestore) {
                await gitRestoreApiData();
            }
        }
    });

    test('should CREATE (PUT) new wider region calendar, verify 201 response, and DELETE for cleanup', async ({ page, extendingPage }) => {
        // This test creates a NEW wider region calendar using PUT for a region that exists
        // in the datalist but doesn't have calendar data yet. Then it DELETEs to clean up.

        // Query the /calendars API to get existing wider region IDs
        const apiBaseUrl = await page.evaluate(() => {
            // @ts-ignore - BaseUrl is a global variable set by the frontend
            return typeof BaseUrl !== 'undefined' ? BaseUrl : 'http://localhost:8000';
        });

        const calendarsResponse = await page.request.get(`${apiBaseUrl}/calendars`, { headers: API_KEY_HEADERS });
        const calendarsData = await calendarsResponse.json();
        const existingRegionIds: string[] = calendarsData.litcal_metadata?.wider_regions_keys || [];
        console.log(`Found ${existingRegionIds.length} existing wider regions: ${existingRegionIds.join(', ')}`);

        // Create a prospective region that does not exist yet, so the pre-fill path runs;
        // if every one already exists, a generated id still exercises CREATE. Ids are
        // always a single hyphenated word (WIDER_REGION_ID_PATTERN), so — unlike the old
        // capitalised names — nothing here needs to avoid spaces for the API's path
        // segment to match the payload's `wider_region`.
        //
        // Preferring an entry with curated `labels` (not just the two prospective
        // continents, whose `labels` are `{}` and resolve only via `m49`) makes the label
        // editor assertions below meaningful: `german-language-area` is the first such
        // entry, and its roster is exactly the four nations of its `de` locales, so its
        // flag cell fills to (not past) FLAG_LIMIT.
        const prospective = prospectiveWiderRegions().find(
            (r) => Object.keys(r.labels).length > 0 && !existingRegionIds.includes(r.id),
        );
        const regionToCreate = prospective?.id ?? generatedRegionId();

        console.log(`Selected region for CREATE test: ${regionToCreate}`);

        // Set up request interception using shared fixture
        const { getPayload, getMethod } = await extendingPage.interceptDataRequests();
        let createResponseStatus: number | null = null;
        let createResponseBody: any = null;
        let createdRegionKey: string | null = null;

        // Fill in the wider region name with the found region that doesn't have data
        const regionNameInput = page.locator('#widerRegionCalendarName');
        await regionNameInput.fill(regionToCreate);
        // blur(), not dispatchEvent('change'): the browser fires the real `change`
        // when this field loses focus, and a hand-dispatched one does not stop it.
        // Left focused, it fired on the first later click instead — the one that
        // opens the locales multiselect below — and the second calendar load it
        // started rebuilt that multiselect while its dropdown was opening. Same
        // reasoning as selectCalendar() in fixtures.ts.
        await regionNameInput.blur();

        // Wait for the async form processing to complete
        await page.waitForLoadState('networkidle');

        // Wait for either "calendar-not-found" (can proceed) or "missing-translations" (must skip)
        // Using data attributes is more robust than text matching (works regardless of locale)
        const toastResult = await Promise.race([
            page.waitForSelector('[data-toast-type="calendar-not-found"]', { timeout: 20000 })
                .then(() => 'calendar-not-found' as const),
            page.waitForSelector('[data-toast-type="missing-translations"]', { timeout: 20000 })
                .then(() => 'missing-translations' as const)
        ]).catch(() => 'timeout' as const);

        if (toastResult === 'missing-translations') {
            console.log('Missing translations toast detected - skipping CREATE test');
            test.skip(true, `Translations missing for ${regionToCreate} wider region locale - cannot test CREATE`);
            return;
        }

        if (toastResult === 'timeout') {
            // Neither toast appeared - check if buttons are disabled
            const buttonsEnabled = await extendingPage.waitForActionButtonsEnabled(5000);
            if (!buttonsEnabled) {
                test.skip(true, `Form not ready for ${regionToCreate} - buttons disabled (possible translation issue)`);
                return;
            }
            // Buttons enabled but no toast - proceed anyway
            console.warn('Expected toast not detected but buttons are enabled - proceeding');
        } else {
            console.log('Calendar-not-found toast detected - CREATE operation confirmed');
        }

        // Dismiss any toast messages that might be blocking
        await page.evaluate(() => {
            const toastContainer = document.querySelector('#toast-container');
            if (toastContainer) toastContainer.remove();
        });

        // Wait for locales dropdown to have options (fail fast if this doesn't happen)
        await page.waitForFunction(() => {
            const select = document.querySelector('#widerRegionLocales') as HTMLSelectElement;
            return select && select.options.length > 0;
        }, { timeout: 10000 });
        console.log('Locales dropdown populated');

        if (prospective) {
            // The region's suggested locales that this page offers are pre-selected.
            // selectedOptions come back in DOM order (sorted by display name), not the
            // JSON file's order, so compare as sorted arrays (controller ruling).
            const preselected = await page.evaluate(() =>
                Array.from(
                    (document.querySelector('#widerRegionLocales') as HTMLSelectElement)
                        .selectedOptions,
                    (o) => o.value,
                ),
            );
            const offered = await page.evaluate(() =>
                Array.from(
                    (document.querySelector('#widerRegionLocales') as HTMLSelectElement)
                        .options,
                    (o) => o.value,
                ),
            );
            expect([...preselected].sort()).toEqual(
                prospective.locales.filter((l) => offered.includes(l)).sort(),
            );
        }

        if (prospective?.id === 'german-language-area') {
            // The label editor mounts one field per label key the preselected locales
            // imply (widerRegionLabels.js's labelFieldsFor): `en` always first, then `de`
            // for the four German-speaking member nations (DE, AT, CH, LU) — exactly at
            // FLAG_LIMIT, so every flag shows with no `+N` overflow.
            const deRow = page.locator('.wr-label-row', {
                has: page.locator('[data-label-key="de"]'),
            });
            await expect(deRow.locator('[data-label-key="de"]')).toHaveCount(1);
            await expect(deRow.locator('[data-label-key="de"]')).toHaveValue('Deutsches Sprachgebiet');

            const flagsText = await deRow.locator('.wr-label-flags').textContent();
            const flagCount = (flagsText?.match(/[\u{1F1E6}-\u{1F1FF}]{2}/gu) ?? []).length;
            expect(
                flagCount,
                `the de row's flag cell ("${flagsText}") shows one flag per member nation`,
            ).toBe(4);

            await expect(page.locator('[data-label-key="en"]')).toHaveValue('German Language Area');
        }

        // STEP 1: Select locales BEFORE creating the liturgical event
        // Use bootstrap-multiselect plugin - click button to open, then check items
        console.log('Selecting locales using bootstrap-multiselect...');

        // Open the bootstrap-multiselect dropdown
        await page.click('#widerRegionLocales + .btn-group button.multiselect');
        await page.waitForSelector('.multiselect-container.dropdown-menu.show', { timeout: 5000 });

        // A prospective region's suggested locales are already checked (prepareNewWiderRegion
        // preselects them before this dropdown ever opens). Keep them as-is instead of adding
        // more, so the label fields asserted above stay exactly what was asserted. Only when
        // nothing is preselected — a continent with no suggested locales, or the
        // generated-id fallback — does this pick the first 3 to exercise CREATE at all.
        const selectedLocales = await page.evaluate(() => {
            const container = document.querySelector('.multiselect-container.dropdown-menu.show');
            if (!container) return [];

            const checkboxes = Array.from(
                container.querySelectorAll('input[type="checkbox"]:not(.multiselect-all)'),
            ) as HTMLInputElement[];
            const alreadyChecked = checkboxes.filter((cb) => cb.checked).map((cb) => cb.value);
            if (alreadyChecked.length > 0) return alreadyChecked;

            const selected: string[] = [];

            // Select up to 3 locales
            const maxToSelect = Math.min(3, checkboxes.length);
            for (let i = 0; i < maxToSelect; i++) {
                const checkbox = checkboxes[i];
                if (!checkbox.checked) {
                    checkbox.click();
                }
                selected.push(checkbox.value);
            }

            return selected;
        });
        console.log(`Selected locales via bootstrap-multiselect: ${JSON.stringify(selectedLocales)}`);

        // Close the dropdown by pressing Escape
        await page.keyboard.press('Escape');
        await page.waitForSelector('.multiselect-container.dropdown-menu.show', { state: 'hidden', timeout: 2000 }).catch(() => {
            // Dropdown may have already closed or not been visible
        });

        // Wait for network after locale selection (this populates currentLocalizationChoices)
        await page.waitForLoadState('networkidle');

        // Wait for the existing liturgical events datalist to be populated
        await page.waitForFunction(() => {
            const datalist = document.querySelector('#existingLiturgicalEventsList');
            return datalist && datalist.querySelectorAll('option').length > 0;
        }, { timeout: 15000 });
        console.log('Events datalist populated');

        // Dismiss any toast messages that might be blocking the modal button
        await extendingPage.dismissToasts();

        // STEP 2: Now create the liturgical event via modal
        // We use "Create new" because makePatron requires translated values in the events catalog
        // WiderRegion schema allows 'createNew' or 'makePatron' actions (NOT setProperty)
        const newEventName = `${regionToCreate} Regional Saint`;
        await extendingPage.createNewEventViaModal(newEventName);

        // Fill in the required fields for the createNew row (day, month, grade, name)
        const rowFieldsResult = await page.evaluate(() => {
            const row = document.querySelector('.regionalNationalDataForm .row[data-action="createNew"]');
            if (!row) return { success: false, error: 'createNew row not found' };

            // Set day to 15 (mid-month to be safe for any month)
            const dayInput = row.querySelector('.litEventDay') as HTMLInputElement;
            if (dayInput) {
                dayInput.value = '15';
                dayInput.dispatchEvent(new Event('change', { bubbles: true }));
            }

            // Set month to July (7) - mid-year
            const monthSelect = row.querySelector('.litEventMonth') as HTMLSelectElement;
            if (monthSelect) {
                monthSelect.value = '7';
                monthSelect.dispatchEvent(new Event('change', { bubbles: true }));
            }

            // Set grade to Feast (4)
            const gradeSelect = row.querySelector('.litEventGrade') as HTMLSelectElement;
            if (gradeSelect) {
                gradeSelect.value = '4';
                gradeSelect.dispatchEvent(new Event('change', { bubbles: true }));
            }

            // Fill in the primary name field for now - additional locale fields will be filled after locale selection
            const nameInput = row.querySelector('.litEventName') as HTMLInputElement;
            if (nameInput) {
                nameInput.value = 'Test Regional Saint';
                nameInput.dispatchEvent(new Event('input', { bubbles: true }));
                nameInput.dispatchEvent(new Event('change', { bubbles: true }));
            }

            return {
                success: true,
                dayValue: dayInput?.value,
                monthValue: monthSelect?.value,
                gradeValue: gradeSelect?.value,
                nameValue: nameInput?.value,
                nameFieldId: nameInput?.id
            };
        });
        console.log(`CreateNew row fields filled: ${JSON.stringify(rowFieldsResult)}`);
        expect(rowFieldsResult.success, 'Failed to fill createNew row fields').toBe(true);

        // Select "Martyrs" from the Common bootstrap-multiselect (not "Proper" which triggers readings addition)
        // The multiselect is within the createNew row - find the btn-group that follows the hidden select
        const commonRow = page.locator('.regionalNationalDataForm .row[data-action="createNew"]');

        // First deselect "Proper" if it's selected (it's the default), then select "Martyrs"
        // Click to open the multiselect dropdown
        await commonRow.locator('.btn-group button.multiselect').last().click();
        await page.waitForSelector('.multiselect-container.dropdown-menu.show', { timeout: 5000 });

        // Deselect "Proper" and select "Martyrs" by VALUE (not label text, which may be translated)
        const commonSelection = await page.evaluate(() => {
            const container = document.querySelector('.multiselect-container.dropdown-menu.show');
            if (!container) return { found: false, reason: 'no container' };

            // Deselect "Proper" if checked (to avoid triggering readings addition)
            const properInput = container.querySelector('input[type="checkbox"][value="Proper"]') as HTMLInputElement;
            if (properInput && properInput.checked) {
                properInput.click();
            }

            // Select "Martyrs" instead
            const martyrsInput = container.querySelector('input[type="checkbox"][value="Martyrs"]') as HTMLInputElement;
            if (martyrsInput) {
                if (!martyrsInput.checked) {
                    martyrsInput.click();
                }
                return { found: true, value: martyrsInput.value, checked: martyrsInput.checked, properDeselected: !properInput?.checked };
            }

            // Debug: list all checkbox values
            const allCheckboxes = container.querySelectorAll('input[type="checkbox"]');
            const values = Array.from(allCheckboxes).map(cb => (cb as HTMLInputElement).value);
            return { found: false, reason: 'no Martyrs checkbox', availableValues: values };
        });
        console.log(`Common "Martyrs" selection: ${JSON.stringify(commonSelection)}`);
        // Assert common selection worked (Martyrs checkbox should be found in the multiselect)
        expect(commonSelection.found, `Common selection failed: ${JSON.stringify(commonSelection)}`).toBe(true);

        // Close the dropdown
        await page.keyboard.press('Escape');
        await page.waitForSelector('.multiselect-container.dropdown-menu.show', { state: 'hidden', timeout: 2000 }).catch(() => {
            // Dropdown may have already closed or not been visible
        });

        // Fill in the Decree URL and Decree Langs fields (required by WiderRegionCalendar schema for createNew action)
        const decreeFieldsResult = await page.evaluate(() => {
            const row = document.querySelector('.regionalNationalDataForm .row[data-action="createNew"]');
            if (!row) return { success: false, error: 'createNew row not found' };

            // Fill in Decree URL (required for createNew action)
            const decreeUrlInput = row.querySelector('.litEventDecreeURL') as HTMLInputElement;
            if (decreeUrlInput) {
                decreeUrlInput.value = 'https://www.vatican.va/content/francesco/en/test-decree.html';
                decreeUrlInput.dispatchEvent(new Event('input', { bubbles: true }));
                decreeUrlInput.dispatchEvent(new Event('change', { bubbles: true }));
            }

            // Fill in Decree Langs / url_lang_map (required for createNew action)
            // Format: "EN=en,DE=ge,FR=fr" - maps ISO 2-letter codes to URL language codes
            const decreeLangsInput = row.querySelector('.litEventDecreeLangs') as HTMLInputElement;
            if (decreeLangsInput) {
                decreeLangsInput.value = 'en=en';
                decreeLangsInput.dispatchEvent(new Event('input', { bubbles: true }));
                decreeLangsInput.dispatchEvent(new Event('change', { bubbles: true }));
            }

            return {
                success: true,
                decreeUrlFound: !!decreeUrlInput,
                decreeUrlValue: decreeUrlInput?.value,
                decreeLangsFound: !!decreeLangsInput,
                decreeLangsValue: decreeLangsInput?.value
            };
        });
        console.log(`Decree fields filled: ${JSON.stringify(decreeFieldsResult)}`);
        expect(decreeFieldsResult.success, 'Failed to fill decree fields').toBe(true);

        // Dismiss any toast messages that may have appeared
        await extendingPage.dismissToasts();

        // Verify the form state - locales should already be selected from Step 1
        const formState = await page.evaluate(() => {
            const regionNameInput = document.querySelector('#widerRegionCalendarName') as HTMLInputElement;
            const localesSelect = document.querySelector('#widerRegionLocales') as HTMLSelectElement;
            const currentLocaleSelect = document.querySelector('.currentLocalizationChoices') as HTMLSelectElement;
            const createNewRow = document.querySelector('.regionalNationalDataForm .row[data-action="createNew"]');

            return {
                regionName: regionNameInput?.value || '',
                selectedLocales: Array.from(localesSelect?.selectedOptions || []).map(opt => opt.value),
                currentLocale: currentLocaleSelect?.value || '',
                createNewRowExists: !!createNewRow
            };
        });

        console.log(`Form state before saving: ${JSON.stringify(formState)}`);

        // Ensure the createNew row still exists
        expect(formState.createNewRowExists, 'createNew row was removed').toBe(true);

        // Ensure at least one locale was selected
        expect(formState.selectedLocales.length, 'No locales were selected').toBeGreaterThan(0);

        // Fill in ALL locale name fields (these should already exist since locales were selected before creating the event)
        // The i18n object needs translations for ALL selected locales
        const nameFieldsResult = await page.evaluate(() => {
            const row = document.querySelector('.regionalNationalDataForm .row[data-action="createNew"]');
            if (!row) return { success: false, error: 'createNew row not found' };

            // Find all name input fields in the row
            const allNameInputs = row.querySelectorAll('input[id*="Name"]');
            const filledNames: string[] = [];

            allNameInputs.forEach((input, idx) => {
                const inp = input as HTMLInputElement;
                // Fill empty fields with translated values
                if (!inp.value || inp.value.trim() === '') {
                    inp.value = `Test Saint Translation ${idx + 1}`;
                    inp.dispatchEvent(new Event('input', { bubbles: true }));
                    inp.dispatchEvent(new Event('change', { bubbles: true }));
                }
                filledNames.push(`${inp.id}: "${inp.value}"`);
            });

            return {
                success: true,
                nameFieldsCount: allNameInputs.length,
                allNameFields: filledNames
            };
        });
        console.log(`All locale name fields filled: ${JSON.stringify(nameFieldsResult)}`);
        expect(nameFieldsResult.success, 'Failed to fill locale name fields').toBe(true);

        // Wait for save button to be ready
        await expect(page.locator('#serializeWiderRegionData')).toBeEnabled({ timeout: 10000 });

        // Now click the save button
        await page.evaluate(() => {
            // Remove any new toast containers
            const toastContainer = document.querySelector('#toast-container');
            if (toastContainer) toastContainer.remove();

            const saveBtn = document.querySelector('#serializeWiderRegionData') as HTMLButtonElement;
            if (saveBtn) {
                if (saveBtn.disabled) {
                    console.warn('Save button was unexpectedly disabled - form may not be ready');
                }
                saveBtn.click();
            }
        });

        console.log(`Save clicked, waiting for response...`);

        // Wait for the CREATE response and capture status
        const response = await page.waitForResponse(
            response => response.url().includes('/data/') && ['PUT', 'PATCH'].includes(response.request().method()),
            { timeout: 15000 }
        );
        createResponseStatus = response.status();
        try {
            createResponseBody = await response.json();
        } catch {
            createResponseBody = await response.text();
        }

        // Extract the region key from the URL for deletion
        const url = response.url();
        const match = url.match(/\/data\/widerregion\/([^\/\?]+)/);
        if (match) {
            createdRegionKey = match[1];
        }

        // Verify the HTTP method is PUT (CREATE)
        expect(getMethod()).toBe('PUT');
        console.log(`HTTP method used: ${getMethod()}`);

        // Debug: Log the response details before assertions
        console.log(`CREATE response status: ${createResponseStatus}`);
        console.log(`CREATE response body: ${JSON.stringify(createResponseBody, null, 2)}`);

        // Verify CREATE response status is 201
        expect(createResponseStatus).toBe(201);
        expect(createResponseBody).toHaveProperty('success');
        // ...and that the calendar exists rather than sitting in a review queue — otherwise the
        // DELETE cleanup below removes nothing and is still answered 200 (issue #502).
        expectApplied(createResponseBody, 'PUT /data/ (wider region CREATE)');
        console.log(`CREATE (PUT) response: ${createResponseStatus} - ${JSON.stringify(createResponseBody)}`);

        // Validate payload structure (against the ORIGINAL payload from frontend)
        const capturedPayload = getPayload();
        expect(capturedPayload).not.toBeNull();

        // Validate WiderRegionPayload required properties exist
        expect(capturedPayload).toHaveProperty('litcal');
        expect(capturedPayload).toHaveProperty('metadata');
        // Note: national_calendars may be optional or server-managed

        // Validate litcal is an array
        expect(Array.isArray(capturedPayload.litcal)).toBe(true);
        const hasLitcal = capturedPayload.litcal.length > 0;
        console.log(`Original payload litcal length: ${capturedPayload.litcal.length}`);

        // If litcal has items, validate their structure (WiderRegion uses makePatron/createNew actions)
        if (hasLitcal) {
            for (const item of capturedPayload.litcal) {
                expect(item).toHaveProperty('liturgical_event');
                expect(item).toHaveProperty('metadata');
                expect(item.liturgical_event).toHaveProperty('event_key');
                expect(item.metadata).toHaveProperty('action');
                // WiderRegion only allows 'createNew' or 'makePatron' actions
                expect(['createNew', 'makePatron']).toContain(item.metadata.action);
            }
        }

        // Validate national_calendars if present (may be optional or server-managed)
        // national_calendars is an object mapping nation codes to booleans, not an array
        if (capturedPayload.national_calendars !== undefined) {
            expect(typeof capturedPayload.national_calendars).toBe('object');
            expect(capturedPayload.national_calendars).not.toBeNull();
            const nationKeys = Object.keys(capturedPayload.national_calendars);
            console.log(`Original payload national_calendars keys: ${nationKeys.join(', ')}`);
        } else {
            console.log('Original payload national_calendars: not present (may be optional)');
        }

        // Validate metadata structure
        expect(capturedPayload.metadata).toHaveProperty('wider_region');
        expect(capturedPayload.metadata).toHaveProperty('locales');
        expect(Array.isArray(capturedPayload.metadata.locales)).toBe(true);
        expect(capturedPayload.metadata.locales.length).toBeGreaterThan(0);

        // The id follows the API's shape rule, and is the region we chose
        expect(capturedPayload.metadata.wider_region).toMatch(
            WIDER_REGION_ID_PATTERN,
        );
        expect(capturedPayload.metadata.wider_region).toBe(regionToCreate);

        // A prospective region sends its whole roster, even nations with no selected locale
        if (prospective) {
            const members = Object.values(capturedPayload.national_calendars ?? {});
            for (const code of prospective.roster) {
                expect(
                    members,
                    `${code} is on the ${prospective.id} roster`,
                ).toContain(code);
            }
        }

        if (prospective?.id === 'german-language-area') {
            expect(capturedPayload.metadata.wider_region).toBe('german-language-area');
            expect(capturedPayload.metadata.labels?.de).toBe('Deutsches Sprachgebiet');
        }

        // Validate i18n structure against metadata.locales
        const hasI18n = capturedPayload.i18n && typeof capturedPayload.i18n === 'object';
        const originalI18nKeys = hasI18n ? Object.keys(capturedPayload.i18n) : [];
        const metadataLocales = capturedPayload.metadata.locales as string[];

        console.log(`Original payload i18n keys: [${originalI18nKeys.join(', ')}]`);
        console.log(`Metadata locales: [${metadataLocales.join(', ')}]`);

        // Validate i18n keys match metadata.locales (same assertion as UPDATE test)
        if (hasI18n) {
            const i18nKeysSorted = [...originalI18nKeys].sort();
            const localesSorted = [...metadataLocales].sort();
            expect(i18nKeysSorted).toEqual(localesSorted);
        }

        // Store the region key for cleanup
        if (!createdRegionKey && capturedPayload.metadata?.wider_region) {
            createdRegionKey = capturedPayload.metadata.wider_region;
        }

        // CLEANUP: DELETE the created wider region calendar and verify 200 response
        if (!createdRegionKey) {
            console.warn('CLEANUP: Could not determine region key for deletion');
            return;
        }

        const deleteResult = await extendingPage.deleteCalendar('widerregion', createdRegionKey);
        expect(deleteResult.status).toBe(200);
        expect(deleteResult.body).toHaveProperty('success');
        // A queued deletion answers 200 too, and leaves the calendar on disk to red the next run.
        expectApplied(deleteResult.body, 'DELETE /data/widerregion (cleanup)');
    });

    test('should require wider region name', async ({ page }) => {
        // The wider region name input should be required
        const regionNameInput = page.locator('#widerRegionCalendarName');
        await expect(regionNameInput).toHaveAttribute('required', '');
    });

    test('should show an error toast and not get stuck under the overlay for an invalid wider region id', async ({ page }) => {
        // "german language" is neither an id (API #1018's WiderRegionId shape rule) nor a
        // legacy capitalised name the page maps to one. Before the fix, the API Proxy's
        // `set` trap rejected such a key AFTER the overlay had already been shown, and
        // since extending.js is a strict-mode ES module, the Proxy's falsish return from
        // `set` threw a TypeError at the assignment site — leaving the overlay stuck with
        // no feedback to the user.
        const regionNameInput = page.locator('#widerRegionCalendarName');
        await regionNameInput.fill('german language');
        await regionNameInput.blur();

        // An error toast should appear...
        await expect(page.locator('.toast-error, .toast.bg-danger')).toBeVisible({ timeout: 5000 });

        // ...the input should be marked invalid...
        await expect(regionNameInput).toHaveClass(/is-invalid/);

        // ...and the loading overlay must never have been left stuck open.
        await expect(page.locator('#overlay')).toBeHidden({ timeout: 5000 });
    });

    test('should open the id of a legacy capitalised name, as the API maps it', async ({ page }) => {
        // An API older than #1018 named regions `German Language Area`; the page maps such a
        // name to its id (lowercase, hyphen-joined) instead of rejecting it.
        const regionNameInput = page.locator('#widerRegionCalendarName');
        await regionNameInput.fill('German Language Area');
        await regionNameInput.blur();

        await expect(regionNameInput).toHaveValue('german-language-area');
        await expect(regionNameInput).not.toHaveClass(/is-invalid/);
        await expect(page.locator('.toast-error, .toast.bg-danger')).toHaveCount(0);
        await expect(page.locator('#overlay')).toBeHidden({ timeout: 20000 });
    });
});

test.describe('Wider Region Calendar Form - National Calendar Association', () => {
    test.beforeEach(async ({ extendingPage }) => {
        await extendingPage.goToWiderRegionCalendar();
    });

    test('should show associated national calendars', async ({ page, extendingPage }) => {
        // Load Americas region
        await extendingPage.selectCalendar('#widerRegionCalendarName', 'americas');
        await extendingPage.waitForCalendarDataLoad('#widerRegionLocales');

        // The form should show which national calendars are associated with this wider region
        const nationalCalendarsSection = page.locator('#national_calendars');

        // Wait for the section to be visible (if it exists in the UI)
        const isVisible = await nationalCalendarsSection.isVisible().catch(() => false);

        if (isVisible) {
            // Verify the section contains national calendar information
            await expect(nationalCalendarsSection).toBeVisible();

            // The Americas wider region should have associated countries
            // Check that there's at least some content in the section
            const content = await nationalCalendarsSection.textContent();
            expect(content).not.toBeNull();
            expect(content!.length).toBeGreaterThan(0);
        } else {
            // If no dedicated section, verify the form loaded successfully
            // by checking that wider region metadata is populated
            const localesSelect = page.locator('#widerRegionLocales');
            await expect(localesSelect).toBeVisible();

            // Verify locales dropdown has options (indicating data loaded)
            const optionCount = await localesSelect.locator('option').count();
            expect(optionCount).toBeGreaterThan(0);
        }
    });
});
