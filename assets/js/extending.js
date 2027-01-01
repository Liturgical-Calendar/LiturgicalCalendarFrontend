import {
    FormControls,
    LitEvent,
    RowAction,
    getMonthMaxDay,
    Rank,
    setFormSettings,
    setFormSettingsForProperty,
    setCommonMultiselect,
    colorsForCommons,
    integerProperties,
    payloadProperties,
    metadataProperties
} from './FormControls.js';

import { rememberNameKey, rowNameKey, saveNameKey } from './patronNameKey.js';
import { rememberRowMetadata, saveRowMetadata } from './rowMetadata.js';
import { withDecreeField } from './rowDecree.js';
import { clearRowProblems, findRowProblem, markRowProblem } from './formRowProblems.js';


import {
    removeDiocesanCalendarModal,
    removeCalendarModal,
    escapeHtml
} from './templates.js';

import {
    WiderRegionPayload,
    NationalCalendarPayload,
    //DiocesanCalendarPayload
} from './Payload.js';

import {
    LiturgicalEvent
} from './LiturgicalEvent.js';

import {
    describeWriteOutcome
} from './writeDisposition.js';

import { holydaysOfObligationSetting, settingsToSave } from './Settings.js';
import { emptyTranslations } from './calendarTranslations.js';
import {
    isPatronRow, addPatron, addPatronTitles, patronCandidates, patronEditorHtml, patronStateFromLoad, updatePatron, removePatron,
    patronRowErrors, patronPayloadRows, patronErrorId } from './diocesanPatronRows.js';
import {
    isPropertyRow, propertyLinesFromLoad, addPropertyLine, updatePropertyLine, removePropertyLine, propertyLineErrors,
    propertyPayloadRows, propertySaveNames, propertyEditorHtml, propertyErrorId, propertyKeys, PROPERTY_GRADES
} from './diocesanPropertyRows.js';
import { fetchWithRetry, mapWithConcurrency } from './boundedFetch.js';
import { withClientKey } from './apiKey.js';
import { editsWholeWiderRegion, editsWiderRegionLocale, localeWrites, withoutLocales } from './widerRegionEditRights.js';
import { widerRegionsForNation } from './widerRegionForNation.js';
import { eligibleWiderRegions, nationWiderRegions, widerRegionKey, widerRegionLabelById, widerRegionRoster, widerRegionsByNation } from './widerRegions.js';
import { buildWiderRegionLabelFields, country2flag, labelFieldsFor, labelsToSave, m49Suggestions, readLabelInputs, rebuiltLabelState } from './widerRegionLabels.js';
import { isOfficialLocale, newNationalCalendarLocaleOptions, unofficialLocales } from './nationalCalendarLocales.js';
import { breadcrumbSegments, dioceseNation, nationDioceses, parseDeepLink, widerRegionOpeningLocale } from './particularCalendarsTree.js';
import { diocesesByNation } from './dioceseObjectIdPicker.js';
import { AMBROSIAN_RITE, ROMAN_RITE } from './riteScopedObjectId.js';
import {
    findProspectiveRegion,
    idToWords,
    isValidWiderRegionId,
    membersWithoutOfferedLocale,
    normalizeWiderRegionKey,
    offeredLocales,
    widerRegionNationalCalendars,
} from './prospectiveWiderRegions.js';
import { saveBlockedForMissingEvents } from './saveRequirements.js';

/**
 * How many translation files load at once. Fired all together, a wider region's
 * two dozen locales trip the API's rate limit; see boundedFetch.js.
 */
const TRANSLATION_FETCH_CONCURRENCY = 4;

/**
 * True while the loaded national or wider region calendar is missing the
 * translations of some locale it declares: loading, or failed to load.
 *
 * The save builds `payload.i18n` from the per-locale inputs, which only exist once
 * every locale has loaded, so saving before then submits fewer locales than
 * `metadata.locales` announces (issue #465). Every path that enables Save goes
 * through enableSerializeButton(), which honours this; they used to enable it
 * directly, so a failed load left Save enabled anyway.
 */
let translationsIncomplete = false;

/**
 * Counts the loads of the national or wider-region form, as DiocesanLoadSeq does for the diocesan
 * one: a delete's clean-up clears the form only if no later load, even of the same calendar, owns it.
 */
let RegionalLoadSeq = 0;

/**
 * The load whose calendar the form now holds. Until the current load gets there, the form still
 * shows the calendar chosen before, while API.path already names the new one: Save stays disabled.
 */
let RegionalReadyLoad = -1;

/** True once the current load has filled the form, or prepared it for a new calendar. */
const regionalFormReady = () => RegionalReadyLoad === RegionalLoadSeq;

/**
 * Marks the form as holding the current load's calendar, and enables Save for a user who may save.
 * @param {boolean} [authGated=true] - Enable Save only for an authenticated user.
 */
const markRegionalFormReady = (authGated = true) => {
    RegionalReadyLoad = RegionalLoadSeq;
    if (!authGated || (typeof Auth !== 'undefined' && Auth.isAuthenticated())) {
        enableSerializeButton();
    }
};

/**
 * The selected locales of a national calendar being created whose language is not
 * officially supported yet (see nationalCalendarLocales.js). Save stays disabled
 * while there are any: the calendar would declare languages it cannot be created in.
 * @type {string[]}
 */
let unofficialLocalesSelected = [];

/**
 * Enable the national/wider region Save button, unless translations are incomplete
 * or a new national calendar declares a locale that is not officially supported.
 */
const enableSerializeButton = () => {
    if (!regionalFormReady() || translationsIncomplete || unofficialLocalesSelected.length > 0 || regionalSaveBlockedForMissingEvents()) return;
    document.querySelector('.serializeRegionalNationalData')?.removeAttribute('disabled');
};

/**
 * True when the wider region form has no event rows: the API refuses such a calendar.
 * Computed from the DOM on every call, so it can never be stale.
 */
const regionalSaveBlockedForMissingEvents = () => {
    const button = document.querySelector('.serializeRegionalNationalData');
    return saveBlockedForMissingEvents(
        button?.dataset.category,
        document.querySelectorAll('.regionalNationalDataForm .row').length
    );
};

/**
 * How many events the diocesan calendar has: the named rows of its form, its patron rows (issue #702)
 * and its property lines, since the API counts every litcal row.
 */
const diocesanEventCount = () =>
    Array.from(document.querySelectorAll('.carousel-item form .litEventName')).filter(el => el.value !== '').length
    + DiocesanPatronState.length
    + DiocesanPropertyLines.length;

/**
 * A diocese the list knows is entered. Not the empty name: #DiocesesList starts with a
 * placeholder `<option value="">`, which findDioceseOption('') would match.
 */
const diocesanCalendarChosen = () => {
    const dioceseName = document.getElementById('diocesanCalendarDioceseName')?.value ?? '';
    return dioceseName !== '' && Boolean(findDioceseOption(dioceseName));
};

/**
 * Apply the rule to one Save button. While `blocked`, the button is disabled; once it stops
 * blocking, `reenable` runs, but only if this rule was what disabled the button.
 *
 * @param {HTMLButtonElement} button
 * @param {boolean} blocked
 * @param {() => void} reenable re-enables the button through the path that honours its other rules
 * @returns {boolean} `blocked`
 */
/**
 * Whether the chosen Ambrosian diocese answered 404. Nothing can be saved to it (no Ambrosian
 * calendar is created), so Save stays disabled whatever else would enable it, until another
 * diocese is chosen.
 */
let AmbrosianDioceseMissing = false;

const applyMissingEventsRule = (button, blocked, reenable) => {
    const wasBlocking = button.dataset.missingEvents === '1';
    button.dataset.missingEvents = blocked ? '1' : '';
    if (blocked) {
        button.disabled = true;
    } else if (wasBlocking) {
        reenable();
    }
    return blocked;
};

/**
 * Show the note while the rule blocks, but only once a calendar is chosen: before that the
 * whole form is inert anyway.
 */
const showMissingEventsNote = (blocked, calendarChosen) => {
    const note = document.querySelector('.missingEventsNote');
    if (note) {
        note.hidden = !(blocked && calendarChosen);
    }
};

/**
 * Re-evaluate "a diocesan or wider region calendar needs at least one event" and show the
 * note accordingly. When it blocks, Save is disabled. When it stops blocking, Save is
 * re-enabled only if this rule was what disabled it, and only through the path that honours
 * every other rule (auth, translations, unofficial locales, a valid diocese).
 */
const refreshMissingEventsRule = () => {
    const regionalButton = document.querySelector('.serializeRegionalNationalData');
    const diocesanButton = document.getElementById('saveDiocesanCalendar_btn');
    let blocked = false;

    if (regionalButton?.dataset.category === 'widerregion') {
        blocked = applyMissingEventsRule(regionalButton, regionalSaveBlockedForMissingEvents(), () => {
            if (typeof Auth !== 'undefined' && Auth.isAuthenticated()) {
                enableSerializeButton();
            }
        });
    }
    if (diocesanButton) {
        blocked = applyMissingEventsRule(diocesanButton, saveBlockedForMissingEvents('diocese', diocesanEventCount()), () => {
            if (typeof Auth !== 'undefined' && Auth.isAuthenticated() && diocesanCalendarChosen()) {
                diocesanButton.disabled = false;
            }
        });
    }
    if (diocesanButton && AmbrosianDioceseMissing) {
        diocesanButton.disabled = true;
    }
    // On the diocesan page a chosen calendar is a known diocese, the same test that re-enables Save.
    showMissingEventsNote(blocked, diocesanButton ? diocesanCalendarChosen() : Boolean(API.key));
};

/**
 * Fill the national calendar's wider regions control for `nation`: the regions
 * whose roster lists it, plus those it declares, broadest first, with `selected`
 * ones selected. The options are rebuilt for every nation, so one nation's
 * regions never carry over to the next.
 *
 * @param {string} nation ISO 3166-1 alpha-2 code
 * @param {string[]} selected ids of the regions to select
 */
const fillWiderRegionsControl = (nation, selected) => {
    const select = document.querySelector('#associatedWiderRegions');
    if (!select) return;
    const ids = eligibleWiderRegions(nation, LitCalMetadata.wider_regions, selected);
    select.replaceChildren(...ids.map(id => new Option(widerRegionLabelById(LitCalMetadata.wider_regions, id), id, false, selected.includes(id))));
    $(select).multiselect('rebuild');
};

/**
 * Default the wider regions of a national calendar being created: every region
 * whose roster lists the nation. Called after the settings form has been reset.
 */
const defaultWiderRegionsForNewNation = () => {
    fillWiderRegionsControl(API.key, widerRegionsForNation(LitCalMetadata.wider_regions, API.key));
};

/**
 * The loaded national calendar's stored `holydays_of_obligation`, or null when it
 * has none (or no calendar is loaded). The save builds on it: the API writes a
 * national calendar file wholesale, so anything the payload leaves out is deleted.
 * @type {?Object<string, boolean>}
 */
let storedHolydaysOfObligation = null;

/**
 * The national form's fields for the optional settings, by setting: empty means the API's default.
 * @type {Object<string, string>}
 */
const NATIONAL_OPTIONAL_SETTING_FIELDS = Object.freeze({
    assumption:                 '#nationalCalendarSettingAssumption',
    all_saints:                 '#nationalCalendarSettingAllSaints',
    impeded_solemnity_transfer: '#nationalCalendarSettingImpededSolemnityTransfer',
    chrism_mass:                '#nationalCalendarSettingChrismMass'
});

/**
 * The diocesan form's fields for the overrides of the national settings, by setting: empty means
 * the diocese follows the nation.
 * @type {Object<string, string>}
 */
const DIOCESAN_SETTING_FIELDS = Object.freeze({
    epiphany:       '#diocesanCalendarOverrideEpiphany',
    ascension:      '#diocesanCalendarOverrideAscension',
    corpus_christi: '#diocesanCalendarOverrideCorpusChristi',
    assumption:     '#diocesanCalendarOverrideAssumption',
    all_saints:     '#diocesanCalendarOverrideAllSaints',
    chrism_mass:    '#diocesanCalendarOverrideChrismMass'
});

/**
 * The loaded national calendar's stored `settings`, or null when no calendar is loaded.
 * The save sends them back with the form's values over them, so a setting the form has
 * no field for is kept rather than deleted.
 * @type {?Object<string, *>}
 */
let storedNationalSettings = null;

/**
 * @typedef {Object} RowData
 * @prop {Object} liturgical_event
 * @prop {Object} metadata
 * @prop {RowAction} metadata.action
 */

toastr.options = {
    "closeButton": true,
    "debug": false,
    "newestOnTop": false,
    "progressBar": true,
    "positionClass": "toast-bottom-center",
    "preventDuplicates": false,
    "onclick": null,
    "showDuration": "300",
    "hideDuration": "1000",
    "timeOut": "0",
    "extendedTimeOut": "1000",
    "showEasing": "swing",
    "hideEasing": "linear",
    "showMethod": "fadeIn",
    "hideMethod": "fadeOut"
}

/**
 * @var Messages
 * The Messages global is set in extending.php
 * @global
 */
const { LOCALE, AvailableLocales, AvailableLocalesWithRegion, CountriesWithCatholicDioceses, DiocesesList, ProspectiveWiderRegions } = Messages;
const jsLocale = LOCALE.replace('_', '-');

/**
 * Takes a string in snake_case and returns it in PascalCase.
 * @param {string} str
 * @return {string}
 */
const snakeCaseToPascalCase = (str) => str.replace(/(^\w|[-_][a-z])/g, g => g.toUpperCase().replace(/[-_]/, ''));

/**
 * Extract a human-readable error message from various API error response shapes.
 * Supports:
 * - RFC 9110 Problem Details: { title, detail, status }
 * - Custom API format: { response, description, status }
 * - Simple format: { error, message, status }
 * @param {object} error - The error object from API response
 * @param {string} fallback - Fallback message if no recognizable shape
 * @return {string} Formatted error message
 */
const extractErrorMessage = (error, fallback = 'An error occurred') => {
    if (!error || typeof error !== 'object') {
        return fallback;
    }
    // RFC 9110 Problem Details format (preferred)
    if (error.detail) {
        const title = error.title ? `${error.title}: ` : '';
        return title + error.detail;
    }
    // Custom API format: { response, description }
    if (error.response && error.description) {
        return `${error.response}: ${error.description}`;
    }
    // Simple format: { error } or { message }
    return error.error || error.message || fallback;
};

/**
 * Handles common delete response processing pattern.
 * Runs cleanup callback only when the deletion was actually applied, shows toastr,
 * logs JSON, handles errors.
 *
 * The body is parsed BEFORE anything is cleaned up: a `2xx` no longer means the
 * resource is gone, only that the API accepted the request (see writeDisposition.js).
 * In queue mode the calendar is still being served, so purging the local state that
 * describes it would report a deletion that has not happened.
 *
 * @param {Response} response - The fetch response object
 * @param {Function} onSuccessCleanup - Callback to run cleanup code once the deletion is applied
 * @param {string} appliedMessage - Message to show when the deletion reached disk
 * @returns {Promise<void>}
 */
const handleDeleteResponse = async (response, onSuccessCleanup, appliedMessage) => {
    if (response.ok) {
        let json = null;
        try {
            json = await response.json();
        } catch { /* empty or non-JSON body - ignore */ }
        console.log(json);
        const outcome = describeWriteOutcome(json, Messages, appliedMessage);
        if (outcome.applied) {
            onSuccessCleanup();
        }
        toastr[outcome.severity](outcome.message, outcome.applied ? Messages['Success'] : Messages['Pending Review']);
    } else if (response.status === 400) {
        let errorMessage = 'Bad request';
        try {
            const json = await response.json();
            errorMessage = extractErrorMessage(json, errorMessage);
        } catch { /* non-JSON body - use default message */ }
        console.error(`${response.status} ${errorMessage}`);
        toastr["error"](`${response.status} ${errorMessage}`, Messages['Error']);
    } else {
        return Promise.reject(response);
    }
};

/**
 * Toggles the disabled state and visual appearance of a form container.
 * Sets opacity-50 class and disables/enables all form controls within.
 *
 * @param {string|HTMLElement} selectorOrElement - CSS selector or DOM element
 * @param {boolean} enabled - true to enable, false to disable
 */
const setFormEnabled = (selectorOrElement, enabled) => {
    const element = typeof selectorOrElement === 'string'
        ? document.querySelector(selectorOrElement)
        : selectorOrElement;
    if (!element) return;

    if (enabled) {
        element.classList.remove('opacity-50');
    } else {
        element.classList.add('opacity-50');
    }
    element.querySelectorAll('input, select, button, textarea').forEach(el => {
        el.disabled = !enabled;
    });
    // A bootstrap-multiselect draws its own button, which does not follow the
    // underlying select's `disabled`.
    element.querySelectorAll('select[multiple]').forEach(el => {
        if ($(el).data('multiselect')) {
            $(el).multiselect(enabled ? 'enable' : 'disable');
        }
    });
};

/**
 * Builds a LitEvent object from form row inputs.
 *
 * @param {HTMLElement} row - The form row element
 * @param {string} eventKey - The event key
 * @param {string} eventName - The event name
 * @returns {LitEvent} The constructed LitEvent object
 */
const buildLitEventFromRow = (row, eventKey, eventName) => {
    const colorSelect = row.querySelector('.litEventColor');
    const commonSelect = row.querySelector('.litEventCommon');
    const dayInput = row.querySelector('.litEventDay');
    const monthInput = row.querySelector('.litEventMonth');

    if (!colorSelect || !commonSelect || !dayInput || !monthInput) {
        throw new Error('buildLitEventFromRow: missing expected form controls in row');
    }

    const colorSelectedOptions = Array.from(colorSelect.selectedOptions);
    const commonSelectedOptions = Array.from(commonSelect.selectedOptions);
    const day = parseInt(dayInput.value, 10) || 1;
    const month = parseInt(monthInput.value, 10) || 1;

    // Grade is initialized to 0 (sentinel) and set later via updateEventGradeByCarousel
    return new LitEvent(
        eventKey,
        eventName,
        colorSelectedOptions.map(({ value }) => value),
        0,
        commonSelectedOptions.map(({ value }) => value),
        day,
        month
    );
};

/**
 * Takes a string in snake_case and returns it in camelCase.
 * @param {string} str
 * @return {string}
 */
//const snakeCaseToCamelCase = (str) => str.replace(/([-_][a-z])/g, g => g[1].toUpperCase());

FormControls.jsLocale = jsLocale;
FormControls.weekdayFormatter = new Intl.DateTimeFormat(jsLocale, { weekday: "long" });
FormControls.index = LitCalMetadata;

const TranslationData = new Map();
const EventsCollection = new Map();
EventsCollection.set(EventsUrl, new Map());
EventsCollection.get(EventsUrl).set(LOCALE, LiturgicalEventCollection.map(el => LiturgicalEvent.fromObject(el)));
const EventsCollectionKeys = new Map();
EventsCollectionKeys.set(EventsUrl, LiturgicalEventCollection.map(el => el.event_key));

const initialHeaders = new Headers({
    'Accept': 'application/json'
});

/**
 * Authentication Helper Functions
 */

/**
 * Show login modal and execute callback after successful authentication
 *
 * Note: This is a fallback implementation. The canonical showLoginModal()
 * is defined in login-modal.php which properly handles the callback.
 * This fallback only runs if login-modal.php hasn't loaded yet.
 *
 * @param {Function} callback - Function to execute after successful login
 */
function showLoginModal(callback) {
    const modalEl = document.getElementById('loginModal');
    if (!modalEl) {
        console.error('Login modal element #loginModal not found');
        toastr.error('Login functionality is not available. Please reload the page.', 'Configuration Error');
        return;
    }

    // Check if login modal is properly wired up (login-modal.php loaded)
    const loginSubmitBtn = document.getElementById('loginSubmit');
    const loginForm = document.getElementById('loginForm');
    if (!loginSubmitBtn || !loginForm) {
        console.error('Login modal is present but not properly configured (missing form elements)');
        toastr.error('Login functionality is not properly configured. Please reload the page.', 'Configuration Error');
        return;
    }

    // Store callback globally so login-modal.php's handleLogin can invoke it after successful login.
    // The login-modal.php checks its local loginSuccessCallback first (set via setLoginSuccessCallback()),
    // then falls back to window.postLoginCallback. Since this fallback showLoginModal doesn't call
    // setLoginSuccessCallback(), we use window.postLoginCallback which login-modal.php reads.
    if (typeof callback === 'function') {
        window.postLoginCallback = callback;
    }

    // Bootstrap ignores show() while the modal is still fading out (after a sign-in, say, whose
    // resumed write was refused again): the prompt would never appear, and the callback would wait
    // for an unrelated sign-in. login-modal.php marks a hide in progress; show once it has ended.
    const show = () => (bootstrap.Modal.getInstance(modalEl) ?? new bootstrap.Modal(modalEl)).show();
    if (modalEl.dataset.hiding === 'true') {
        modalEl.addEventListener('hidden.bs.modal', show, { once: true });
    } else {
        show();
    }
}

/**
 * Maximum number of auth retry attempts before giving up
 * Prevents infinite recursion if server consistently returns 401
 */
const MAX_AUTH_RETRIES = 2;

/**
 * Track retry counts per callback to prevent infinite recursion
 * Uses WeakMap to allow garbage collection of callback functions
 */
const authRetryCounters = new WeakMap();

/**
 * Handle authentication errors from API responses
 * Attempts to refresh token on 401, or prompts for login
 * Caps retries to prevent infinite recursion on persistent 401s
 *
 * @param {Response} response - Fetch API response object
 * @param {Function} retryRequest - Low-level function to retry the HTTP request (returns Promise<Response>)
 * @param {Function} fullFlowCallback - Full flow function to run after interactive login
 * @returns {Promise<Response>} Original response or retried response
 * @throws {Error} When authentication fails or user lacks permission
 */
async function handleAuthError(response, retryRequest, fullFlowCallback) {
    if (response.status === 401) {
        // Check retry count to prevent infinite recursion
        const retryCount = authRetryCounters.get(retryRequest) || 0;
        if (retryCount >= MAX_AUTH_RETRIES) {
            authRetryCounters.delete(retryRequest);
            toastr.error('Authentication failed after multiple attempts. Please try logging in again.', 'Authentication Error');
            // Show login modal with full flow callback for re-authentication
            showLoginModal(fullFlowCallback);
            throw new Error('Authentication failed after maximum retries');
        }

        // Token expired, try to refresh
        authRetryCounters.set(retryRequest, retryCount + 1);
        try {
            await Auth.refreshToken();
        } catch (error) {
            // Refresh failed, prompt for login with full flow callback
            authRetryCounters.delete(retryRequest);
            console.error('Token refresh failed:', error.message);
            showLoginModal(fullFlowCallback);
            throw new Error('Authentication required', { cause: error });
        }
        // Retry just the HTTP request (not the full flow) to get a fresh Response. A retry that
        // fails is reported as itself, not as a sign-in to redo: it may have reached the API, and
        // signing in again would send the write a third time without anyone checking its outcome.
        let retriedResponse;
        try {
            retriedResponse = await retryRequest();
        } finally {
            authRetryCounters.delete(retryRequest);
        }
        // Refused again after a refresh: nothing was applied, so signing in and resending is safe.
        if (retriedResponse.status === 401) {
            showLoginModal(fullFlowCallback);
            throw new Error('Authentication required');
        }
        return retriedResponse;
    } else if (response.status === 403) {
        toastr.error('You do not have permission to perform this action', 'Permission Denied');
        throw new Error('You do not have permission to perform this action');
    }
    return response;
}

/**
 * Check if user is authenticated before performing an action
 * Shows login modal if not authenticated
 *
 * @param {Function} callback - Function to execute after successful authentication
 * @returns {boolean} True if authenticated, false if login modal shown
 */
function requireAuth(callback) {
    if (typeof Auth === 'undefined') {
        console.error('Auth module not loaded; blocking protected action.');
        toastr.error('Authentication module is not available. Please reload the page.', 'Error');
        return false;
    }
    if (!Auth.isAuthenticated()) {
        showLoginModal(callback);
        return false;
    }
    return true;
}

/**
 * Authenticated Request Helper
 *
 * Makes an authenticated HTTP request using HttpOnly cookies.
 * This helper abstracts the common pattern of:
 * - Cloning base headers to avoid mutation
 * - Including credentials for cookie-based authentication
 * - Making the fetch request
 *
 * Note: The API uses HttpOnly cookies with SameSite protection for CSRF defense,
 * so explicit CSRF tokens are not needed. Authentication is handled automatically
 * via cookies set by the /auth/login endpoint.
 *
 * Use this for DELETE, PUT, PATCH, POST requests that require authentication.
 * Pair with handleAuthError for automatic retry on 401/403.
 *
 * @param {string} method - HTTP method (GET, POST, PUT, PATCH, DELETE)
 * @param {string} url - Request URL
 * @param {Object} options - Optional fetch options
 * @param {*} options.body - Request body (will be JSON stringified if object)
 * @param {Headers} options.headers - Base headers to clone and extend
 * @returns {Promise<Response>} Fetch response promise
 *
 * @example
 * const baseHeaders = new Headers({ 'Accept': 'application/json' });
 * const response = await makeAuthenticatedRequest('DELETE', API.path, { headers: baseHeaders });
 *
 * @example
 * const response = await makeAuthenticatedRequest('POST', API.path, {
 *   body: { data: 'value' },
 *   headers: new Headers({ 'Content-Type': 'application/json' })
 * });
 */
const makeAuthenticatedRequest = async (method, url, options = {}) => {
    const { body, headers = new Headers() } = options;

    // Clone headers to avoid mutation of the base headers
    const requestHeaders = new Headers(headers);

    // Build fetch options with credentials for cookie-based auth
    const fetchOptions = {
        method,
        headers: requestHeaders,
        credentials: 'include' // Include HttpOnly cookies for authentication
    };

    // Add body if provided (JSON-only - fail fast for unsupported types)
    if (body !== undefined && body !== null) {
        if (body instanceof FormData || body instanceof URLSearchParams || body instanceof Blob) {
            throw new Error('makeAuthenticatedRequest: pass pre-built Request for non-JSON bodies');
        }
        fetchOptions.body = typeof body === 'string' ? body : JSON.stringify(body);
    }

    return fetch(new Request(url, fetchOptions));
};

const missalsRequest = new Request(withClientKey(`${MissalsUrl}?include_empty=true`), {
    method: 'GET',
    headers: initialHeaders
});

// Only useful for Diocesan Calendar definitions
const tzdataRequest = new Request('https://raw.githubusercontent.com/vvo/tzdb/refs/heads/main/raw-time-zones.json', {
    method: 'GET',
    headers: initialHeaders
});

// Useful to determine the most probable locale for any given nation
const cldrDataRequest = new Request('https://raw.githubusercontent.com/unicode-org/cldr-json/refs/heads/main/cldr-json/cldr-core/supplemental/territoryInfo.json', {
    method: 'GET',
    headers: initialHeaders
});

const urlParams = new URLSearchParams(window.location.search);
const choice = urlParams.get('choice');

// Without a `choice` the page is the particular calendars navigator (#66,
// particularCalendarsNavigator.js), which has none of the forms these fetches feed.
const fetchRequests = choice ? [fetch(missalsRequest)] : [];

if (choice === 'diocesan') {
    fetchRequests.push(fetch(tzdataRequest));
}
else if (choice === 'national') {
    fetchRequests.push(fetch(cldrDataRequest));
}

let CalendarData = { litcal: [], i18n: {} };
let MissalsIndex = null;
let tzdata;
let cldrData;

Promise.all(fetchRequests).then(responses => {
    return Promise.all(responses.map((response) => {
        if (response.ok) {
            return response.json();
        }
        else {
            throw new Error(response.status + ': ' + response.text);
        }
    }));
}).then(data => {
    if (data[0]?.hasOwnProperty('litcal_missals')) {
        console.log('retrieved /missals metadata:');
        console.log(data[0]);
        MissalsIndex = data[0].litcal_missals;
        FormControls.missals = data[0].litcal_missals;
        const publishedRomanMissalsStr = MissalsIndex.map(({missal_id, name}) => !missal_id.startsWith('EDITIO_TYPICA_') ? `<option class="list-group-item" value="${missal_id}">${name}</option>` : null).join('')
        document.querySelector('#languageEditionRomanMissalList').insertAdjacentHTML('beforeend', publishedRomanMissalsStr);
        toastr["success"]('Successfully retrieved data from /missals path', Messages['Success']);
    }
    if (choice === 'diocesan' && data[1]) {
        console.log('retrieved time zone data:');
        console.log(data[1]);
        tzdata = data[1];
        const timezonesOptions = tzdata.map(tz => `<option value="${tz.name}" title="${tz.alternativeName} (${tz.mainCities.join(' - ')})">${tz.name} (${tz.abbreviation})</option>`);
        document.querySelector('#diocesanCalendarTimezone').innerHTML = timezonesOptions.length ? timezonesOptions.join('') : '<option value=""></option>';
        toastr["success"]('Successfully retrieved time zone data', Messages['Success']);
    }
    else if (choice === 'national' && data[1]) {
        console.log('retrieved CLDR data:');
        console.log(data[1]);
        cldrData = data[1];
        toastr["success"]('Successfully retrieved CLDR data', Messages['Success']);
    }
}).catch(error => {
    console.error(error);
    toastr["error"](error, Messages['Error']);
}).finally(() => {
    document.querySelector('#overlay').classList.add('hidden');
}).then(whenDomReady).then(() => openDeepLink(window.location.search));

/**
 * Particular calendars navigator deep links (#66): `?choice=…&calendar=…[&locale=…][&rite=…]`
 * (see `actionUrl()` in particularCalendarsTree.js). Each opens the calendar by filling the form's
 * own controls and dispatching the `change` a user edit dispatches, so the forms' existing
 * handlers do the loading.
 */

/**
 * Resolves once DOMContentLoaded has run (and with it domContentLoadedCallback's multiselects).
 * @returns {Promise<void>}
 */
function whenDomReady() {
    if (document.readyState !== 'loading') return Promise.resolve();
    return new Promise((resolve) => document.addEventListener('DOMContentLoaded', () => resolve(), { once: true }));
}

/**
 * Sets a control's value and dispatches the bubbling `change` the document-level handlers listen for.
 * @param {HTMLInputElement|HTMLSelectElement} control
 * @param {string} value
 */
function setValueAsUser(control, value) {
    control.value = value;
    control.dispatchEvent(new Event('change', { bubbles: true }));
}

/**
 * @param {string} listId - A `<datalist>` or `<select>` id
 * @param {(value: string) => boolean} matches
 * @returns {boolean} Whether any of its options' values matches
 */
function offersOption(listId, matches) {
    return Array.from(document.querySelectorAll(`#${listId} > option`)).some((option) => matches(option.value));
}

/**
 * An existing region loads one locale at a time, so a link without a locale (see
 * widerRegionOpeningLocale()) opens one; a prospective region opens by its bare id.
 * @param {{calendar: string, locale: string|null}} link
 * @returns {boolean} False when the region is neither an existing nor a prospective one, or
 *   does not offer the link's locale
 */
function openWiderRegionDeepLink({ calendar, locale }) {
    const id = normalizeWiderRegionKey(calendar);
    if (!offersOption('WiderRegionsList', (value) => value.split(' - ')[0] === id)) return false;
    if (locale && !offersOption('WiderRegionsList', (value) => value === `${id} - ${locale}`)) return false;
    const openingLocale = locale ?? widerRegionOpeningLocale(id, LitCalMetadata, Messages.LOCALE_WITH_REGION);
    setValueAsUser(document.querySelector('#widerRegionCalendarName'), openingLocale ? `${id} - ${openingLocale}` : id);
    return true;
}

/**
 * @param {{calendar: string}} link
 * @returns {boolean} False when the nation is not one the national form offers
 */
function openNationalDeepLink({ calendar }) {
    const nation = calendar.toUpperCase();
    if (!offersOption('nationalCalendarsList', (value) => value === nation)) return false;
    setValueAsUser(document.querySelector('#nationalCalendarName'), nation);
    return true;
}

/**
 * The display name of a nation, by its ISO 3166-1 code, in the UI language.
 * @param {string} nation - e.g. `CH`
 * @returns {string} the name, or the code when `Intl` has none
 */
function nationLabel(nation) {
    try {
        return new Intl.DisplayNames([jsLocale], { type: 'region' }).of(nation) ?? nation;
    } catch {
        return nation;
    }
}

/**
 * Adds the nation to #diocesanCalendarNationalDependency unless it is there already: it lists the
 * nations with a national calendar, and an Ambrosian diocese's nation may have none.
 * @param {string} nation - ISO 3166-1 code
 */
function offerDiocesanNation(nation) {
    if (offersOption('diocesanCalendarNationalDependency', (value) => value === nation)) return;
    const option = new Option(nationLabel(nation), nation);
    // Withdrawn once the form is released (withdrawAmbrosianNations): no Roman diocese may be started in it.
    option.dataset.ambrosianOnly = 'true';
    document.querySelector('#diocesanCalendarNationalDependency').append(option);
}

/**
 * Removes the nations offerDiocesanNation added, but for the one selected: a released form
 * offers again only the nations with a national calendar.
 */
function withdrawAmbrosianNations() {
    const select = document.querySelector('#diocesanCalendarNationalDependency');
    select.querySelectorAll(':scope > option[data-ambrosian-only]').forEach((option) => {
        if (option.value !== select.value) option.remove();
    });
}

/**
 * Whether a `/calendars` diocesan entry is the calendar of `id` in `rite`. A diocese can have a
 * calendar in each rite under the same id (Bergamo, Novara and Lugano are mostly Roman); an entry
 * without `rite` is of the Roman rite.
 * @param {{calendar_id: string, rite?: string}} entry
 * @param {string} id
 * @param {string} rite
 * @returns {boolean}
 */
const sameDiocesanCalendar = (entry, id, rite) => entry.calendar_id === id && (entry.rite ?? ROMAN_RITE) === rite;

/**
 * The metadata's entry for the calendar of diocese `id` in `rite`.
 * @param {string} id
 * @param {string} rite
 * @returns {Object|undefined}
 */
const findDiocesanCalendar = (id, rite) => LitCalMetadata.diocesan_calendars.find((entry) => sameDiocesanCalendar(entry, id, rite));

/**
 * Removes the calendar of diocese `id` in `rite` from the metadata. The id leaves
 * diocesan_calendars_keys only when no calendar of another rite still has it.
 * @param {string} id
 * @param {string} rite
 */
const forgetDiocesanCalendarMetadata = (id, rite) => {
    LitCalMetadata.diocesan_calendars = LitCalMetadata.diocesan_calendars.filter((entry) => !sameDiocesanCalendar(entry, id, rite));
    if (!LitCalMetadata.diocesan_calendars.some((entry) => entry.calendar_id === id)) {
        LitCalMetadata.diocesan_calendars_keys = LitCalMetadata.diocesan_calendars_keys.filter((key) => key !== id);
    }
};

/**
 * The #DiocesesList option of a diocese, added under `name` if the list has none for its id.
 * @param {string} calendar - the diocese id, the options' data-value
 * @param {string} name
 * @returns {HTMLOptionElement}
 */
function dioceseOptionFor(calendar, name) {
    const list = document.querySelector('#DiocesesList');
    const found = Array.from(list.querySelectorAll(':scope > option')).find((option) => option.dataset.value === calendar);
    if (found) return found;
    const option = new Option('', name);
    option.dataset.value = calendar;
    list.append(option);
    return option;
}

/**
 * Makes the diocesan form offer the colour palette of `rite`: the rows built from now on, and,
 * when the palette changes, the options of every colour select already in the carousel, which
 * keeps those of its selected colours the palette holds. Run before a load fills the rows, which
 * select colours by value.
 * @param {string} rite - the rite's path segment
 */
function applyDiocesanPalette(rite) {
    const before = FormControls.palette;
    FormControls.setRite(rite);
    if (FormControls.palette === before) return;
    document.querySelectorAll('#carouselExampleIndicators .litEventColor').forEach((select) => {
        const selected = Array.from(select.selectedOptions, ({ value }) => value);
        select.innerHTML = FormControls.generateColorOptionsHtml(selected);
        $(select).multiselect('rebuild');
    });
}

/**
 * Locks the nation and the diocese of an Ambrosian diocese, which the form opens only from its
 * deep link, and shows its rite beside them and offers its colour palette; unlocked, the nation
 * is free again, the rite hidden, the Roman palette back, and a nation added for the diocese
 * withdrawn unless it is still selected.
 * @param {boolean} locked
 */
function lockAmbrosianDiocese(locked) {
    applyDiocesanPalette(locked ? AMBROSIAN_RITE : ROMAN_RITE);
    document.querySelector('#diocesanCalendarNationalDependency').disabled = locked;
    if (locked) {
        document.querySelector('#diocesanCalendarDioceseName').disabled = true;
    }
    const badge = document.querySelector('#diocesanCalendarRiteBadge');
    if (badge) badge.hidden = !locked;
    if (!locked) withdrawAmbrosianNations();
}

/**
 * Opens an Ambrosian diocese, which the metadata must list as one. The rite has no national tier,
 * so its nation (Switzerland for Lugano) may have no national calendar, and the diocese may be in
 * no nation's list of dioceses: both are added for the occasion. The nation and the diocese are
 * then selected as a user would, and locked.
 * @param {string} calendar - the diocese id
 * @returns {boolean} False when the metadata lists no Ambrosian calendar of that id
 */
function openAmbrosianDiocesanDeepLink(calendar) {
    const existing = findDiocesanCalendar(calendar, AMBROSIAN_RITE);
    if (!existing?.nation) return false;
    const nation = String(existing.nation).toUpperCase();
    offerDiocesanNation(nation);
    // The nation's `change` resets the form (API.clear() included) and rebuilds #DiocesesList.
    setValueAsUser(document.querySelector('#diocesanCalendarNationalDependency'), nation);
    API.rite = AMBROSIAN_RITE;
    (existing.locales ?? []).forEach((locale) => CalendarOwnLocales.add(locale));
    const option = dioceseOptionFor(calendar, existing.diocese ?? existing.diocese_name ?? calendar);
    setValueAsUser(document.querySelector('#diocesanCalendarDioceseName'), option.value);
    lockAmbrosianDiocese(true);
    return true;
}

/**
 * Selects a Roman-rite diocese's nation, then the diocese, as a user would. The form reads and
 * writes `/data/diocese/{id}`, the Roman rite's path.
 * @param {{calendar: string, rite: string}} link
 * @returns {boolean} False for a diocese the form cannot open: not of the Roman rite (by the link
 *   or by its existing calendar), unknown to both the metadata and the world's dioceses, or of a
 *   nation with no national calendar
 */
function openRomanDiocesanDeepLink({ calendar, rite }) {
    if (rite !== ROMAN_RITE) return false;
    // An id the metadata lists only as another rite's calendar is not a Roman diocese to open.
    if (!findDiocesanCalendar(calendar, ROMAN_RITE)
        && LitCalMetadata.diocesan_calendars.some((entry) => entry.calendar_id === calendar)) return false;
    const worldDioceses = diocesesByNation({ catholic_dioceses_latin_rite: DiocesesList });
    const nation = dioceseNation(calendar, LitCalMetadata, worldDioceses);
    if (nation === null
        || !offersOption('diocesanCalendarNationalDependency', (value) => value === nation)
        || !nationDioceses(nation, worldDioceses).some((diocese) => diocese.id === calendar)) {
        return false;
    }
    setValueAsUser(document.querySelector('#diocesanCalendarNationalDependency'), nation);
    // The nation's `change` rebuilt #DiocesesList; its options carry the id in data-value.
    const option = Array.from(document.querySelectorAll('#DiocesesList > option'))
        .find((candidate) => candidate.dataset.value === calendar);
    if (!option) return false;
    setValueAsUser(document.querySelector('#diocesanCalendarDioceseName'), option.value);
    return true;
}

/**
 * Opens the diocese a deep link names, by its rite.
 * @param {{calendar: string, rite: string}} link
 * @returns {boolean} False for a diocese the form cannot open
 */
function openDiocesanDeepLink(link) {
    return link.rite === AMBROSIAN_RITE ? openAmbrosianDiocesanDeepLink(link.calendar) : openRomanDiocesanDeepLink(link);
}

/**
 * Opens the calendar a deep link names, or says it cannot. A form page without `calendar`,
 * `locale` or `rite` in its query string is not a deep link and is left alone.
 * @param {string} search - `location.search`
 * @returns {void}
 */
function openDeepLink(search) {
    const params = new URLSearchParams(search);
    if (!['calendar', 'locale', 'rite'].some((key) => params.has(key))) return;

    const link = parseDeepLink(search);
    const openers = {
        widerRegion: openWiderRegionDeepLink,
        national: openNationalDeepLink,
        diocesan: openDiocesanDeepLink,
    };
    const opened = link !== null && link.choice === choice && openers[link.choice](link);
    if (!opened) {
        toastr["error"](Messages['Calendar not found'], Messages['Error']);
        document.querySelector('#overlay').classList.add('hidden');
    }
}

/**
 * Renders the `#particularCalendarsBreadcrumb` nav from `breadcrumbSegments()`'s output (#66
 * Part 5): a Bootstrap `<ol class="breadcrumb">`, real `<a>` elements for every segment but the
 * last, which is plain text with `aria-current="page"`. Built with createElement/textContent,
 * since segment labels come from calendar data. An empty list (no calendar loaded, or the hub
 * itself) leaves the nav empty.
 * @param {import('./particularCalendarsTree.js').BreadcrumbSegment[]} segments
 * @returns {void}
 */
function renderBreadcrumb(segments) {
    const nav = document.querySelector('#particularCalendarsBreadcrumb');
    if (!nav) return;

    const list = document.createElement('ol');
    list.className = 'breadcrumb';
    segments.forEach((segment) => {
        const item = document.createElement('li');
        item.className = 'breadcrumb-item';
        if (segment.href === null) {
            item.classList.add('active');
            item.setAttribute('aria-current', 'page');
            item.textContent = segment.label;
        } else {
            const link = document.createElement('a');
            link.href = segment.href;
            link.textContent = segment.label;
            item.append(link);
        }
        list.append(item);
    });
    nav.replaceChildren(...(segments.length > 0 ? [list] : []));
}

/**
 * Rebuilds the breadcrumb above the current form for the calendar it just loaded (or is about
 * to create). Called from the same handlers that set `API.key` (#66 Part 5): the shared
 * region/national name-change handler, and the diocesan name-change handler. `breadcrumbSegments()`
 * returns English placeholder labels for the hub and, on an Ambrosian diocese, the rite segment
 * (the same convention the navigator's group labels use); this localizes them via `Messages`
 * before rendering.
 * @param {string} calendarKey - `API.key`; a falsy value clears the breadcrumb
 * @param {string} [rite] - `roman` (default) or `ambrosian`; diocesan only
 * @returns {void}
 */
function updateBreadcrumb(calendarKey, rite = ROMAN_RITE) {
    if (!calendarKey) {
        renderBreadcrumb([]);
        return;
    }
    const worldDioceses = choice === 'diocesan'
        ? diocesesByNation({ catholic_dioceses_latin_rite: DiocesesList })
        : undefined;
    const segments = breadcrumbSegments({
        choice,
        calendar: calendarKey,
        rite,
        metadata: LitCalMetadata,
        uiLocale: Messages.LOCALE_WITH_REGION,
        worldDioceses,
    });
    segments[0].label = Messages['Breadcrumb - Particular Calendars'] ?? segments[0].label;
    if (choice === 'diocesan' && rite === AMBROSIAN_RITE && segments.length === 3) {
        segments[1].label = Messages['Navigator - ambrosian'] ?? segments[1].label;
    }
    renderBreadcrumb(segments);
}

/**
 * Build the RegionalData API path from the current category and key.
 * The path is based on category and key, regardless of method
 * (PUT creation also targets a per-item URL: /{category}/{key}).
 * @param {string} category - the calendar category, or '' when not yet set
 * @param {string} key - the calendar key, or '' when not yet set
 * @param {string} rite - the rite; the segment is added only when it is not Roman, so Roman paths are unchanged
 * @returns {string} `${RegionalDataUrl}[/{rite}]/{category}/{key}`, `${RegionalDataUrl}[/{rite}]/{category}`, or `${RegionalDataUrl}`
 */
const buildRegionalDataPath = (category = '', key = '', rite = ROMAN_RITE) => {
    const base = rite === ROMAN_RITE ? `${RegionalDataUrl}` : `${RegionalDataUrl}/${rite}`;
    if (category !== '' && key !== '') {
        return `${base}/${category}/${key}`;
    }
    if (category !== '') {
        return `${base}/${category}`;
    }
    return `${RegionalDataUrl}`;
};

/**
 * Derives the RegionalData path from a proxied API object's current fields.
 * @param {Object} target - the proxied API object
 * @returns {string} the path
 */
const derivePath = target => buildRegionalDataPath(target['category'] ?? '', target['key'] ?? '', target['rite'] ?? ROMAN_RITE);

/**
 * Returned by a property sanitizer of the proxied API object to reject the assignment.
 * @type {symbol}
 */
const REJECTED = Symbol('rejected');

/**
 * Sanitizes a wider region key: splits off a ` - {locale}` suffix into the target's locale,
 * and maps a legacy name to its id.
 * @param {Object} target - the proxied API object
 * @param {string} value - the escaped key
 * @returns {string|symbol} the key to store, or REJECTED
 */
const sanitizeWiderRegionKey = (target, value) => {
    if (value.includes(' - ')) {
        ([value, target['locale']] = value.split(' - '));
    }
    // A legacy name (`Europe`, `Middle East`) opens its id, as the API maps it (#1018).
    value = normalizeWiderRegionKey(value);
    // Since API #1007 any id of the right shape (#1018) can be a wider region;
    // whether it exists is a runtime check (wider_regions_keys).
    if (false === isValidWiderRegionId(value)) {
        console.error(`property 'key=${value}' of this object is not a valid wider region id: one or more lowercase words (a-z) joined by hyphens`);
        return REJECTED;
    }
    if (false === LitCalMetadata.wider_regions_keys.includes(value)) {
        console.warn(`property 'key=${value}' of this object is not yet defined, defined values are: ${LitCalMetadata.wider_regions_keys.join(', ')}`);
        target['method'] = 'PUT';
    }
    return value;
};

/**
 * Sanitizes a national calendar key, which must be a nation with Catholic dioceses.
 * @param {Object} target - the proxied API object
 * @param {string} value - the escaped key
 * @returns {string|symbol} the key to store, or REJECTED
 */
const sanitizeNationKey = (target, value) => {
    if (false === Object.keys(CountriesWithCatholicDioceses).includes(value)) {
        console.error(`property 'key=${value}' of this object is not a valid value, possible values are: ${Object.keys(CountriesWithCatholicDioceses).join(', ')}`);
        return REJECTED;
    }
    if (false === LitCalMetadata.national_calendars_keys.includes(value)) {
        console.warn(`property 'key=${value}' of this object is not yet defined, defined values are: ${LitCalMetadata.national_calendars_keys.join(', ')}`);
        target['method'] = 'PUT';
    }
    return value;
};

/**
 * Sanitizes a diocesan calendar key: any key is accepted, a new one creates a calendar.
 * @param {Object} target - the proxied API object
 * @param {string} value - the escaped key
 * @returns {string} the key to store
 */
const sanitizeDioceseKey = (target, value) => {
    if (false === LitCalMetadata.diocesan_calendars_keys.includes(value)) {
        console.warn(`property 'key=${value}' is not yet defined, defined values are: ${LitCalMetadata.diocesan_calendars_keys.join(', ')}; no worries, let's go ahead and create it! We just have to make sure that API.method is set to 'PUT', currently it is set to '${target['method']}'`);
    } else {
        console.info(`property 'key=${value}' seems to be defined, defined values are: ${LitCalMetadata.diocesan_calendars_keys.join(', ')}`);
    }
    return value;
};

/**
 * The key sanitizer for each calendar category.
 * @type {Map<string, function(Object, string): (string|symbol)>}
 */
const keySanitizers = new Map([
    ['widerregion', sanitizeWiderRegionKey],
    ['nation', sanitizeNationKey],
    ['diocese', sanitizeDioceseKey]
]);

/**
 * Sanitizes the key of the proxied API object according to its category, and derives the path from it.
 * @param {Object} target - the proxied API object
 * @param {string} value - the escaped key
 * @returns {string|symbol} the key to store, or REJECTED
 */
const sanitizeApiKey = (target, value) => {
    const sanitizeKey = keySanitizers.get(target['category']);
    if (sanitizeKey === undefined) {
        console.error(`property 'category=${target['category']}' of this object is not a valid value, possible values are: 'widerregion', 'nation' or 'diocese'`);
        return REJECTED;
    }
    value = sanitizeKey(target, value);
    if (value === REJECTED) {
        return REJECTED;
    }

    // only derive the path once a category has been set (a bare key has no URL shape)
    if (( target['category'] ?? '' ) !== '') {
        target['path'] = buildRegionalDataPath(target['category'], value, target['rite'] ?? ROMAN_RITE);
    }
    return value;
};

/**
 * Sanitizes the category of the proxied API object, and derives the path from it.
 * @param {Object} target - the proxied API object
 * @param {string} value - the escaped category
 * @returns {string|symbol} the category to store, or REJECTED
 */
const sanitizeApiCategory = (target, value) => {
    if (false === ['widerregion', 'nation', 'diocese'].includes(value)) {
        console.error(`property 'category' of this object must be one of the values 'widerregion', 'nation', or 'diocese'`);
        return REJECTED;
    }
    target['path'] = buildRegionalDataPath(value, target['key'] ?? '', target['rite'] ?? ROMAN_RITE);
    return value;
};

/**
 * Sanitizes the locale of the proxied API object, which must be an available locale or one of
 * the open Ambrosian calendar's own (CalendarOwnLocales).
 * @param {Object} target - the proxied API object
 * @param {string} value - the escaped locale
 * @returns {string|symbol} the locale to store, or REJECTED
 */
const sanitizeApiLocale = (target, value) => {
    if (CalendarOwnLocales.has(value)) {
        return value;
    }
    if (false === Object.keys(AvailableLocales).includes(value) && false === Object.keys(AvailableLocalesWithRegion).includes(value)) {
        console.error(`property 'locale=${value}' of this object is not a valid value, possible values are: ${Object.keys(AvailableLocales).join(', ')}, ${Object.keys(AvailableLocalesWithRegion).join(', ')}`);
        return REJECTED;
    }
    return value;
};

/**
 * Sanitizes the HTTP method of the proxied API object, and derives the path again.
 * @param {Object} target - the proxied API object
 * @param {string} value - the escaped method
 * @returns {string|symbol} the method to store, or REJECTED
 */
const sanitizeApiMethod = (target, value) => {
    if (false === ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(value)) {
        console.error(`property 'method=${value}' of this object is not a valid value, possible values are: 'GET', 'POST', 'PUT', 'PATCH', 'DELETE'`);
        return REJECTED;
    }
    target['path'] = derivePath(target);
    return value;
};

/**
 * Sanitizes the rite of the proxied API object, and derives the path again.
 * @param {Object} target - the proxied API object
 * @param {string} value - the escaped rite
 * @returns {string|symbol} the rite to store, or REJECTED
 */
const sanitizeApiRite = (target, value) => {
    if (false === [ROMAN_RITE, AMBROSIAN_RITE].includes(value)) {
        console.error(`property 'rite=${value}' of this object is not a valid value, possible values are: '${ROMAN_RITE}', '${AMBROSIAN_RITE}'`);
        return REJECTED;
    }
    target['path'] = buildRegionalDataPath(target['category'] ?? '', target['key'] ?? '', value);
    return value;
};

/**
 * The sanitizer for each property of the proxied API object. The path is never taken
 * as given: it is always derived from the category and the key.
 * @type {Map<string, function(Object, string): (string|symbol)>}
 */
const apiPropertySanitizers = new Map([
    ['path', derivePath],
    ['category', sanitizeApiCategory],
    ['rite', sanitizeApiRite],
    ['key', sanitizeApiKey],
    ['locale', sanitizeApiLocale],
    ['method', sanitizeApiMethod]
]);

/**
 * Proxy sanitizer for the proxied API object. Sanitizes the values assigned to properties of the proxied API object.
 * @type {Proxy}
 * @prop {function} get - the getter for the proxy
 * @prop {function} set - the setter for the proxy
 * @prop {string} prop - the name of the property being accessed or modified
 * @prop {string} value - the value to be assigned to the property
 * @prop {Object} target - the object being proxied
 */
const sanitizeProxiedAPI = {
    get: (target, prop) => {
        // Provide a clear() method to reset all fields to empty state
        if (prop === 'clear') {
            return () => {
                target.category = '';
                target.key = '';
                target.path = '';
                target.locale = '';
                target.method = '';
                target.rite = ROMAN_RITE;
            };
        }
        return Reflect.get(target, prop);
    },
    set: (target, prop, value) => {
        // all props are strings
        if (typeof value !== 'string') {
            console.warn(`property ${prop} of this object must be of type string`);
            return;
        }
        if (value !== '') {
            value = escapeHtml( value );
        }
        const sanitize = apiPropertySanitizers.get(prop);
        if (sanitize === undefined) {
            console.error('unexpected property ' + prop + ' of type ' + typeof prop + ' on target of type ' + typeof target);
            return;
        }
        value = sanitize(target, value);
        if (value === REJECTED) {
            return;
        }
        return Reflect.set(target, prop, value);
    }
}

/**
 * Proxied API object. This object is used to build the URL for the API to be queried.
 * @typedef {Object} ProxiedAPI
 * @property {string} category - category of API query. Valid values are 'widerregion', 'nation' and 'diocese'.
 * @property {string} key - value of category above. Valid values are ISO 3166-1 Alpha-2 codes for nations and valid diocese codes for dioceses.
 * @property {string} path - URL path for API query. Will be set by the proxy once category and key are set.
 * @property {string} locale - locale in which the API query result will be returned, or the payload will be PUT. Must be a valid locale.
 * @property {string} method - HTTP method for API query. Must be one of the values 'GET', 'POST', 'PUT', 'PATCH', 'DELETE'.
 * @property {string} rite - rite of the calendar: 'roman' (default) or 'ambrosian'. A non-Roman rite adds a path segment.
 */

/**
 * @type {ProxiedAPI}
 */
const API = new Proxy({
    category: '',
    key: '',
    path: '',
    locale: '',
    method: '',
    rite: ROMAN_RITE
}, sanitizeProxiedAPI);

/**
 * The open Ambrosian calendar's own locales (its `metadata.locales`); empty otherwise. They are
 * not filtered by `AvailableLocalesWithRegion`, which lacks `la_VA` (ICU has no such locale).
 * @type {Set<string>}
 */
const CalendarOwnLocales = new Set();

/**
 * @returns {boolean} Whether the form has an Ambrosian diocese open
 */
const isAmbrosianDiocese = () => API.category === 'diocese' && API.rite === AMBROSIAN_RITE;

/**
 * A locale's display name: the one the page lists, else the language and the region as `Intl`
 * names them in the UI language (`la_VA`: "Latin (Vatican City)"), else the locale itself.
 * @param {string} locale - e.g. `it_IT`
 * @returns {string}
 */
const localeLabel = (locale) => {
    if (Object.prototype.hasOwnProperty.call(AvailableLocalesWithRegion, locale)) {
        return AvailableLocalesWithRegion[locale];
    }
    try {
        const [language, region] = locale.split('_');
        const languageName = new Intl.DisplayNames([jsLocale], { type: 'language' }).of(language);
        return region ? `${languageName} (${new Intl.DisplayNames([jsLocale], { type: 'region' }).of(region)})` : languageName;
    } catch {
        return locale;
    }
};

class DataLoader {
    static lastRequestPath = '';
    static lastRequestLocale = '';
    static allLocalesLoaded = {};
}

class EventsLoader {
    static lastRequestPath = '';
    static lastRequestLocale = '';
}


/**
 * Returns a string containing HTML for a Bootstrap input group element with a label
 * and an input text element. The label shows the language of the locale and the
 * input element has a class of litEvent and litEventName_<language code>, where
 * <language code> is the language code of the locale, and a data-locale attribute
 * with the value of the locale.
 *
 * The input element also has a value attribute with the value of the translation
 * of the event key with the given locale, if it exists, or an empty string
 * otherwise.
 *
 * @param {string} path - API.path for the translation data
 * @param {string} locale - API.locale of the translation
 * @param {HTMLElement} el - the `litEventName` input element for which the translationTemplate is created
 * @returns {string} HTML string for the input group element
 */
const translationTemplate = (path, locale, el) => {
    const localeStr = locale.replace(/_/g, '-');
    const localeObj = new Intl.Locale(localeStr);
    const parts = localeStr.split('-');
    const region = parts.length > 1 ? parts[1] : localeObj.region;
    const lang = localeObj.language.toUpperCase();
    const langWithRegion = localeLabel(locale);
    const row = el.closest('.row');
    const eventKeyEl = row.querySelector('.litEventEventKey');
    const eventKey = eventKeyEl ? rowNameKey(row, eventKeyEl.value) : (el.dataset.hasOwnProperty('valuewas') ? el.dataset.valuewas : '');
    // Escaped here, where it becomes markup: names are stored as typed, so a
    // translation containing `"` would otherwise break out of the attribute.
    const value = (TranslationData.has(path) && TranslationData.get(path).has(locale) && TranslationData.get(path).get(locale).hasOwnProperty(eventKey)) ? ` value="${escapeHtml(TranslationData.get(path).get(locale)[eventKey])}"` : '';
    return `<div class="input-group input-group-sm mt-1">
            <label class="input-group-text font-monospace" for="${el.id}_${locale}" title="${langWithRegion}"><span class="noto-color-emoji-regular me-2">${country2flag(region)}</span>${lang}</label>
            <input type="text" class="form-control litEvent litEventName_${lang}" id="${el.id}_${locale}" data-locale="${locale}"${value}>
        </div>`;
}


/**
 * Called when the initial HTML document has been completely loaded and parsed.
 *
 * Adds the event listeners for the Bootstrap carousel element and the multiselect elements
 * in the diocesan calendar definition card.
 *
 * The event listeners enable the carousel to slide between the different steps of the
 * diocesan calendar definition form, and update the 'active' class on the navigation links
 * accordingly. They also enable the multiselect elements to be used for selecting the locales
 * and liturgical colors for the diocesan calendar.
 *
 */
const domContentLoadedCallback = () => {
    const carouselElement = document.querySelector('.carousel');
    if (carouselElement) {
        new bootstrap.Carousel(carouselElement);
        carouselElement.addEventListener('slide.bs.carousel', event => {
            const navLinks = document.querySelectorAll('#diocesanCalendarDefinitionCardLinks li');
            navLinks.forEach(link => link.classList.remove('active'));
            if (event.to === 0) {
                navLinks[0].classList.add('disabled');
                navLinks[navLinks.length - 1].classList.remove('disabled');
            } else if (event.to === 3) {
                navLinks[navLinks.length - 1].classList.add('disabled');
                navLinks[0].classList.remove('disabled');
            } else {
                navLinks[0].classList.remove('disabled');
                navLinks[navLinks.length - 1].classList.remove('disabled');
            }
            const targetLink = document.querySelector(`#diocesanCalendarDefinitionCardLinks li [data-bs-slide-to="${event.to}"]`);
            targetLink.parentElement.classList.add('active');
        });
    }

    $('.calendarLocales').multiselect({
        buttonWidth: '100%',
        buttonClass: 'form-select',
        templates: {
            button: '<button type="button" class="multiselect dropdown-toggle" data-bs-toggle="dropdown"><span class="multiselect-selected-text"></span></button>'
        },
        maxHeight: 200,
        enableCaseInsensitiveFiltering: true,
        /**
         * Called when the user selects a new option in the multiselect element.
         *
         * @param {object} option - the selected option element (as a jQuery element)
         * @param {boolean} checked - whether the option is checked or not
         */
        onChange: (option, checked) => {
            /** @var {HTMLOptionElement} optionElement */
            const optionElement = option[0];
            if (false === checked && document.querySelector('.currentLocalizationChoices').value === optionElement.value) {
                alert('You cannot remove the current localization. In order to remove this locale, you must first switch to a different current localization.');
                option.prop('selected', !checked);
                $('.calendarLocales').multiselect('refresh');
                return;
            }
            /** @var {HTMLSelectElement} selectElement */
            const selectElement = optionElement.closest('select');
            console.log('optionElement:', optionElement, 'checked:', checked, 'selectEl:', selectElement);
            selectElement.dispatchEvent(new CustomEvent('change', {
                bubbles: true,
                cancelable: true
              }));
        }
    });

    $('#nationalCalendarSettingHolydays').multiselect({
        buttonWidth: '100%',
        buttonClass: 'form-select',
        templates: {
            button: '<button type="button" class="multiselect dropdown-toggle" data-bs-toggle="dropdown"><span class="multiselect-selected-text"></span></button>'
        },
        maxHeight: 250
    });
    $('#associatedWiderRegions').multiselect({
        buttonWidth: '100%',
        buttonClass: 'form-select',
        templates: {
            button: '<button type="button" class="multiselect dropdown-toggle" data-bs-toggle="dropdown"><span class="multiselect-selected-text"></span></button>'
        },
        maxHeight: 250
    });
    // Every path that clears the national form resets it, so this is the one place
    // that forgets the stored setting and redraws the multiselect. `reset` fires
    // before the form is actually reset, hence the deferred refresh.
    document.querySelector('#nationalCalendarSettingsForm')?.addEventListener('reset', () => {
        storedHolydaysOfObligation = null;
        storedNationalSettings = null;
        setTimeout(() => {
            $('#nationalCalendarSettingHolydays').multiselect('refresh');
            $('#associatedWiderRegions').multiselect('refresh');
        });
    });

    setCommonMultiselect(null, null);

    $('.litEventColor').multiselect({
        buttonWidth: '100%',
        buttonClass: 'form-select',
        templates: {
            button: '<button type="button" class="multiselect dropdown-toggle" data-bs-toggle="dropdown"><span class="multiselect-selected-text"></span></button>'
        }
    });
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', domContentLoadedCallback);
} else if (document.readyState === 'interactive' || document.readyState === 'complete') {
    domContentLoadedCallback();
}

/**
 * All Calendars interactions
 */

/**
 * Deletes an event from CalendarData by its event key
 *
 * @param {HTMLElement} row - The row element containing the event
 * @param {HTMLInputElement} targetInput - The event name input element
 */
const deleteEventByKey = (row, targetInput) => {
    const oldEventKeyEl = row.querySelector('.litEventEventKey');
    const oldEventKey = oldEventKeyEl
        ? oldEventKeyEl.value
        : (targetInput.dataset.hasOwnProperty('valuewas') ? targetInput.dataset.valuewas : '');
    console.log('Deleting event with key: ' + oldEventKey);
    CalendarData.litcal = CalendarData.litcal.filter(item => item.liturgical_event.event_key !== oldEventKey);
    // Its translations go with it: a name entered in the row again starts with fresh ones, which
    // the save would otherwise read after these.
    if (choice === 'diocesan') {
        targetInput.parentElement.querySelectorAll(`input[id^="${targetInput.id}_"][data-locale]`)
            .forEach(input => input.closest('.input-group').remove());
    }
    if (oldEventKeyEl) {
        oldEventKeyEl.value = '';
    } else {
        targetInput.setAttribute('data-valuewas', '');
    }
    // A name line of the same celebration no longer has its name kept by this row.
    if (choice === 'diocesan') {
        renderDiocesanPropertyRows();
    }
};

/**
 * Checks if the current calendar exists in the API based on choice (national, diocesan, widerRegion)
 *
 * @returns {boolean} True if calendar already exists in the API
 */
const checkCalendarExists = () => {
    switch (choice) {
        case 'national': {
            const currentNation = document.querySelector('#nationalCalendarName').value;
            const exists = LitCalMetadata.national_calendars_keys.includes(currentNation);
            console.log(`National calendar for ${currentNation} already exists: ${exists}`);
            return exists;
        }
        case 'diocesan': {
            const currentDioceseName = document.querySelector('#diocesanCalendarDioceseName').value;
            const currentDioceseOption = findDioceseOption(currentDioceseName);
            const currentDiocese = currentDioceseOption ? currentDioceseOption.dataset.value : null;
            const exists = findDiocesanCalendar(currentDiocese, API.rite) !== undefined;
            console.log(`Diocesan calendar for ${currentDiocese} already exists: ${exists}`);
            return exists;
        }
        case 'widerRegion': {
            // The input may carry a ' - locale' suffix; wider_regions_keys are bare ids.
            const currentWiderRegion = document.querySelector('#widerRegionCalendarName').value.split(' - ')[0];
            const exists = LitCalMetadata.wider_regions_keys.includes(currentWiderRegion);
            console.log(`Wider region calendar for ${currentWiderRegion} already exists: ${exists}`);
            return exists;
        }
        default:
            console.error(`Unexpected choice ${choice}, should be "nation", "diocese" or "widerRegion"`);
            return false;
    }
};

/**
 * Whether a blank dated row's key is refused, with the reason shown: it is a patron celebration,
 * it has property changes, or a saved calendar already has it.
 *
 * @param {string} eventKey - The key the dated row would take
 * @param {HTMLInputElement} targetInput - The event name input element
 * @returns {boolean}
 */
const refusedDatedRowKey = (eventKey, targetInput) => refusePatronEventKey(eventKey, targetInput)
    || refusePropertyEventKey(eventKey, targetInput)
    || refuseRepeatedKeyOnSavedCalendar(eventKey, targetInput);

/**
 * Creates a new liturgical event and adds it to CalendarData
 *
 * @param {HTMLElement} row - The row element containing event inputs
 * @param {HTMLElement} card - The card body element
 * @param {string} newEventKey - The generated event key
 * @param {string} eventName - The event name
 * @param {HTMLInputElement} targetInput - The event name input element
 * @returns {?Object} The entry added to CalendarData.litcal, or null if none was
 */
const createNewLiturgicalEvent = (row, card, newEventKey, eventName, targetInput) => {
    if (refusedDatedRowKey(newEventKey, targetInput)) {
        return null;
    }
    const existingEvent = CalendarData.litcal.find(item => item.liturgical_event.event_key === newEventKey) ?? null;

    if (existingEvent === null) {
        console.log('New event key is unique, creating event');
        const liturgical_event = buildLitEventFromRow(row, newEventKey, eventName);

        const metadata = {
            since_year: parseInt(row.querySelector('.litEventSinceYear').value),
            form_rownum: Array.from(card.querySelectorAll('.row')).indexOf(row)
        };

        if (row.querySelector('.litEventUntilYear').value !== '') {
            metadata.until_year = parseInt(row.querySelector('.litEventUntilYear').value);
        }

        const oldEventKeyEl = row.querySelector('.litEventEventKey');
        if (oldEventKeyEl) {
            oldEventKeyEl.value = newEventKey;
        } else {
            targetInput.setAttribute('data-valuewas', newEventKey);
        }
        targetInput.classList.remove('is-invalid');

        if (document.querySelector('.calendarLocales').selectedOptions.length > 1) {
            const currentLocalization = document.querySelector('.currentLocalizationChoices').value;
            const otherLocalizations = Array.from(document.querySelector('.calendarLocales').selectedOptions)
                .filter(({ value }) => value !== currentLocalization)
                .map(({ value }) => value);
            const otherLocalizationsInputs = otherLocalizations.map(localization => translationTemplate(API.path, localization, targetInput));
            targetInput.insertAdjacentHTML('afterend', otherLocalizationsInputs.join(''));
        }

        const created = { liturgical_event, metadata };
        CalendarData.litcal.push(created);
        console.log('Added new event to CalendarData');
        return created;
    } else {
        return handleEventKeyCollision(existingEvent, row, card, newEventKey, eventName, targetInput);
    }
};

/**
 * Refuses a dated row whose event key is already one of the diocese's patron rows: the two would
 * share one key in `litcal` and one translation key in `i18n`, the patron title overwriting the
 * dated row's name (issue #702). The name input is emptied and marked, as for another collision.
 *
 * @param {string} eventKey - The key the dated row would take
 * @param {HTMLInputElement} targetInput - The event name input element
 * @returns {boolean} True if the key is refused
 */
const refusePatronEventKey = (eventKey, targetInput) => {
    if (!DiocesanPatronState.some(row => row.event_key === eventKey)) {
        return false;
    }
    targetInput.value = '';
    targetInput.classList.add('is-invalid');
    toastr['error'](Messages['Event key is a patron celebration'], Messages['Error']);
    return true;
};

/**
 * Refuses, in a diocesan calendar that already exists, a blank dated row whose event key is
 * already one of its celebrations. Defining a celebration again for later years is offered only
 * while the calendar is created: the form's handlers reach one entry per key, so a second period
 * of a saved calendar would have its edits applied to the first.
 *
 * @param {string} eventKey - The key the dated row would take
 * @param {HTMLInputElement} targetInput - The event name input element
 * @returns {boolean} True if the key is refused
 */
const refuseRepeatedKeyOnSavedCalendar = (eventKey, targetInput) => {
    if (choice !== 'diocesan' || findLitcalEntry(eventKey) === null || !checkCalendarExists()) {
        return false;
    }
    targetInput.value = '';
    targetInput.classList.add('is-invalid');
    toastr['error'](Messages['Event key already in calendar'], Messages['Error']);
    return true;
};

/**
 * Refuses a dated row whose event key already has lines in the property editor: the dated row
 * would define the celebration the `setProperty` rows change, and share their translation key in
 * `i18n`. The name input is emptied and marked, as for a patron celebration.
 *
 * @param {string} eventKey - The key the dated row would take
 * @param {HTMLInputElement} targetInput - The event name input element
 * @returns {boolean} True if the key is refused
 */
const refusePropertyEventKey = (eventKey, targetInput) => {
    if (!diocesanPropertyKeys().has(eventKey)) {
        return false;
    }
    targetInput.value = '';
    targetInput.classList.add('is-invalid');
    toastr['error'](Messages['Event key has property changes'], Messages['Error']);
    return true;
};

/**
 * Handles event key collision when creating a new event
 *
 * @param {Object} existingEvent - The existing event with the same key
 * @param {HTMLElement} row - The row element
 * @param {HTMLElement} card - The card body element
 * @param {string} newEventKey - The event key
 * @param {string} eventName - The event name
 * @param {HTMLInputElement} targetInput - The event name input element
 * @returns {?Object} The entry added for the following years, or null if none was
 */
const handleEventKeyCollision = (existingEvent, row, card, newEventKey, eventName, targetInput) => {
    if (!existingEvent.metadata.hasOwnProperty('until_year')) {
        console.log('Event key collision: key already exists without until_year property');
        targetInput.value = '';
        targetInput.classList.add('is-invalid');
        return null;
    }

    const confirmed = confirm('The same liturgical event name was already defined elsewhere. However an untilYear property was also defined, so perhaps you are wanting to define again for the years following. If this is the case, press OK, otherwise Cancel');
    if (!confirmed) {
        return null;
    }

    const { until_year } = existingEvent.metadata;
    row.querySelector('.litEventSinceYear').value = (until_year + 1);
    row.querySelector('.litEventUntilYear').min = (until_year + 2);

    const oldEventKeyEl = row.querySelector('.litEventEventKey');
    if (oldEventKeyEl) {
        oldEventKeyEl.value = newEventKey;
    } else {
        targetInput.setAttribute('data-valuewas', newEventKey);
    }
    targetInput.classList.remove('is-invalid');

    const liturgical_event = buildLitEventFromRow(row, newEventKey, eventName);
    const metadata = {
        since_year: until_year + 1,
        form_rownum: Array.from(card.querySelectorAll('.row')).indexOf(row)
    };

    const created = { liturgical_event, metadata };
    CalendarData.litcal.push(created);
    console.log('Added event following existing until_year');
    return created;
};

/**
 * Updates an existing event's key and name (diocesan calendars only)
 *
 * @param {string} oldEventKey - The old event key
 * @param {string} newEventKey - The new event key
 * @param {string} eventName - The new event name
 * @param {HTMLElement} row - The row element
 * @param {HTMLInputElement} targetInput - The event name input element
 */
const updateExistingEventKey = (oldEventKey, newEventKey, eventName, row, targetInput) => {
    const litEvent = CalendarData.litcal.find(item => item.liturgical_event.event_key === oldEventKey) ?? null;
    if (litEvent !== null && oldEventKey !== newEventKey) {
        if (refusePatronEventKey(newEventKey, targetInput) || refusePropertyEventKey(newEventKey, targetInput)) {
            // The row keeps the name it had, so the form shows what will be saved.
            targetInput.value = litEvent.liturgical_event.name ?? '';
            targetInput.classList.remove('is-invalid');
            return;
        }
        console.log(`Name change on existing event: <${oldEventKey}> to <${newEventKey}>`);
        litEvent.liturgical_event.event_key = newEventKey;
        litEvent.liturgical_event.name = eventName;

        const oldEventKeyEl = row.querySelector('.litEventEventKey');
        if (oldEventKeyEl) {
            oldEventKeyEl.value = newEventKey;
        } else {
            targetInput.setAttribute('data-valuewas', newEventKey);
        }
        targetInput.classList.remove('is-invalid');
    }
};

/**
 * The first entry of CalendarData.litcal with an event key, or null.
 *
 * @param {string} eventKey
 * @returns {?Object}
 */
const findLitcalEntry = (eventKey) => CalendarData.litcal.find(item => item.liturgical_event.event_key === eventKey) ?? null;

/**
 * Updates event grade based on carousel item (diocesan calendars only)
 *
 * @param {string} eventKey - The event key
 * @param {HTMLElement} carouselItem - The carousel item element
 * @param {?Object} [entry] - The entry to update; by default the first with the key
 */
const updateEventGradeByCarousel = (eventKey, carouselItem, entry = findLitcalEntry(eventKey)) => {
    const litEvent = entry;
    if (litEvent === null) return;

    switch (carouselItem.id) {
        case 'carouselItemSolemnities':
            litEvent.liturgical_event.grade = Rank.SOLEMNITY;
            break;
        case 'carouselItemFeasts':
            litEvent.liturgical_event.grade = Rank.FEAST;
            break;
        case 'carouselItemMemorials':
            litEvent.liturgical_event.grade = Rank.MEMORIAL;
            break;
        case 'carouselItemOptionalMemorials':
            litEvent.liturgical_event.grade = Rank.OPTIONALMEMORIAL;
            break;
    }
};

/**
 * Updates event color based on whether it's a martyr (diocesan calendars only)
 *
 * @param {string} eventName - The event name
 * @param {string} eventKey - The event key
 * @param {HTMLElement} row - The row element
 * @param {?Object} [entry] - The entry to update; by default the first with the key
 */
const updateEventColorForMartyrs = (eventName, eventKey, row, entry = findLitcalEntry(eventKey)) => {
    const litEvent = entry;
    const isMartyr = eventName.match(/(martyr|martir|mártir|märtyr)/i) !== null;
    const color = isMartyr ? 'red' : 'white';

    $(row.querySelector('.litEventColor')).multiselect('deselectAll', false).multiselect('select', color);
    if (litEvent !== null) {
        litEvent.liturgical_event.color = [color];
    }
};

/**
 * Updates an existing calendar event's name (when calendar exists in API)
 *
 * @param {string} eventKey - The event key from data-valuewas
 * @param {string} eventName - The new event name
 */
const updateExistingCalendarEvent = (eventKey, eventName) => {
    if (eventKey === '') {
        console.error('Event key is empty, cannot update');
        return;
    }

    console.log('Updating existing calendar event name, keeping same event_key:', eventKey);
    const existingEntry = CalendarData.litcal.find(item => item.liturgical_event.event_key === eventKey) ?? null;
    if (existingEntry !== null) {
        existingEntry.liturgical_event.name = eventName;
        console.log('CalendarData updated:', CalendarData);
    }
};

/**
 * The event key a dated row holds: its event-key field's, or else its name input's `data-valuewas`;
 * empty for a row no celebration has been entered in yet.
 *
 * @param {HTMLElement} row
 * @param {HTMLInputElement} input - The row's name input
 * @returns {string}
 */
const rowEventKey = (row, input) => {
    const eventKeyEl = row.querySelector('.litEventEventKey');
    return eventKeyEl ? eventKeyEl.value : (input.dataset.valuewas ?? '');
};

/**
 * Gives a diocesan dated row's celebration the grade of its carousel section, and red for a
 * martyr; does nothing in the other forms.
 *
 * @param {HTMLInputElement} input - The row's name input
 * @param {HTMLElement} row
 * @param {string} eventKey
 * @param {string} eventName
 * @param {?Object} [entry] - The row's entry, by default the first with the key; null when none
 *     was created for the row, which then changes nothing
 */
const setDiocesanRowGradeAndColor = (input, row, eventKey, eventName, entry = findLitcalEntry(eventKey)) => {
    if (choice !== 'diocesan' || entry === null) {
        return;
    }
    updateEventGradeByCarousel(eventKey, input.closest('.carousel-item'), entry);
    updateEventColorForMartyrs(eventName, eventKey, row, entry);
};

/**
 * Handles changes to the liturgical event name input field. This function is responsible
 * for managing the creation, updating, or deletion of liturgical events in the CalendarData.
 * It checks if the input value is empty, indicating a potential deletion, or if it's a new
 * or updated event name. Based on the event key and the calendar existence, it updates
 * CalendarData accordingly. The function also handles the assignment of event keys,
 * liturgical_event properties, and localization inputs. Additionally, it manages validation
 * and conflict resolution for event keys, ensuring unique entries in the calendar.
 *
 * @param {Event} ev - The change event triggered by the liturgical event name input field.
 */
const litEventNameChangeHandler = (ev) => {
    const row = ev.target.closest('.row');
    const card = ev.target.closest('.card-body');
    const eventName = ev.target.value;

    // Handle deletion - empty value means delete the event
    if (eventName === '') {
        deleteEventByKey(row, ev.target);
        return;
    }

    // Handle creation or update
    const newEventKey = createEventKey(eventName);
    console.log(`New liturgical event name: ${eventName}, event key: ${newEventKey}`);

    const oldEventKey = rowEventKey(row, ev.target);
    const calendarExists = checkCalendarExists();

    if (oldEventKey === '' && (!calendarExists || choice === 'diocesan')) {
        // A new celebration: in a diocese whose calendar exists, a blank row is added too, or the
        // save would leave it out. Only the entry created for this row takes its section's grade
        // and colour: a refused key leaves the celebration it repeats alone, and a continuation
        // leaves the earlier years as they were.
        const created = createNewLiturgicalEvent(row, card, newEventKey, eventName, ev.target);
        setDiocesanRowGradeAndColor(ev.target, row, newEventKey, eventName, created);
    } else if (!calendarExists) {
        console.log('Calendar does not exist in API, updating event key');
        if (choice === 'diocesan') {
            updateExistingEventKey(oldEventKey, newEventKey, eventName, row, ev.target);
        }
        setDiocesanRowGradeAndColor(ev.target, row, newEventKey, eventName);
    } else if (choice === 'diocesan') {
        // Calendar exists in API - update event name keeping same event_key
        updateExistingCalendarEvent(ev.target.dataset.valuewas, eventName);
    }
}

/**
 * Updates the day of a liturgical event when the day input is changed.
 * If the event's name is not empty and exists in the CalendarData,
 * it modifies the event's liturgical_event day with the new value.
 *
 * @param {Event} ev - The change event triggered by the day input field.
 */
const litEventDayChangeHandler = (ev) => {
    const row = ev.target.closest('.row');
    if (row.querySelector('.litEventName').value !== '') {
        const eventKey = row.querySelector('.litEventName').dataset.valuewas;
        const litEvent = CalendarData.litcal.find(item => item.liturgical_event.event_key === eventKey) ?? null;
        if (litEvent !== null) {
            litEvent.liturgical_event.day = parseInt(ev.target.value);
        }
    }
}

/**
 * Handles changes to the month select element for a liturgical event.
 * Updates the liturgical_event's month property in the CalendarData and adjusts
 * the maximum day value allowed based on the selected month.
 * If the current day value exceeds the maximum allowed for the selected month,
 * it resets the day value to the maximum.
 *
 * @param {Event} ev - The change event triggered by selecting a new month.
 */
const litEventMonthChangeHandler = (ev) => {
    const row = ev.target.closest('.row');
    const selcdMonth = parseInt(ev.target.value);
    if (row.querySelector('.litEventName').value !== '') {
        const eventKey = row.querySelector('.litEventName').dataset.valuewas;
        const litEvent = CalendarData.litcal.find(item => item.liturgical_event.event_key === eventKey) ?? null;
        if (litEvent !== null) {
            litEvent.liturgical_event.month = selcdMonth;
        }
    }
    const dayInput = row.querySelector('.litEventDay');
    dayInput.max = getMonthMaxDay(selcdMonth);
    if (parseInt(dayInput.value) > parseInt(dayInput.max)) {
        dayInput.value = parseInt(dayInput.max);
        // The day saved is the one shown: a shorter month clamps both. Not for a key defined in
        // several periods, whose handlers reach only the first one (issue #730).
        const eventKey = row.querySelector('.litEventName').dataset.valuewas;
        if (CalendarData.litcal.filter(item => item.liturgical_event.event_key === eventKey).length === 1) {
            dayInput.dispatchEvent(new Event('change', { bubbles: true }));
        }
    }
}

/**
 * Handles changes to the 'common' multiselect for a liturgical event in the editor.
 * Updates the liturgical_event's 'common' and 'color' properties based on the selected options.
 * Additionally, updates the multiselect options for the 'litEventColor' field.
 *
 * @param {Event} ev - The change event triggered by the 'common' multiselect.
 * @listens change
 */
const litEventCommonChangeHandler = (ev) => {
    const row = ev.target.closest('.row');
    if (row.querySelector('.litEventName').value !== '') {
        const eventKey = row.querySelector('.litEventName').dataset.valuewas;
        const litEvent = CalendarData.litcal.find(item => item.liturgical_event.event_key === eventKey) ?? null;
        if (litEvent !== null) {
            const selectedOptions = Array.from(ev.target.selectedOptions);
            litEvent.liturgical_event.common = selectedOptions.map(({ value }) => value);
            console.log('litEventChanged: litEventCommon has changed, new value is: ', CalendarData.litcal.find(item => item.liturgical_event.event_key === eventKey).liturgical_event.common);
            const eventColors = colorsForCommons(litEvent.liturgical_event.common);
            $(row.querySelector('.litEventColor')).multiselect('deselectAll', false).multiselect('select', eventColors);
            litEvent.liturgical_event.color = eventColors;
        }
    }
}

/**
 * Handles the change event of the litEventColor select
 * @param {Event} ev the change event
 * @listens change
 */
const litEventColorChangeHandler = (ev) => {
    const row = ev.target.closest('.row');
    if (row.querySelector('.litEventName').value !== '') {
        const eventKey = row.querySelector('.litEventName').dataset.valuewas;
        const litEvent = CalendarData.litcal.find(item => item.liturgical_event.event_key === eventKey) ?? null;
        if (litEvent !== null) {
            const selectedOptions = Array.from(ev.target.selectedOptions);
            litEvent.liturgical_event.color = selectedOptions.map(({ value }) => value);;
        }
    }
}

/**
 * Handles changes to the 'since year' input for a liturgical event in the editor
 * @param {Event} ev the change event
 * @listens change
 */
const litEventSinceYearChangeHandler = (ev) => {
    const row = ev.target.closest('.row');
    if (row.querySelector('.litEventName').value !== '') {
        const eventKey = row.querySelector('.litEventName').dataset.valuewas;
        const litEvent = CalendarData.litcal.find(item => item.liturgical_event.event_key === eventKey) ?? null;
        if (litEvent !== null) {
            litEvent.metadata.since_year = parseInt(ev.target.value);
        }
    }
    row.querySelector('.litEventUntilYear').min = parseInt(ev.target.value) + 1;
}

/**
 * Handles changes to the 'until year' input for a liturgical event in the editor
 * @param {Event} ev the change event
 * @listens change
 */
const litEventUntilYearChangeHandler = (ev) => {
    const row = ev.target.closest('.row');
    if (row.querySelector('.litEventName').value !== '') {
        const eventKey = row.querySelector('.litEventName').dataset.valuewas;
        const litEvent = CalendarData.litcal.find(item => item.liturgical_event.event_key === eventKey) ?? null;
        if (litEvent !== null) {
            if (ev.target.value !== '') {
                litEvent.metadata.until_year = parseInt(ev.target.value);
            } else {
                delete litEvent.metadata.until_year;
            }
        }
    }
}

/**
 * Handles the toggle switch that determines whether the liturgical_event date is either a static date (day and month) or a relative date (strtotime syntax)
 * @param {Event} ev the change event
 * @listens change
 */
const litEventStrtotimeSwitchHandler = (ev) => {
    const row = ev.target.closest('.row');
    if (row.querySelector('.litEventName').value !== '') {
        const eventKey = row.querySelector('.litEventName').dataset.valuewas;
        const litEvent = CalendarData.litcal.find(item => item.liturgical_event.event_key === eventKey) ?? null;
        if (litEvent !== null) {
            if (false === ev.target.checked) {
                // Switching from strtotime to day/month: save strtotime value, restore previous day/month
                const strToTimeFormGroup = ev.target.closest('.form-group');
                const litEventStrtotime = strToTimeFormGroup.querySelector('.litEventStrtotime');
                const strtotimeVal = litEventStrtotime.value;
                const previousDayMonth = strToTimeFormGroup.dataset.valuewas || '1-1';
                const dayMonthParts = previousDayMonth.split('-');
                const restoredDay = parseInt(dayMonthParts[0]) || 1;
                const restoredMonth = parseInt(dayMonthParts[1]) || 1;

                delete litEvent.liturgical_event.strtotime;
                litEvent.liturgical_event.day = restoredDay;
                litEvent.liturgical_event.month = restoredMonth;

                strToTimeFormGroup.classList.remove('col-sm-3');
                strToTimeFormGroup.classList.add('col-sm-2');
                strToTimeFormGroup.setAttribute('data-valuewas', strtotimeVal);
                const dayId = litEventStrtotime.id.replace('Strtotime', 'Day');
                const monthId = litEventStrtotime.id.replace('Strtotime', 'Month');
                strToTimeFormGroup.insertAdjacentHTML('beforebegin', `<div class="form-group col-sm-1">
                <label for="${dayId}">${Messages[ "Day" ]}</label><input type="number" min="1" max="31" value="${restoredDay}" class="form-control litEvent litEventDay" id="${dayId}" />
                </div>`);
                litEventStrtotime.remove();
                let formRow = `<select class="form-select litEvent litEventMonth" id="${monthId}">`;
                const formatter = new Intl.DateTimeFormat(jsLocale, { month: 'long' });
                for (let i = 0; i < 12; i++) {
                    const month = new Date(Date.UTC(0, i, 2, 0, 0, 0));
                    formRow += `<option value=${i + 1}${i + 1 === restoredMonth ? ' selected' : ''}>${formatter.format(month)}</option>`;
                }
                formRow += `</select>`;
                strToTimeFormGroup.insertAdjacentHTML('beforeend', formRow);
                strToTimeFormGroup.querySelector('.month-label').textContent = Messages[ 'Month' ];
                strToTimeFormGroup.querySelector('.month-label').setAttribute('for', monthId);
            } else {
                // Switching from day/month to strtotime: save day/month values, restore previous strtotime
                const dayInput = row.querySelector('.litEventDay');
                const monthSelect = row.querySelector('.litEventMonth');
                const dayVal = dayInput ? dayInput.value : '1';
                const monthVal = monthSelect ? monthSelect.value : '1';

                const litEventMonthFormGrp = ev.target.closest('.form-group');
                const previousStrtotime = litEventMonthFormGrp.dataset.valuewas || '';

                delete litEvent.liturgical_event.day;
                delete litEvent.liturgical_event.month;
                litEvent.liturgical_event.strtotime = previousStrtotime;

                const dayFormGroup = dayInput.closest('.form-group');
                litEventMonthFormGrp.setAttribute('data-valuewas', `${dayVal}-${monthVal}`);
                dayFormGroup.remove();

                const litEventMonth = litEventMonthFormGrp.querySelector('.litEventMonth');
                const strtotimeId = litEventMonth.id.replace('Month', 'Strtotime');
                litEventMonthFormGrp.classList.remove('col-sm-2');
                litEventMonthFormGrp.classList.add('col-sm-3');
                litEventMonth.remove();
                litEventMonthFormGrp.querySelector('.month-label').textContent = 'Relative date';
                litEventMonthFormGrp.querySelector('.month-label').setAttribute('for', strtotimeId);
                litEventMonthFormGrp.insertAdjacentHTML('beforeend', `<input type="text" placeholder="e.g. fourth thursday of november" title="e.g. fourth thursday of november | php strtotime syntax supported here!" class="form-control litEvent litEventStrtotime" id="${strtotimeId}" value="${escapeHtml(previousStrtotime)}" />`);
            }
        }
    } else {
        alert('this switch is disabled as long as the liturgical_event row does not have a liturgical_event name!');
        //ev.preventDefault();
        ev.target.checked = !ev.target.checked;
    }
}

/**
 * Handles changes to the strtotime input field for a liturgical event.
 *
 * Updates the `strtotime` property of the corresponding liturgical event in the `CalendarData.litcal`
 * array when the input value changes. This function only performs the update if the event row
 * has a valid event name and the corresponding event exists in `CalendarData`.
 *
 * @param {Event} ev - The event object triggered by the input change.
 */

const litEventStrtotimeChangeHandler = (ev) => {
    const row = ev.target.closest('.row');
    if (row.querySelector('.litEventName').value !== '') {
        const eventKey = row.querySelector('.litEventName').dataset.valuewas;
        const litEvent = CalendarData.litcal.find(item => item.liturgical_event.event_key === eventKey) ?? null;
        if (litEvent !== null) {
            litEvent.liturgical_event.strtotime = ev.target.value;
        }
    }

}

/**
 * Handles changes to liturgical event form fields and updates the CalendarData accordingly.
 *
 * This function processes change events on different form fields related to liturgical events, including
 * event name, day, month, color, common, since year, until year, strtotime switch, and strtotime input.
 * It updates the CalendarData object based on the changes and ensures the consistency of the data.
 *
 * @param {Event} ev - The event object associated with the change event.
 */
const litEventChanged = (ev) => {
    if (ev.target.classList.contains('litEventName')) {
        litEventNameChangeHandler(ev);
    } else if (ev.target.classList.contains('litEventDay')) {
        litEventDayChangeHandler(ev);
    } else if (ev.target.classList.contains('litEventMonth')) {
        litEventMonthChangeHandler(ev);
    } else if (ev.target.classList.contains('litEventCommon')) {
        litEventCommonChangeHandler(ev);
    } else if (ev.target.classList.contains('litEventColor')) {
        litEventColorChangeHandler(ev);
    } else if (ev.target.classList.contains('litEventSinceYear')) {
        litEventSinceYearChangeHandler(ev);
    } else if (ev.target.classList.contains('litEventUntilYear')) {
        litEventUntilYearChangeHandler(ev);
    } else if (ev.target.classList.contains('litEventStrtotimeSwitch')) {
        litEventStrtotimeSwitchHandler(ev);
    } else if (ev.target.classList.contains('litEventStrtotime')) {
        litEventStrtotimeChangeHandler(ev);
    }
}


/**
 * The current-locale choices for the locales selected: those of `AvailableLocalesWithRegion`
 * among them, or, on an Ambrosian diocese, all of them, labelled with localeLabel(), since the
 * list lacks the calendar's `la_VA` (ICU has no such locale).
 * @param {string[]} locales - the selected locales
 * @returns {Array<[string, string]>} `[locale, label]` pairs, safe as markup
 */
const localizationChoicesFor = (locales) => (isAmbrosianDiocese()
    ? locales.map(locale => [escapeHtml(locale), escapeHtml(localeLabel(locale))])
    : Object.entries(AvailableLocalesWithRegion).filter(([localeIso, ]) => locales.includes(localeIso)));

/**
 * Handles the change event for the list of locales that should be used for the localization of the calendar.
 *
 * This function is called when the user selects or deselects a locale from the list of available locales.
 *
 * It updates the list of localization choices for the "current localization" select based on the selected locales.
 *
 * @param {Event} ev - The event object for the change event.
 */
const calendarLocalesChanged = (ev) => {
    const updatedLocales = Array.from(ev.target.selectedOptions).map(({ value }) => value);
    console.log('updatedLocales:', updatedLocales);
    const updatedLocalizationChoices = localizationChoicesFor(updatedLocales);
    const currentLocalizationEl = document.querySelector('.currentLocalizationChoices');
    const currentLocalization = currentLocalizationEl.value;
    console.log(`currentLocalizationEl.value: ${currentLocalizationEl.value}`);
    currentLocalizationEl.innerHTML = updatedLocalizationChoices.map(([localeIso, localeDisplayName]) => {
        const selectedProp = localeIso === currentLocalization ? ' selected' : '';
        return `<option value="${localeIso}"${selectedProp}>${localeDisplayName}</option>`;
    });
    const otherLocalizations = Array.from(document.querySelector('.calendarLocales').selectedOptions)
                                .filter(({ value }) => value !== currentLocalization)
                                .map(({ value }) => value);
    refreshOtherLocalizationInputs(otherLocalizations);
    if (ev.target.id === 'nationalCalendarLocales') {
        checkNewNationalCalendarLocales();
    }
    if (ev.target.id === 'widerRegionLocales') {
        mountWiderRegionLabels();
    }
    if (API.category === 'diocese') {
        // The patron editor has a title column per selected locale, and the property editor a title per locale.
        renderDiocesanEditors();
    }
}

/**
 * The message naming the locales that block a new national calendar, with a link
 * to the page on contributing translations.
 *
 * @param {string[]} locales
 * @returns {string} HTML
 */
const unofficialLocalesMessage = (locales) => {
    const text = Messages['Locales not officially supported'].replace('%s', locales.join(', '));
    return `${escapeHtml(text)} <a href="translations.php">${escapeHtml(Messages['Help complete the translations'])}</a>`;
};

/**
 * Show the alert under the national calendar's controls, and outline the Locales
 * multiselect it is about; an empty message hides both.
 *
 * @param {string} html - The message, as HTML
 */
const showNationalCalendarLocalesFeedback = (html) => {
    const feedback = document.querySelector('#nationalCalendarLocalesFeedback');
    if (feedback) {
        feedback.querySelector('.feedback-message').innerHTML = html;
        feedback.hidden = html === '';
    }
    document.querySelector('#nationalCalendarLocales ~ .btn-group button.multiselect')
        ?.classList.toggle('border-danger', html !== '');
};

/**
 * Check the locales selected for a national calendar being created: each must be
 * officially supported. Names the ones that are not under the select, and keeps
 * Save disabled until they are deselected. Clears itself for any other calendar.
 */
const checkNewNationalCalendarLocales = () => {
    const select = document.querySelector('#nationalCalendarLocales');
    const wasBlocking = unofficialLocalesSelected.length > 0;
    unofficialLocalesSelected = API.category === 'nation' && API.method === 'PUT' && select
        ? unofficialLocales(Array.from(select.selectedOptions, ({ value }) => value), LitCalMetadata.locales)
        : [];

    showNationalCalendarLocalesFeedback(unofficialLocalesSelected.length > 0 ? unofficialLocalesMessage(unofficialLocalesSelected) : '');
    if (unofficialLocalesSelected.length > 0) {
        document.querySelector('.serializeRegionalNationalData')?.setAttribute('disabled', 'disabled');
        return;
    }
    // Re-enable only what this check disabled, and only for a user who may save at all.
    if (wasBlocking && typeof Auth !== 'undefined' && Auth.isAuthenticated()) {
        enableSerializeButton();
    }
};

/**
 * Fill the locales of a national calendar being created: every locale of the
 * nation, with the officially supported ones selected, and the current
 * localization defaulted to the most spoken of those.
 */
const prepareNewNationalCalendarLocales = () => {
    const localesForRegion = Object.entries(AvailableLocalesWithRegion).filter(([key, ]) => key.split('_').pop() === API.key);
    const calendarLocalesSelect = document.getElementById('nationalCalendarLocales');
    calendarLocalesSelect.innerHTML = newNationalCalendarLocaleOptions(
        localesForRegion,
        LitCalMetadata.locales,
        Messages['Not yet available: translations incomplete']
    );
    $(calendarLocalesSelect).multiselect('rebuild');

    // The current localization is one of the selected locales, as calendarLocalesChanged()
    // keeps it; with none official, the whole form is blocked anyway (shouldFetchEvents()).
    const officialForRegion = localesForRegion.filter(([key, ]) => isOfficialLocale(key, LitCalMetadata.locales));
    const localizationChoices = officialForRegion.length > 0 ? officialForRegion : localesForRegion;
    const currentLocalizationEl = document.querySelector('.currentLocalizationChoices');
    currentLocalizationEl.innerHTML = localizationChoices
        .map(([key, displayName]) => `<option value="${key}">${escapeHtml(displayName)}</option>`).join('');
    const defaultLocale = mostSpokenLocale(API.key, localizationChoices.map(([key, ]) => key));
    if (defaultLocale) {
        currentLocalizationEl.value = defaultLocale;
    }

    checkNewNationalCalendarLocales();
};

/**
 * Prepare the form for a wider region being created. For a prospective region
 * (assets/data/ProspectiveWiderRegions.json) select its suggested locales —
 * those this page offers — and take its roster as the region's members, so the
 * edit-rights check sees its nations before the region exists, and its labels as
 * the region's labels. Any other new region starts with no locales and no labels,
 * its id's words as the placeholder of the `en` label.
 */
const prepareNewWiderRegion = () => {
    const prospective = findProspectiveRegion(ProspectiveWiderRegions, API.key);
    loadedWiderRegionMembers = prospective ? [...prospective.roster] : [];
    const locales = prospective
        ? offeredLocales(
              prospective.locales,
              Object.keys(AvailableLocalesWithRegion),
          )
        : [];
    const localesSelect = document.querySelector('#widerRegionLocales');
    $(localesSelect).multiselect('deselectAll', false);
    resetWiderRegionLabels(
        prospective?.labels ?? {},
        prospective ? {} : { en: idToWords(API.key) },
    );
    if (locales.length === 0) return;
    $(localesSelect).multiselect('select', locales);
    // calendarLocalesChanged() rebuilds the current-localization choices from the selection.
    localesSelect.dispatchEvent(
        new CustomEvent('change', { bubbles: true, cancelable: true }),
    );
    document.querySelector('.currentLocalizationChoices').value = locales[0];
};

/**
 * Country names in the page's language, for the flag tooltips of the wider region label fields;
 * in English when the page's locale is one `Intl.DisplayNames` rejects.
 */
const regionDisplayNames = (() => {
    try {
        return new Intl.DisplayNames([jsLocale], { type: 'region' });
    } catch {
        return new Intl.DisplayNames(['en'], { type: 'region' });
    }
})();

/**
 * @param {string} code - ISO 3166-1 alpha-2 code
 * @returns {string} The country's name in the page's language, or the code
 */
const regionDisplayName = (code) => {
    try {
        return regionDisplayNames.of(code) ?? code;
    } catch {
        return code;
    }
};

/**
 * The labels the wider region label fields start from — those the region was loaded
 * or created with — and their placeholders. Set by resetWiderRegionLabels().
 * @type {{values: Object<string, string>, placeholders: Object<string, string>}}
 */
let widerRegionLabelBase = { values: {}, placeholders: {} };

/** @returns {string[]} The locales selected for the wider region */
const selectedWiderRegionLocales = () => Array.from(
    document.querySelector('#widerRegionLocales')?.selectedOptions ?? [],
    ({ value }) => value,
);

/**
 * @param {string} id - Wider region id
 * @returns {string|null} Its UN M.49 area code, when the region is a continent
 */
const widerRegionM49 = (id) => Messages.WiderRegionM49?.[id]
    ?? findProspectiveRegion(ProspectiveWiderRegions, id)?.m49
    ?? null;

/**
 * (Re)builds the wider region's label fields for the selected locales, keeping the
 * values already typed. A continent's fields with no label get its UN M.49 name as a
 * suggestion, so a language the API has no label for is seeded on the next save.
 */
const mountWiderRegionLabels = () => {
    const block = document.querySelector('#widerRegionLabelsBlock');
    if (!block || API.category !== 'widerregion' || !API.key) return;
    const previous = block.querySelector('#widerRegionLabels');
    const fields = labelFieldsFor(selectedWiderRegionLocales());
    const m49 = widerRegionM49(API.key);
    // What the current fields hold — typed or emptied — wins over the region's labels.
    const { values, suggestions } = rebuiltLabelState(
        widerRegionLabelBase.values,
        m49 ? m49Suggestions(fields.map(({ key }) => key), m49) : {},
        previous ? readLabelInputs(previous) : [],
    );
    const container = buildWiderRegionLabelFields({
        fields,
        values,
        suggestions,
        placeholders: widerRegionLabelBase.placeholders,
        regionName: regionDisplayName,
        i18n: { suggested: Messages['Suggested from UN M.49 / CLDR'] },
    });
    if (previous) {
        previous.replaceWith(container);
    } else {
        block.appendChild(container);
    }
    block.classList.remove('d-none');
    // The inputs were just recreated enabled.
    applyWiderRegionEditRights();
};

/**
 * Starts the label fields afresh for the wider region just loaded or being created,
 * dropping whatever was typed for the previous one.
 * @param {Object<string, string>} values - The region's labels
 * @param {Object<string, string>} [placeholders] - Input placeholders, by label key
 */
const resetWiderRegionLabels = (values, placeholders = {}) => {
    widerRegionLabelBase = { values: { ...values }, placeholders };
    document.querySelector('#widerRegionLabels')?.remove();
    mountWiderRegionLabels();
};

/** Empties and hides the label fields, when no wider region is chosen. */
const clearWiderRegionLabels = () => {
    widerRegionLabelBase = { values: {}, placeholders: {} };
    document.querySelector('#widerRegionLabels')?.remove();
    document.querySelector('#widerRegionLabelsBlock')?.classList.add('d-none');
};

/**
 * The labels to save, keyed by label key; empty when none is filled. A loaded label whose key has
 * no field (`zh` beside a `zh_Hans` field) is kept while the selected locales still allow it, since
 * `metadata.labels` replaces the stored map.
 * @returns {Object<string, string>}
 */
const widerRegionLabelsToSave = () => {
    const container = document.querySelector('#widerRegionLabels');
    return container
        ? labelsToSave(readLabelInputs(container), widerRegionLabelBase.values, selectedWiderRegionLocales())
        : {};
};

/**
 * Of a nation's locales, the one in its most spoken language (CLDR), else the first.
 *
 * @param {string} region - The nation, e.g. `CH`
 * @param {string[]} locales - Locales of that nation, e.g. `['fr_CH', 'it_CH']`
 * @returns {?string} one of `locales`, or null when there are none
 */
const mostSpokenLocale = (region, locales) => {
    if (locales.length === 0) return null;
    let language = null;
    try {
        language = likelyLanguage(region, locales.map(locale => locale.split('_')[0]));
    } catch (err) {
        console.warn('likelyLanguage failed for region', region, err);
    }
    return locales.find(locale => locale.split('_')[0] === language) ?? locales[0];
};


/**
 * Wider Region and National Calendar interactions
 */

/**
 * Add localization inputs for other locales when needed
 *
 * @param {HTMLElement} controlsRow - The form row element
 * @param {number} uniqid - The unique ID for the row
 * @param {Object} metadata - The element metadata
 */
const addLocalizationInputs = (controlsRow, uniqid, metadata) => {
    const needsLocalization =
        [RowAction.CreateNew, RowAction.MakePatron].includes(metadata.action) ||
        (metadata.action === RowAction.SetProperty && metadata.property === 'name');

    if (!needsLocalization) return;

    const calendarLocales = document.querySelector('.calendarLocales');
    if (!calendarLocales || calendarLocales.selectedOptions.length <= 1) return;

    const currentLocalization = document.querySelector('.currentLocalizationChoices')?.value;
    if (!currentLocalization) return;

    const otherLocalizations = Array.from(calendarLocales.selectedOptions)
        .filter(({ value }) => value !== currentLocalization)
        .map(({ value }) => value);

    const nameInput = controlsRow.querySelector(`#onTheFly${uniqid}Name`);
    if (!nameInput) {
        console.warn('addLocalizationInputs: name input not found for uniqid', uniqid);
        return;
    }
    const otherLocalizationsInputs = otherLocalizations.map(loc => translationTemplate(API.path, loc, nameInput));
    nameInput.insertAdjacentHTML('afterend', otherLocalizationsInputs.join(''));
};

/**
 * Initialize color multiselect for a form row with existing data
 *
 * @param {HTMLElement} controlsRow - The form row element
 * @param {Object} liturgicalEvent - The liturgical event data
 */
const initializeColorMultiselectFromData = (controlsRow, liturgicalEvent) => {
    const colorSelect = controlsRow.querySelector('.litEventColor');
    if (!colorSelect) {
        console.warn('initializeColorMultiselectFromData: .litEventColor not found in row');
        return;
    }

    $(colorSelect).multiselect({
        buttonWidth: '100%',
        buttonClass: 'form-select',
        templates: {
            button: '<button type="button" class="multiselect dropdown-toggle" data-bs-toggle="dropdown"><span class="multiselect-selected-text"></span></button>'
        }
    }).multiselect('deselectAll', false);

    if (liturgicalEvent.hasOwnProperty('color') && liturgicalEvent.color.length) {
        $(colorSelect).multiselect('select', liturgicalEvent.color);
    }

    if (FormControls.settings.colorField === false) {
        $(colorSelect).multiselect('disable');
    }
};

/**
 * Initialize form row fields based on settings and data
 *
 * @param {HTMLElement} controlsRow - The form row element
 * @param {number} uniqid - The unique ID for the row
 * @param {Object} el - The litcal element with liturgical_event and metadata
 */
const initializeFormRowFields = (controlsRow, uniqid, el) => {
    const { liturgical_event, metadata } = el;

    // Enable readings field for Proper common
    if (liturgical_event.hasOwnProperty('common') && liturgical_event.common.includes('Proper')) {
        const readingsField = controlsRow.querySelector('.litEventReadings');
        if (readingsField) readingsField.disabled = false;
    }

    // Set missal field
    if (FormControls.settings.missalFieldShow && metadata.hasOwnProperty('missal')) {
        const missalField = controlsRow.querySelector(`#onTheFly${uniqid}Missal`);
        if (missalField) missalField.value = metadata.missal;
    } else if (FormControls.settings.missalFieldShow && metadata.hasOwnProperty('decree')) {
        // A move that rests on a decree alone names no missal: the list shows its empty option.
        const missalField = controlsRow.querySelector(`#onTheFly${uniqid}Missal`);
        if (missalField) missalField.value = '';
    }

    // Initialize common multiselect
    if (liturgical_event.hasOwnProperty('common') && FormControls.settings.commonFieldShow) {
        setCommonMultiselect(controlsRow, liturgical_event.common);
        if (FormControls.settings.commonField === false) {
            const commonField = controlsRow.querySelector(`#onTheFly${uniqid}Common`);
            if (commonField) $(commonField).multiselect('disable');
        }
    }

    // Set grade field
    if (FormControls.settings.gradeFieldShow) {
        const gradeField = controlsRow.querySelector(`#onTheFly${uniqid}Grade`);
        if (gradeField) {
            gradeField.value = liturgical_event.grade;
            if (FormControls.settings.gradeField === false) {
                gradeField.disabled = true;
            }
        }
    }

    // Disable non-matching month options
    if (FormControls.settings.monthField === false) {
        controlsRow.querySelectorAll(`#onTheFly${uniqid}Month > option[value]:not([value="${liturgical_event.month}"])`)
            .forEach(opt => { opt.disabled = true; });
    }
};

/**
 * Process a single litcal element and create its form row
 *
 * @param {Object} el - The litcal element with liturgical_event and metadata
 */
const processLitcalFormElement = (el) => {
    const currentUniqid = FormControls.uniqid;

    setFormSettings(el.metadata.action);
    if (el.metadata.action === RowAction.SetProperty) {
        setFormSettingsForProperty(el.metadata.property);
    }

    const { fragment, controlsRow } = FormControls.CreateRegionalFormRow(el);
    document.querySelector('.regionalNationalDataForm').append(fragment);

    controlsRow.setAttribute('data-action', el.metadata.action);
    if (el.metadata.action === RowAction.SetProperty) {
        controlsRow.setAttribute('data-prop', el.metadata.property);
    }
    rememberNameKey(controlsRow, el);
    rememberRowMetadata(controlsRow, el);

    addLocalizationInputs(controlsRow, currentUniqid, el.metadata);
    initializeColorMultiselectFromData(controlsRow, el.liturgical_event);
    initializeFormRowFields(controlsRow, currentUniqid, el);
};

/**
 * @description Updates the regional/national calendar data for the given category and key
 * @param {Object} data
 * @param {() => boolean} [isStale] - True once a later load owns the form: the translations
 *     this load is still fetching then touch neither the cache, the inputs nor Save.
 * @returns {Promise<void>}
 */
const updateRegionalCalendarForm = (data, isStale = () => false) => {
    console.log( `successfully retrieved the data file for the ${API.category} ${API.key}` );
    API.method = 'PATCH';
    console.log(data);
    switch(API.category) {
        case 'widerregion': {
            FormControls.settings.decreeUrlFieldShow = true;
            FormControls.settings.decreeLangMapFieldShow = true;
            loadedWiderRegionMembers = Object.values(data.national_calendars ?? {});
            $('#widerRegionLocales').multiselect('deselectAll', false).multiselect('select', data.metadata.locales);
            const currentLocalizationChoices = Object.entries(AvailableLocalesWithRegion).filter(([localeIso, ]) => {
                return data.metadata.locales.includes(localeIso);
            });
            document.querySelector('.currentLocalizationChoices').innerHTML = currentLocalizationChoices.map(([localeIso, localeDisplayName]) => {
                return `<option value="${localeIso}">${localeDisplayName}</option>\n`;
            });
            const defaultLocale = API.locale !== '' ? API.locale : data.metadata.locales[0];
            document.querySelector('.currentLocalizationChoices').value = defaultLocale;
            API.locale = defaultLocale;
            resetWiderRegionLabels(data.metadata.labels ?? {});
            break;
        }
        case 'nation': {
            FormControls.settings.decreeUrlFieldShow = true;
            FormControls.settings.decreeLangMapFieldShow = false;
            const { settings, metadata } = data;

            document.querySelector('#nationalCalendarSettingEpiphany').value = settings.epiphany;
            document.querySelector('#nationalCalendarSettingAscension').value = settings.ascension;
            document.querySelector('#nationalCalendarSettingCorpusChristi').value = settings.corpus_christi;
            for (const [setting, selector] of Object.entries(NATIONAL_OPTIONAL_SETTING_FIELDS)) {
                document.querySelector(selector).value = settings[setting] ?? '';
            }

            // Absent means the API's default, every holy day observed; a stored map
            // marks each one observed unless it says `false`.
            storedHolydaysOfObligation = settings.holydays_of_obligation ?? null;
            storedNationalSettings = { ...settings };
            const holydaysSelect = document.querySelector('#nationalCalendarSettingHolydays');
            Array.from(holydaysSelect.options).forEach(option => {
                option.selected = storedHolydaysOfObligation?.[option.value] !== false;
            });
            $(holydaysSelect).multiselect('refresh');

            const localesForNation = Object.entries(AvailableLocalesWithRegion).filter(([key, ]) => key.split('_').pop() === API.key);

            // Rebuild the #nationalCalendarLocales select
            const nationalCalendarLocalesSelect = document.querySelector('#nationalCalendarLocales');
            nationalCalendarLocalesSelect.innerHTML = localesForNation.map(([localeIso, localeDisplayName]) => {
                return `<option value="${localeIso}"${metadata.locales.includes(localeIso) ? ' selected' : ''}>${localeDisplayName}</option>\n`;
            });
            $('#nationalCalendarLocales').multiselect('rebuild');

            // Rebuild the .currentLocalizationChoices select
            const currentLocalizationChoices = Object.entries(AvailableLocalesWithRegion).filter(([localeIso, ]) => {
                return metadata.locales.includes(localeIso);
            });
            document.querySelector('.currentLocalizationChoices').innerHTML = currentLocalizationChoices.map(([localeIso, localeDisplayName]) => {
                return `<option value="${localeIso}">${localeDisplayName}</option>\n`;
            });
            document.querySelector('.currentLocalizationChoices').value = API.locale !== '' ? API.locale : metadata.locales[0];

            // Rebuild the #publishedRomanMissalList
            const publishedRomanMissalList = document.querySelector('#publishedRomanMissalList');
            publishedRomanMissalList.innerHTML = metadata.missals.map(missal => `<li class="list-group-item">${missal}</li>`).join('');

            fillWiderRegionsControl(API.key, nationWiderRegions(metadata));
            document.querySelector('#nationalCalendarSettingHighPriest').checked = settings.eternal_high_priest;
            break;
        }
    }
    document.querySelector('.regionalNationalDataForm').innerHTML = '';
    data.litcal.forEach((el) => processLitcalFormElement(el));

    /**
     * Load translation data
     */
    let translationsLoaded = Promise.resolve();
    if (document.querySelector('.calendarLocales').selectedOptions.length > 1) {
        translationsIncomplete = true;
        // Choosing the calendar enabled Save; it waits for the other locales' inputs.
        document.querySelector('.serializeRegionalNationalData')?.setAttribute('disabled', 'disabled');
        // The path this load fetches: API.path follows whichever calendar is chosen next.
        const path = API.path;
        const currentLocalization = document.querySelector('.currentLocalizationChoices').value;
        const otherLocalizations = Array.from(document.querySelector('.calendarLocales').selectedOptions)
                                    .filter(({ value }) => value !== currentLocalization)
                                    .map(({ value }) => value);
        console.log('otherLocalizations:', otherLocalizations);
        if (DataLoader.lastRequestPath !== path) {
            translationsLoaded = mapWithConcurrency(
                otherLocalizations,
                TRANSLATION_FETCH_CONCURRENCY,
                localization => fetchLocalization(path, localization)
            )
            .then(data => {
                if (isStale()) {
                    return;
                }
                toastr["success"](`Calendar translation data retrieved successfully for calendar ${API.key} and locales ${otherLocalizations.join(', ')}`, Messages['Success']);
                if (false === TranslationData.has(path)) {
                    TranslationData.set(path, new Map());
                }
                data.forEach((localizationData, i) => {
                    TranslationData.get(path).set(otherLocalizations[i], localizationData);
                });
                console.log('TranslationData:', TranslationData);
                refreshOtherLocalizationInputs(otherLocalizations);
                DataLoader.lastRequestPath = path;
                DataLoader.lastRequestLocale = currentLocalization;
            });
        } else {
            // We are requesting the same calendar, just with a different locale
            // We don't need to reload ALL i18n data, just the data for the last locale, if we haven't already
            if (DataLoader.allLocalesLoaded.hasOwnProperty(path)) {
                refreshOtherLocalizationInputs(otherLocalizations);
            } else {
                const lastRequestLocale = DataLoader.lastRequestLocale;
                translationsLoaded = fetchLocalization(path, lastRequestLocale).then(localizationData => {
                    if (isStale()) {
                        return;
                    }
                    if (false === TranslationData.has(path)) {
                        TranslationData.set(path, new Map());
                    }
                    TranslationData.get(path).set(lastRequestLocale, localizationData);
                    console.log('TranslationData:', TranslationData);
                    refreshOtherLocalizationInputs(otherLocalizations);
                    DataLoader.allLocalesLoaded[path] = true;
                });
            }
        }
    }

    // Save must not become available until every locale the calendar declares has its
    // inputs on the page. The serializer builds `payload.i18n` from the
    // `input[data-locale]` fields refreshOtherLocalizationInputs() creates, so enabling
    // it any earlier lets the user submit fewer locales than `metadata.locales`
    // announces — which the API rejects (issue #465, and #462 for the diocesan twin).
    //
    // On failure Save stays disabled, deliberately: the payload really would be
    // incomplete, so the useful outcome is an error the user can see rather than a
    // button that produces a rejected write. The rejection is handled here rather than
    // propagated because the caller's `.catch()` interprets failures as data-fetch
    // failures (inspecting `error.status` for the create-new-calendar case) and would
    // mis-handle a translation error.
    // A later load owns Save and the form: a superseded one leaves both as that load sets them.
    return translationsLoaded.then(() => {
        if (isStale()) {
            return;
        }
        translationsIncomplete = false;
        // Enabled for anyone, as before: the save itself asks a signed-out user to sign in.
        markRegionalFormReady(false);
        applyWiderRegionEditRights();
    }).catch(error => {
        if (isStale()) {
            return;
        }
        translationsIncomplete = true;
        document.querySelector('.serializeRegionalNationalData')?.setAttribute('disabled', 'disabled');
        applyWiderRegionEditRights();
        toastr["error"](error.message, Messages['Error']);
        console.error(error);
    });
}

/**
 * Fetches the regional calendar data for the given path and locale.
 *
 * @param {Object} headers - The headers object to be passed to the fetch request.
 * @returns {Promise<Object>} - The fetched data as a JSON object.
 * @throws Will throw an error if the request fails.
 */
const fetchRegionalCalendarData = (headers, loadSeq) => {
    // A later load owns the form: this one neither fills it nor clears it, nor hides the overlay
    // that load put up. Otherwise a late answer would fill the form, and the stored settings
    // that a save merges, with the calendar chosen before.
    const isStale = () => loadSeq !== RegionalLoadSeq;
    if (isStale()) {
        return;
    }
    // Only fetch data for calendars that already exist
    let calendarExists;
    console.log(`fetchRegionCalendarData: API.category: <${API.category}>, API.key: <${API.key}>`);
    if (API.category === 'nation') {
        calendarExists = LitCalMetadata.national_calendars_keys.includes(API.key);
        console.log(`LitCalMetadata.national_calendars_keys.includes(API.key): ${LitCalMetadata.national_calendars_keys.includes(API.key)}`);
    } else {
        calendarExists = LitCalMetadata.wider_regions_keys.includes(API.key);
        console.log(`LitCalMetadata.wider_regions_keys.includes(API.key): ${LitCalMetadata.wider_regions_keys.includes(API.key)}`);
    }
    if (calendarExists) {
        console.log('Calendar exists, fetching data...');
        API.method = 'GET';
        const request = new Request(withClientKey(API.path, API.method), {
            method: API.method,
            headers
        });
        fetch(request).then(response => {
            if (isStale()) {
                return null;
            }
            if (response.ok) {
                document.querySelector('#removeExistingCalendarDataBtn').disabled = false;
                document.querySelector('body').insertAdjacentHTML('beforeend', removeCalendarModal(`${API.category}/${API.key}`, Messages));
                return response.json();
            } else {
                document.querySelector('#removeExistingCalendarDataBtn').disabled = true;
                document.querySelector('#removeCalendarPrompt')?.remove();
                const localeOptions = Object.entries(AvailableLocalesWithRegion).map(([localeIso, localeDisplayName]) => {
                    return `<option value="${localeIso}">${localeDisplayName}</option>`;
                });
                if (API.category === 'nation') {
                    document.querySelector('#nationalCalendarSettingsForm').reset();
                    document.querySelector('#publishedRomanMissalList').innerHTML = '';
                    document.querySelector('#nationalCalendarLocales').innerHTML = localeOptions.join('\n');
                    document.querySelector('.currentLocalizationChoices').innerHTML = localeOptions.join('\n');
                    $('#nationalCalendarLocales').multiselect('rebuild');
                } else {
                    document.querySelector('#widerRegionLocales').innerHTML = localeOptions.join('\n');
                    document.querySelector('.currentLocalizationChoices').innerHTML = localeOptions.join('\n');
                    $('#widerRegionLocales').multiselect('rebuild');
                }

                document.querySelectorAll('.regionalNationalSettingsForm .form-select:not([multiple])').forEach(formSelect => {
                    formSelect.value = '';
                    formSelect.dispatchEvent(new CustomEvent('change', {
                        bubbles: true,
                        cancelable: true
                      }));
                });

                return Promise.reject(response);
            }
        }).then(data => (data === null || isStale() ? undefined : updateRegionalCalendarForm(data, isStale))).catch(error => {
            if (isStale()) {
                return;
            }
            // This should never be the case, since we are already checking if `calendarExists` before fetching
            if (404 === error.status || 400 === error.status) {
                console.log('%c No calendar data was found, we must be creating a new calendar. Setting API.method to PUT. ', 'background: #fbff00ff; color: #000000ff; font-weight: bold; padding: 2px 1px;');
                API.method = 'PUT';
                error.json().then(json => {
                    const message = `${error.status} ${json.status} ${json.response}: ${json.description}<br />The Data File for the ${API.category} ${API.key} does not exist yet. Not that it's a big deal, just go ahead and create it now!`;
                    toastr["warning"](message, Messages['Warning']).attr('data-toast-type', 'calendar-not-found');
                    console.warn(message);
                });
                switch(API.category) {
                    case 'widerregion':
                        prepareNewWiderRegion();
                        break;
                    case 'nation': {
                        document.querySelector('#nationalCalendarSettingsForm').reset();
                        document.querySelector('#publishedRomanMissalList').innerHTML = '';
                        defaultWiderRegionsForNewNation();
                        prepareNewNationalCalendarLocales();
                        break;
                    }
                }
                document.querySelector('.regionalNationalDataForm').innerHTML = '';
                markRegionalFormReady();
            } else {
                console.error(error);
                // Whatever was on the page belongs to the previous region, not API.key.
                if (API.category === 'widerregion') {
                    clearWiderRegionLabels();
                }
                /*error.json().then(json => {
                    console.error(json);
                    //We're taking for granted that the API is sending back a JSON object with status, response and description
                    toastr["error"](json.status + ' ' + json.response + ': ' + json.description, Messages['Error']);
                });*/
            }
        }).finally(() => {
            // Safe to hide here now: updateRegionalCalendarForm() returns its
            // translations promise, so this `.finally()` does not run until the
            // secondary locales are loaded. It previously could not — hence the
            // hide being commented out — which left the overlay stuck up on the
            // two paths that never reached updateRegionalCalendarForm()'s own
            // per-branch hides: a cached `allLocalesLoaded` calendar, and the
            // 404 create-a-new-calendar case handled in the `.catch()` above.
            if (!isStale()) {
                document.querySelector('#overlay').classList.add('hidden');
            }
        });
    } else {
        console.log(`%c No calendar found on path ${API.path} with key ${API.key}, we must be creating a new calendar. Setting API.method to PUT. `, 'background: #fbff00ff; color: #000000ff; font-weight: bold; padding: 2px 1px;');
        API.method = 'PUT';
        const message = `The Data File for the ${API.category} ${API.key} does not exist yet. Not that it's a big deal, just go ahead and create it now!`;
        toastr["warning"](message, Messages['Warning']).attr('data-toast-type', 'calendar-not-found');
        console.warn(message);
        switch(API.category) {
            case 'widerregion':
                prepareNewWiderRegion();
                break;
            case 'nation': {
                document.querySelector('#nationalCalendarSettingsForm').reset();
                document.querySelector('#publishedRomanMissalList').innerHTML = '';
                defaultWiderRegionsForNewNation();
                prepareNewNationalCalendarLocales();
                break;
            }
        }
        document.querySelector('.regionalNationalDataForm').innerHTML = '';
        markRegionalFormReady();
        document.querySelector('#overlay').classList.add('hidden');
    }
}

/** CLDR `_officialStatus` of a language in a territory, ranked; absent ranks 0. */
const OFFICIAL_STATUS_RANK = Object.freeze({ official: 2, de_facto_official: 2, official_regional: 1 });

/**
 * Given a region code, find the first language matching the region code.
 *
 * This function loops over the CLDR data for likely subtags, and if the
 * region code is found in the likely subtags, it returns the language code
 * for that subtag. If no language code is found, it returns null.
 *
 * @param {string} region - The region code.
 * @param {string[]} [filteredLocales] - An optional array of locales to filter by.
 * @returns {?string} The first language code matching the region code, or null.
 */
const likelyLanguage = (region, filteredLocales = null) => {
    // Find the first language matching the country code
    const regionData = cldrData.supplemental.territoryInfo[region];
    if (regionData && regionData.languagePopulation) {
        // Find the language with the highest official status, then the largest population.
        // Status first: CLDR counts second-language speakers too, so by population alone
        // Switzerland's most spoken language after German would be English, not French.
        const mainLanguage = Object.entries(regionData.languagePopulation)
            .sort((a, b) => (OFFICIAL_STATUS_RANK[b[1]._officialStatus] ?? 0) - (OFFICIAL_STATUS_RANK[a[1]._officialStatus] ?? 0)
                || (b[1]._populationPercent || 0) - (a[1]._populationPercent || 0))
            .filter(([lang]) => filteredLocales ? filteredLocales.includes(lang) : true)
            .map(([lang]) => lang)[0]; // Get the top language

        return mainLanguage || null;
    }
    return null;
}

/**
 * Calculates the percentage of empty strings in the provided Map of translations.
 *
 * Iterates over the values of the translations Map, counts the number of
 * empty strings, and returns the percentage of empty strings relative
 * to the total number of entries in the Map.
 *
 * @param {Map} translations - A Map object where each value is a translation string.
 * @returns {number} The percentage of empty strings in the translations Map.
 */
const emptyStringPercentage = (translations) => {
    console.log(`emptyStringPercentage: translations.size = ${translations.size}`);
    if (translations.size === 0) return 0; // Avoid division by zero

    let emptyCount = 0;

    for (const value of translations.values()) {
        if (value === "") {
            emptyCount++;
        }
    }
    console.log(`emptyStringPercentage: emptyCount = ${emptyCount}`);
    console.log(translations);
    return (emptyCount / translations.size) * 100;
}


/**
 * Resolve locale for a new national calendar using CLDR data with fallbacks.
 *
 * @param {string} region - The region/nation code (e.g., 'US', 'IT')
 * @returns {string|null} The resolved locale or null if none found
 */
const resolveNewNationalCalendarLocale = (region) => {
    // An officially supported language of the nation first, the most spoken of them:
    // Switzerland is created in French or Italian, not blocked on German.
    const officialForRegion = Object.keys(AvailableLocalesWithRegion)
        .filter(loc => loc.split('_').pop() === region && isOfficialLocale(loc, LitCalMetadata.locales));
    if (officialForRegion.length > 0) {
        return mostSpokenLocale(region, officialForRegion);
    }

    let likely = null;
    try {
        likely = likelyLanguage(region);
    } catch (err) {
        console.warn('likelyLanguage failed for region', region, err);
    }

    // Try CLDR-suggested language first
    if (likely) {
        const likelyWithRegion = `${likely}_${region}`;
        if (Object.prototype.hasOwnProperty.call(AvailableLocalesWithRegion, likelyWithRegion)) {
            return likelyWithRegion;
        }
        if (Object.prototype.hasOwnProperty.call(AvailableLocales, likely)) {
            return likely;
        }
        console.log(`likelyLanguage ${likely} is not available in translations`);
    }

    // Fallback: first available locale for region
    const regionLocales = Object.keys(AvailableLocalesWithRegion).filter(loc => loc.endsWith(`_${region}`));
    if (regionLocales.length > 0) {
        console.log(`CLDR fallback: using first available region locale ${regionLocales[0]}`);
        return regionLocales[0];
    }

    // Last resort: UI's current localization
    const uiLocale = document.querySelector('.currentLocalizationChoices')?.value;
    if (uiLocale && Object.prototype.hasOwnProperty.call(AvailableLocalesWithRegion, uiLocale)) {
        console.log(`CLDR fallback: using UI localization ${uiLocale}`);
        return uiLocale;
    }

    console.log(`likelyLanguage = ${likely ?? '(unknown)'} (nation is ${region}), no locale resolved`);
    return null;
};

/**
 * Set API locale and add Accept-Language header based on category
 *
 * @param {Headers} headers - Headers object to append Accept-Language to
 */
const setApiLocaleAndHeaders = (headers) => {
    if (API.category === 'nation') {
        const selectedNationalCalendar = LitCalMetadata.national_calendars.filter(item => item.calendar_id === API.key);
        if (selectedNationalCalendar.length > 0) {
            const currentSelectedLocale = document.querySelector('.currentLocalizationChoices').value;
            API.locale = selectedNationalCalendar[0].locales.includes(currentSelectedLocale)
                ? currentSelectedLocale
                : selectedNationalCalendar[0].locales[0];
        } else {
            console.log(`Could not find a national calendar with key ${API.key}; API.path is ${API.path} (category is ${API.category} and key is ${API.key}).`);
            API.locale = resolveNewNationalCalendarLocale(API.key) || '';
            console.log(`API.locale set to ${API.locale || '(empty)'}`);
        }
    }

    if (API.locale) {
        headers.append('Accept-Language', API.locale.replaceAll('_', '-'));
    }
};

/**
 * Get events URL based on current API category and key
 *
 * @returns {string} The events URL for the current category
 */
const getEventsUrlForCategory = () => {
    const isWiderRegion = API.category === 'widerregion';
    const isNewNationalCalendar = API.category === 'nation' && !LitCalMetadata.national_calendars_keys.includes(API.key);

    if (isWiderRegion || isNewNationalCalendar) {
        return EventsUrl;
    }
    return API.category === 'diocese' ? diocesanEventsUrl() : `${EventsUrl}/${API.category}/${API.key}`;
};

/**
 * Check if events should be fetched for the current locale
 *
 * @param {string} eventsUrlForCategory - The events URL to check
 * @returns {{shouldFetch: boolean, isBlocked: boolean, reason: string}} Object with fetch decision and blocking status
 */
const shouldFetchEvents = (eventsUrlForCategory) => {
    // If no locale has been selected yet, skip events fetch and do not block.
    // This allows calendar metadata/forms to load while the user chooses a locale.
    // Exception: for national calendars, empty locale means the likely language is not available.
    if (!API.locale) {
        if (API.category === 'nation') {
            // For national calendars, we always try to set a locale. If it's empty, the locale is not available.
            let likelyLocale = null;
            try {
                likelyLocale = likelyLanguage(API.key);
            } catch (err) {
                console.warn('likelyLanguage failed for region', API.key, err);
            }
            const regionLocaleLabel = likelyLocale || API.key;
            console.log(`shouldFetchEvents: API.locale is empty for national calendar ${API.key}; likely locale ${likelyLocale} is not available.`);
            return {
                shouldFetch: false,
                isBlocked: true,
                reason: Messages['Locale not officially supported'].replace('%s', regionLocaleLabel)
            };
        }
        console.log('shouldFetchEvents: API.locale is empty; skipping events fetch and missing-translation checks until a locale is selected.');
        return { shouldFetch: false, isBlocked: false, reason: '' };
    }

    const missingForLocale = !EventsCollection.has(eventsUrlForCategory) || !EventsCollection.get(eventsUrlForCategory).has(API.locale);
    console.log(`shouldFetchEvents: are we missing an events catalog for ${eventsUrlForCategory} and for locale ${API.locale}?`, missingForLocale);

    // Check if we're fetching from the base General Roman Calendar
    const isFetchingFromBase = eventsUrlForCategory === EventsUrl;

    // When fetching from the base General Roman Calendar, we need to check the base locale
    // (e.g., 'fr' instead of 'fr_CA') since the General Roman Calendar is only translated into base locales.
    const baseLocale = API.locale.split(/[-_]/)[0];

    // Check if the locale (or base locale when fetching from base) is available for the General Roman Calendar
    const localeToCheck = isFetchingFromBase ? baseLocale : API.locale;
    const localeAvailableForBase = !isFetchingFromBase || LitCalMetadata.locales.includes(localeToCheck);
    console.log(`shouldFetchEvents: checking locale <${localeToCheck}> (isFetchingFromBase=${isFetchingFromBase}), available for General Roman Calendar?`, localeAvailableForBase);

    const shouldFetch = missingForLocale && localeAvailableForBase;
    console.log(`shouldFetchEvents: verdict on whether we should attempt to fetch events = `, shouldFetch);

    // Determine if we're blocked: we need events but they're not available because translations are missing
    const isBlocked = missingForLocale && isFetchingFromBase && !LitCalMetadata.locales.includes(localeToCheck);
    const reason = isBlocked
        ? Messages['Locale not officially supported'].replace('%s', localeToCheck)
        : '';

    return { shouldFetch, isBlocked, reason };
};

/**
 * Process events response and update collections
 *
 * @param {Object} json - The events response JSON
 * @param {string} eventsUrlForCategory - The events URL used for the request
 */
const processEventsResponse = (json, eventsUrlForCategory) => {
    const eventsMap = new Map(json.litcal_events.map(el => [el.event_key, el?.name ?? '']));
    const emptyPercentage = emptyStringPercentage(eventsMap);

    if (emptyPercentage > 50) {
        console.warn('Warning: More than 50% of event names are empty strings.');
        toastr['warning'](Messages['Event names mostly untranslated'], Messages['Warning']);
    } else {
        console.log(`More than 50% of event names are translated, translated string percentage = ${100 - emptyPercentage}%`);
    }

    EventsCollection.get(eventsUrlForCategory).set(API.locale, json.litcal_events.map(el => LiturgicalEvent.fromObject(el)));
    EventsCollectionKeys.set(eventsUrlForCategory, json.litcal_events.map(el => el.event_key));
    EventsLoader.lastRequestPath = eventsUrlForCategory;
    EventsLoader.lastRequestLocale = API.locale;

    console.log('EventsLoader.lastRequestPath: <', eventsUrlForCategory, '>, EventsLoader.lastRequestLocale: <', API.locale, '>, EventsCollection: ', EventsCollection);
    document.querySelector('#existingLiturgicalEventsList').innerHTML = EventsCollection.get(eventsUrlForCategory).get(API.locale)
        .map(el => `<option value="${el.event_key}">${el.name}</option>`).join('\n');
};

/**
 * Fetches events and calendar data based on the current values of API.category and API.key.
 *
 * @returns {void}
 */
const fetchEventsAndCalendarData = () => {
    const loadSeq = ++RegionalLoadSeq;
    // The form holds the calendar chosen before until this load fills it: no save meanwhile.
    document.querySelector('.serializeRegionalNationalData')?.setAttribute('disabled', 'disabled');
    // A new calendar starts with nothing pending; its own load sets this again.
    translationsIncomplete = false;
    unofficialLocalesSelected = [];
    showNationalCalendarLocalesFeedback('');
    loadedWiderRegionMembers = [];
    document.querySelector('#overlay').classList.remove('hidden');
    const headers = new Headers({ 'Accept': 'application/json' });

    setApiLocaleAndHeaders(headers);
    console.log(`fetchEventsAndCalendarData: API.path is now <${API.path}> (category is <${API.category}> and key is <${API.key}>). Locale set to ${API.locale === '' ? ' (empty string)' : `<${API.locale}>`}. Now checking if a calendar already exists...`);

    const eventsUrlForCategory = getEventsUrlForCategory();
    console.log(`fetchEventsAndCalendarData: eventsUrlForCategory is <${eventsUrlForCategory}>`);

    const { shouldFetch, isBlocked, reason } = shouldFetchEvents(eventsUrlForCategory);

    if (isBlocked) {
        // Use reason for logging since it contains the locale label even when API.locale is empty
        console.error(reason || Messages['Cannot proceed: translations missing for locale'].replace('%s', API.locale || API.key));
        toastr['error'](reason, Messages['Missing Translations']).attr('data-toast-type', 'missing-translations');
        // Disable all action buttons since we can't proceed without translations
        document.querySelectorAll('.litcalActionButton').forEach(btn => btn.disabled = true);
        document.querySelectorAll('.actionPromptButton').forEach(btn => btn.disabled = true);
        document.querySelector('.serializeRegionalNationalData')?.setAttribute('disabled', 'disabled');
        // Disable form controls for the current category
        if (API.category === 'widerregion') {
            document.querySelector('#widerRegionLocales').disabled = true;
            $('#widerRegionLocales').multiselect('disable');
            document.querySelector('#currentLocalizationWiderRegion').disabled = true;
        } else if (API.category === 'nation') {
            document.querySelector('#nationalCalendarLocales').disabled = true;
            $('#nationalCalendarLocales').multiselect('disable');
            document.querySelector('#currentLocalizationNational').disabled = true;
            // Cleared as well as disabled: otherwise the previous nation's settings,
            // and its wider region, stay on screen for a nation that cannot load.
            document.querySelector('#nationalCalendarSettingsForm').reset();
            // Disable nationalCalendarSettingsForm controls
            setFormEnabled('#nationalCalendarSettingsForm', false);
        }
        document.querySelector('#overlay').classList.add('hidden');
        return;
    }

    // Re-enable controls that were disabled by the translation-blocked branch
    // Auth-required controls (.litcalActionButton, .serializeRegionalNationalData) only for authenticated users
    // Non-auth controls (.actionPromptButton) for all users, but respecting input validity
    if (typeof Auth !== 'undefined' && Auth.isAuthenticated()) {
        document.querySelectorAll('.litcalActionButton').forEach(btn => btn.disabled = false);
        // Save waits for this load: see markRegionalFormReady().
        if (API.category === 'widerregion') {
            document.querySelector('#widerRegionLocales').disabled = false;
            $('#widerRegionLocales').multiselect('enable');
            document.querySelector('#currentLocalizationWiderRegion').disabled = false;
        } else if (API.category === 'nation') {
            document.querySelector('#nationalCalendarLocales').disabled = false;
            $('#nationalCalendarLocales').multiselect('enable');
            document.querySelector('#currentLocalizationNational').disabled = false;
            // Enable nationalCalendarSettingsForm controls
            setFormEnabled('#nationalCalendarSettingsForm', true);
        }
    }

    // Re-validate action prompt buttons for all users (not auth-gated)
    // This ensures buttons are enabled only when their associated inputs have valid values
    revalidateActionPromptButtons();

    if (shouldFetch) {
        console.log('Calendar data is missing but locale is available, proceeding to fetch events...');
        if (!EventsCollection.has(eventsUrlForCategory)) {
            EventsCollection.set(eventsUrlForCategory, new Map());
        }

        // For wider region calendars fetching from General Roman Calendar, use base locale
        // (e.g., 'fr' instead of 'fr_CA') since that's what's available in translations
        const isWiderRegion = API.category === 'widerregion';
        const isFetchingFromBase = eventsUrlForCategory === EventsUrl;
        const eventsHeaders = new Headers(headers);
        if (isWiderRegion && isFetchingFromBase) {
            const baseLocale = API.locale.split(/[-_]/)[0];
            eventsHeaders.set('Accept-Language', baseLocale);
            console.log(`fetchEventsAndCalendarData: using base locale <${baseLocale}> for General Roman Calendar events fetch`);
        }

        fetch(new Request(withClientKey(eventsUrlForCategory), { method: 'GET', headers: eventsHeaders }))
            .then(response => response.ok ? response.json() : Promise.reject(response))
            // A later selection owns the catalog shown, and the locale it would be cached under.
            .then(json => (loadSeq === RegionalLoadSeq ? processEventsResponse(json, eventsUrlForCategory) : undefined))
            .catch(error => console.error(error))
            .finally(() => fetchRegionalCalendarData(headers, loadSeq));
    } else {
        console.log(`Events already available for locale ${API.locale}, proceeding to fetch calendar data...`);
        fetchRegionalCalendarData(headers, loadSeq);
    }
}

/**
 * Handles the change event for the regional/national calendar name input.
 *
 * This function updates the API category and key based on the selected calendar name.
 * It invokes the fetchEventsAndCalendarData function to retrieve events and calendar
 * data for the selected calendar.
 *
 * @param {Event} ev - The event object associated with the change event.
 * @returns {void}
 */
const regionalNationalCalendarNameChanged = (ev) => {
    const category = ev.target.dataset.category;

    // Handle empty values - reset forms and disable controls
    if (!ev.target.value.trim()) {
        console.log(`regionalNationalCalendarNameChanged: empty value for category ${category}, resetting forms and disabling controls`);

        // Clear the event data form
        document.querySelector('.regionalNationalDataForm').innerHTML = '';

        // Disable action buttons
        document.querySelectorAll('.litcalActionButton').forEach(btn => btn.disabled = true);
        document.querySelector('#removeExistingCalendarDataBtn').disabled = true;
        document.querySelector('.serializeRegionalNationalData')?.setAttribute('disabled', 'disabled');

        // Remove any existing remove calendar modal
        document.querySelector('#removeCalendarPrompt')?.remove();

        // Category-specific resets
        if (category === 'widerregion') {
            $('#widerRegionLocales').multiselect('deselectAll', false).multiselect('disable');
            document.querySelector('#widerRegionLocales').disabled = true;
            document.querySelector('#currentLocalizationWiderRegion').disabled = true;
            clearWiderRegionLabels();
        } else if (category === 'nation') {
            document.querySelector('#nationalCalendarSettingsForm').reset();
            setFormEnabled('#nationalCalendarSettingsForm', false);
            document.querySelector('#publishedRomanMissalList').innerHTML = '';
            $('#nationalCalendarLocales').multiselect('deselectAll', false).multiselect('disable');
            document.querySelector('#nationalCalendarLocales').disabled = true;
            document.querySelector('#currentLocalizationNational').disabled = true;
        }

        // A load still pending belongs to the calendar cleared: it neither fills the form nor
        // hides the overlay, so it is hidden here.
        ++RegionalLoadSeq;
        translationsIncomplete = false;
        document.querySelector('#overlay').classList.add('hidden');

        // Clear API state so downstream auth/UI logic treats this as "no calendar selected"
        // Use API.clear() to bypass Proxy validation which rejects empty strings
        API.clear();
        updateBreadcrumb('');

        return;
    }

    if (category === 'widerregion') {
        // Strip a ' - locale' suffix and map a legacy name to its id the same way the
        // API Proxy's set trap does, so we validate the id the proxy will actually check.
        const [name, ...suffix] = ev.target.value.split(' - ');
        const id = normalizeWiderRegionKey(name);
        if (false === isValidWiderRegionId(id)) {
            toastr["error"](Messages['Invalid wider region name'], Messages['Error']);
            ev.target.classList.add('is-invalid');
            clearWiderRegionLabels();
            return;
        }
        // Typing `Europe` opens `europe`: the input shows the id every later read of it expects.
        if (id !== name) {
            ev.target.value = [id, ...suffix].join(' - ');
        }
    }
    ev.target.classList.remove('is-invalid');

    document.querySelector('#overlay').classList.remove('hidden');
    API.category = category;
    // our proxy will take care of splitting locale from wider region, when we are setting a wider region key
    API.key = ev.target.value;
    updateBreadcrumb(API.key);
    console.log(`regionalNationalCalendarNameChanged called, API.category set to ${API.category} and API.key set to ${API.key}. Proceeding to call fetchEventsAndCalendarData...`);
    fetchEventsAndCalendarData();
}

/**
 * Toggle between strtotime and day/month input for a given row in the on the fly form.
 * @param {Event} ev - The event object of the click event.
 */
const datetypeToggleBtnClicked = (ev) => {
    const uniqid = parseInt( ev.target.dataset.rowUniqid);
    console.log(`uniqid: ${uniqid}`);
    if ( ev.target.classList.contains('strtotime') ) {
        const dayVal = document.querySelector(`#onTheFly${uniqid}Day`).value;
        const monthVal = document.querySelector(`#onTheFly${uniqid}Month`).value;
        document.querySelector(`#onTheFly${uniqid}Month`).closest('.form-group').remove();
        const dayFormGroup = document.querySelector(`#onTheFly${uniqid}Day`).closest('.form-group');
        const valueWas = dayFormGroup.dataset.valuewas;
        const strToTimeTemplate = `<label for="onTheFly${uniqid}Strtotime">Relative date</label>
            <input type="text" placeholder="e.g. fourth thursday of november" title="e.g. fourth thursday of november | php strtotime syntax supported here!"
                value="${escapeHtml(valueWas || '')}" class="form-control litEvent litEventStrtotime" id="onTheFly${uniqid}Strtotime"
            />`;
        dayFormGroup.innerHTML = '';
        dayFormGroup.classList.remove('col-sm-1');
        dayFormGroup.classList.add('col-sm-2');
        dayFormGroup.setAttribute('data-valuewas', `${dayVal}-${monthVal}`);
        dayFormGroup.insertAdjacentHTML('beforeend', strToTimeTemplate);
    } else {
        const strToTimeVal = document.querySelector(`#onTheFly${uniqid}Strtotime`).value;
        const strToTimeFormGroup = document.querySelector(`#onTheFly${uniqid}Strtotime`).closest('.form-group');
        const valueWas = strToTimeFormGroup.dataset.valuewas;
        const dayMonthWasVal = valueWas.split('-');
        const dayWasVal = dayMonthWasVal[0] !== '' ? dayMonthWasVal[0] : '1';
        const monthWasVal = parseInt(dayMonthWasVal[1]) ?? '';
        const dayTemplate = `<label for="onTheFly${uniqid}Day">Day</label>
            <input type="number" min="1" max="31" value=${parseInt(dayWasVal)} class="form-control litEvent litEventDay" id="onTheFly${uniqid}Day" />`;
        strToTimeFormGroup.innerHTML = '';
        strToTimeFormGroup.classList.remove('col-sm-2');
        strToTimeFormGroup.classList.add('col-sm-1');
        strToTimeFormGroup.setAttribute('data-valuewas', strToTimeVal);
        strToTimeFormGroup.insertAdjacentHTML('beforeend', dayTemplate);
        let monthFormGroupTemplate = `<div class="form-group col-sm-1">
        <label for="onTheFly${uniqid}Month">${Messages[ "Month" ]}</label>
        <select class="form-select litEvent litEventMonth" id="onTheFly${uniqid}Month">`;
        const formatter = new Intl.DateTimeFormat(jsLocale, { month: 'long' });
        for (let i = 0; i < 12; i++) {
            let month = new Date(Date.UTC(0, i, 2, 0, 0, 0));
            monthFormGroupTemplate += `<option value=${i + 1}${monthWasVal === i + 1 ? ' selected' : ''}>${formatter.format(month)}</option>`;
        }
        monthFormGroupTemplate += `</select></div>`;
        strToTimeFormGroup.insertAdjacentHTML('afterend', monthFormGroupTemplate);
    }
}

/**
 * The `#DiocesesList` option whose value is exactly `name`.
 *
 * Compared directly rather than through an attribute selector: interpolated
 * into `option[value="…"]`, a name containing `"` or `\` throws, and any
 * escaping applied to make it safe there would stop it matching the value.
 *
 * @param {string} name A diocese name as typed or selected
 * @returns {HTMLOptionElement|undefined}
 */
const findDioceseOption = (name) =>
    Array.from(document.querySelectorAll('#DiocesesList > option')).find((option) => option.value === name);

/**
 * Creates a unique key for a liturgical event based on its name, by splitting on
 * the first comma (if applicable), removing accented characters, reducing multiple
 * spaces to single spaces, removing leading and trailing spaces, splitting into
 * words, capitalizing the first letter of each word, and joining them back together.
 * @param {string} name - The name of the liturgical event.
 * @returns {string} A unique key for the liturgical event.
 */
const createEventKey = (name) => name.split(',')[0] // only consider everything up to the first comma (if applicable)
    .normalize('NFD')                // split accented characters
    .replace(/[\u0300-\u036f]/g, '') // remove accented characters
    .replace(/\s+/g, ' ')            // reduce multiple spaces to single spaces
    .trim()                          // remove leading and trailing spaces
    .split(/[^a-zA-Z]/)              // split into words
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()) // capitalize first letter of each word
    .join('');

/**
 * Retrieves an existing liturgical event from the EventsCollection
 * @param {string} actionButtonId - The ID of the clicked action button
 * @param {string} eventKey - The event key to search for
 * @returns {Object|undefined} The liturgical event if found, undefined otherwise
 */
const retrieveExistingLiturgicalEvent = (actionButtonId, eventKey) => {
    if (
        actionButtonId !== 'newLiturgicalEventExNovoButton'
        && EventsLoader.lastRequestPath !== ''
        && EventsLoader.lastRequestLocale !== ''
    ) {
        console.log('EventsLoader.lastRequestPath', EventsLoader.lastRequestPath, 'EventsLoader.lastRequestLocale', EventsLoader.lastRequestLocale);
        if (
            !EventsCollection.has(EventsLoader.lastRequestPath)
            || !EventsCollection.get(EventsLoader.lastRequestPath).has(EventsLoader.lastRequestLocale)
        ) {
            throw new Error('Localized liturgical events not found for locale ' + EventsLoader.lastRequestLocale + ' on the API path ' + EventsLoader.lastRequestPath);
        }
        const existingAndLocalizedLiturgicalEvent = EventsCollection.get(EventsLoader.lastRequestPath)
            .get(EventsLoader.lastRequestLocale)
            .find(liturgical_event => liturgical_event.event_key === eventKey);
        if (!(existingAndLocalizedLiturgicalEvent instanceof LiturgicalEvent)) {
            throw new Error(`Localized liturgical event with key ${eventKey} not found in the events collection`);
        }
        return existingAndLocalizedLiturgicalEvent;
    }
    console.log('actionButtonId = <', actionButtonId, '>, EventsLoader.lastRequestPath = <', EventsLoader.lastRequestPath, '>, EventsLoader.lastRequestLocale = <', EventsLoader.lastRequestLocale, '>');
    return undefined;
};

/**
 * Configures form settings based on action button and property to change
 * @param {string} actionButtonId - The ID of the clicked action button
 * @param {HTMLDivElement} modal - The div corresponding to the action modal
 * @returns {string|null} The property to change, or null if not applicable
 */
const configureFormSettings = (actionButtonId, modal) => {
    FormControls.settings.decreeUrlFieldShow = true;
    FormControls.settings.decreeLangMapFieldShow = document.querySelector('.regionalNationalCalendarName').id === 'widerRegionCalendarName';
    setFormSettings(actionButtonId);
    console.log(`FormControls.action = ${FormControls.action}, actionButtonId = ${actionButtonId}`);

    if (actionButtonId === 'setPropertyButton') {
        const propertyToChangeInput = modal.querySelector(`[id^="propertyToChange"]`);
        const propertyToChange = propertyToChangeInput ? propertyToChangeInput.value : '';
        setFormSettingsForProperty(propertyToChange);
        return propertyToChange;
    }
    return null;
};

/**
 * Creates a form row based on the existing liturgical event or event key
 * @param {Object|undefined} existingLiturgicalEvent - The existing liturgical event
 * @param {string} eventKey - The event key
 * @param {string} liturgicalEventInputVal - The input value from the modal
 * @param {number} currentUniqid - The current unique ID
 * @returns {Object} Object containing fragment and controlsRow
 */
const createFormRowWithEvent = (existingLiturgicalEvent, eventKey, liturgicalEventInputVal, currentUniqid) => {
    let fragment, controlsRow;

    if (existingLiturgicalEvent instanceof LiturgicalEvent) {
        ({fragment, controlsRow} = FormControls.CreateRegionalFormRow(existingLiturgicalEvent));
        if (FormControls.settings.missalFieldShow) {
            controlsRow.querySelector(`#onTheFly${currentUniqid}Missal`).value = existingLiturgicalEvent.missal;
        }
    } else if (eventKey !== '' && existingLiturgicalEvent !== undefined) {
        ({fragment, controlsRow} = FormControls.CreateRegionalFormRow(eventKey));
        if (FormControls.settings.missalFieldShow) {
            controlsRow.querySelector(`#onTheFly${currentUniqid}Missal`).value = existingLiturgicalEvent.missal;
        }
    } else {
        ({fragment, controlsRow} = FormControls.CreateRegionalFormRow());
        if (liturgicalEventInputVal !== '') {
            controlsRow.querySelector(`#onTheFly${currentUniqid}Name`).value = liturgicalEventInputVal;
            if (FormControls.settings.eventKeyField) {
                const newEventKey = createEventKey(liturgicalEventInputVal);
                controlsRow.querySelector(`#onTheFly${currentUniqid}EventKey`).value = newEventKey;
            }
        }
    }

    return {fragment, controlsRow};
};

/**
 * Sets up localization inputs for multiple locale selections
 * @param {string} actionButtonId - The ID of the clicked action button
 * @param {string|null} propertyToChange - The property being changed
 * @param {HTMLElement} controlsRow - The controls row element
 * @param {number} currentUniqid - The current unique ID
 */
const setupLocalizationInputs = (actionButtonId, propertyToChange, controlsRow, currentUniqid) => {
    if (
        ['newLiturgicalEventExNovoButton', 'designatePatronButton'].includes(actionButtonId)
        || (actionButtonId === 'setPropertyButton' && propertyToChange === 'name')
    ) {
        if (document.querySelector('.calendarLocales').selectedOptions.length > 1) {
            const currentLocalization = document.querySelector('.currentLocalizationChoices').value;
            const otherLocalizations = Array.from(document.querySelector('.calendarLocales').selectedOptions)
                .filter(({ value }) => value !== currentLocalization)
                .map(({ value }) => value);
            const nameInput = controlsRow.querySelector(`#onTheFly${currentUniqid}Name`);
            const otherLocalizationsInputs = otherLocalizations.map(localization => translationTemplate(API.path, localization, nameInput));
            nameInput.insertAdjacentHTML('afterend', otherLocalizationsInputs.join(''));
        }
    }
};

/**
 * Initializes the color multiselect field with defaults
 * @param {HTMLElement} controlsRow - The controls row element
 * @param {string} actionButtonId - The ID of the clicked action button
 */
const initializeColorMultiselect = (controlsRow, actionButtonId) => {
    $(controlsRow.querySelector('.litEventColor')).multiselect({
        buttonWidth: '100%',
        buttonClass: 'form-select',
        templates: {
            button: '<button type="button" class="multiselect dropdown-toggle" data-bs-toggle="dropdown"><span class="multiselect-selected-text"></span></button>'
        }
    }).multiselect('deselectAll', false);

    if (FormControls.settings.colorField === false) {
        $(controlsRow.querySelector('.litEventColor')).multiselect('disable');
    } else if (actionButtonId === 'newLiturgicalEventExNovoButton') {
        // Attempt to set liturgical color to red for martyrs, white for all other cases
        if (controlsRow.querySelector('.litEventName').value.match(/(martyr|martir|mártir|märtyr)/i) !== null) {
            $(controlsRow.querySelector('.litEventColor')).multiselect('select', 'red');
        } else {
            $(controlsRow.querySelector('.litEventColor')).multiselect('select', 'white');
        }
    }
};

/**
 * Configures the common multiselect field
 * @param {HTMLElement} controlsRow - The controls row element
 * @param {number} currentUniqid - The current unique ID
 */
const configureCommonMultiselect = (controlsRow, currentUniqid) => {
    if (FormControls.settings.commonFieldShow) {
        setCommonMultiselect(controlsRow, null);
        if (FormControls.settings.commonField === false) {
            $(controlsRow.querySelector(`#onTheFly${currentUniqid}Common`)).multiselect('disable');
        }
    }
};

/**
 * Configures the grade field based on settings
 * @param {HTMLElement} controlsRow - The controls row element
 * @param {number} currentUniqid - The current unique ID
 */
const configureGradeField = (controlsRow, currentUniqid) => {
    if (FormControls.settings.gradeFieldShow) {
        controlsRow.querySelector(`#onTheFly${currentUniqid}Grade`).disabled = !FormControls.settings.gradeField;
    }
};

/**
 * Populates form fields with data from existing liturgical event
 * @param {string} eventKey - The event key
 * @param {Object|undefined} existingLiturgicalEvent - The existing liturgical event
 * @param {HTMLElement} controlsRow - The controls row element
 * @param {number} currentUniqid - The current unique ID
 */
const populateExistingEventData = (eventKey, existingLiturgicalEvent, controlsRow, currentUniqid) => {
    if (eventKey !== '' && existingLiturgicalEvent !== undefined) {
        if (FormControls.settings.gradeFieldShow) {
            controlsRow.querySelector(`#onTheFly${currentUniqid}Grade`).value = existingLiturgicalEvent.grade;
        }
        $(controlsRow.querySelector(`#onTheFly${currentUniqid}Common`)).multiselect('select', existingLiturgicalEvent.common);
        const colorVal = Array.isArray(existingLiturgicalEvent.color) ? existingLiturgicalEvent.color : existingLiturgicalEvent.color.split(',');
        $(controlsRow.querySelector(`.litEventColor`)).multiselect('select', colorVal);

        if (FormControls.settings.monthField === false) {
            controlsRow.querySelectorAll(`#onTheFly${currentUniqid}Month > option[value]:not([value="${existingLiturgicalEvent.month}"])`).forEach(el => { el.disabled = true; });
        }
    }
};

/**
 * Handles the submission of the action prompt modal. Depending on the action, it will:
 * - Create a new row in the regional national data form
 * - Populate the missal field with the value of the existing liturgical_event
 * - Set the action and property to change for the new row
 * - Set the common multiselect field
 * - Disable the color field if there is no use in modifying this information
 * - Disable the grade field if there is no use in modifying this information
 * - Disable the month field if there is no use in modifying this information
 * - Disable the common field if there is no use in modifying this information
 * - Enable the serialize button
 * @param {Event} ev the event object
 */
const actionPromptButtonClicked = (ev) => {
    const currentUniqid = FormControls.uniqid;
    const modal = ev.target.closest('.actionPromptModal');
    // Opened by the diocesan patron editor: the row goes to its state, and the national code is not reached.
    if (modal?.dataset.patronTarget === 'diocesan') {
        addDiocesanPatronFromPrompt(modal);
        return;
    }
    const modalForm = modal.querySelector('form');
    const actionButtonId = ev.target.id;
    // Raw, not escapeHtml()'d: it is data — a `.value`, createEventKey()'s input and
    // an event_key lookup — never markup. Escaping it turned "d'Arc" into the literal
    // text "d&#x27;Arc" in the name field and minted `DXArc` in the event key.
    const liturgicalEventInputVal = modalForm.querySelector('.existingLiturgicalEventName').value;
    const eventKey = actionButtonId === 'newLiturgicalEventExNovoButton' ? '' : liturgicalEventInputVal;
    console.log('actionPromptButtonClicked! actionButtonId = <', actionButtonId, '>, liturgicalEventInputVal = <', liturgicalEventInputVal, '>, eventKey = <', eventKey, '>');

    // Retrieve existing liturgical event from collection
    let existingLiturgicalEvent;
    try {
        existingLiturgicalEvent = retrieveExistingLiturgicalEvent(actionButtonId, eventKey);
    } catch (error) {
        console.error('Failed to retrieve liturgical event:', error);
        toastr["error"](
            error.message + '. Please ensure the liturgical event is translated via the Weblate translation server before proceeding.',
            "Missing Translation Data"
        );
        bootstrap.Modal.getInstance(modal).hide();
        return;
    }

    // Configure form settings and get property to change (if applicable)
    const propertyToChange = configureFormSettings(actionButtonId, modal);

    // Create form row with appropriate data
    const {fragment, controlsRow} = createFormRowWithEvent(
        existingLiturgicalEvent,
        eventKey,
        liturgicalEventInputVal,
        currentUniqid
    );

    // Append to DOM and close modal
    document.querySelector('.regionalNationalDataForm').append(fragment);
    bootstrap.Modal.getInstance(modal).hide();

    // Set row action and property attributes
    controlsRow.setAttribute('data-action', FormControls.action);
    if (FormControls.action === RowAction.SetProperty) {
        console.log('propertyToChange is of type ' + typeof propertyToChange + ' and has a value of ' + propertyToChange);
        controlsRow.setAttribute('data-prop', propertyToChange);
    }

    // Setup localization inputs for multiple locales
    setupLocalizationInputs(actionButtonId, propertyToChange, controlsRow, currentUniqid);

    // Initialize and configure form fields
    initializeColorMultiselect(controlsRow, actionButtonId);
    configureCommonMultiselect(controlsRow, currentUniqid);
    configureGradeField(controlsRow, currentUniqid);

    // Populate fields with existing event data
    populateExistingEventData(eventKey, existingLiturgicalEvent, controlsRow, currentUniqid);

    // Enable serialize button
    enableSerializeButton();
}


/**
 * Handles the deletion of a regional/national calendar from the API.
 *
 * This function manages the deletion of the regional/national calendar from the API.
 * It checks if the currently selected calendar is present in the list of calendars.
 * If it is, it sends a request to delete the calendar and resets the form.
 *
 * The function also updates the global metadata and resets the form inputs.
 *
 * The function handles form validation, error handling, and updates to the global
 * metadata after a successful delete. It sets the request method to DELETE,
 * the API.category based on the current selected calendar, and the API.key based
 * on the current selected calendar.
 */
/**
 * Drop a deleted wider region or national calendar from the page's metadata.
 *
 * @param {string} category - 'widerregion' or 'nation'
 * @param {string} key - the calendar's id
 */
const forgetRegionalCalendarMetadata = (category, key) => {
    if (category === 'widerregion') {
        LitCalMetadata.wider_regions = LitCalMetadata.wider_regions.filter(el => widerRegionKey(el) !== key);
        LitCalMetadata.wider_regions_keys = LitCalMetadata.wider_regions_keys.filter(el => el !== key);
    } else if (category === 'nation') {
        LitCalMetadata.national_calendars = LitCalMetadata.national_calendars.filter(el => el.calendar_id !== key);
        LitCalMetadata.national_calendars_keys = LitCalMetadata.national_calendars_keys.filter(el => el !== key);
    }
};

const deleteCalendarConfirmClicked = () => {
    // Check authentication before allowing delete
    if (!requireAuth(deleteCalendarConfirmClicked)) {
        return;
    }

    document.querySelector('#overlay').classList.remove('hidden');

    const removeCalendarDataPrompt = document.querySelector('#removeCalendarDataPrompt');
    bootstrap.Modal.getInstance(removeCalendarDataPrompt).hide();

    API.category = document.querySelector('.regionalNationalCalendarName').dataset.category;
    API.key = document.querySelector('.regionalNationalCalendarName').value;
    const baseHeaders = new Headers({
        'Accept': 'application/json'
    });
    if (API.locale) {
        baseHeaders.append('Accept-Language', API.locale.replaceAll('_', '-'));
    }

    // The calendar the user confirmed: a delete resumed after a sign-in goes nowhere else.
    const confirmedPath = API.path;
    const confirmedId = `${API.category}/${API.key}`;
    const confirmedCategory = API.category;
    const confirmedKey = API.key;
    // The load the confirmed form came from: a later load, even of the same calendar, owns the form.
    const confirmedLoad = RegionalLoadSeq;
    const makeDeleteRequest = () => makeAuthenticatedRequest('DELETE', confirmedPath, { headers: baseHeaders });

    // Wrap the entire delete flow so retry after login goes through all handlers
    const runDeleteFlow = () => {
        if (writeTargetChanged(confirmedPath, confirmedId, 'Delete not resumed')) {
            return Promise.resolve();
        }
        return makeDeleteRequest().then(async response => {
            // Handle auth errors - pass low-level request and full flow separately
            if (response.status === 401 || response.status === 403) {
                return await handleAuthError(response, makeDeleteRequest, runDeleteFlow);
            }
            return response;
        }).then(response => handleDeleteResponse(response, () => {
            forgetRegionalCalendarMetadata(confirmedCategory, confirmedKey);
            // Another calendar chosen meanwhile, or a later load, keeps its form: only the deleted one is cleared.
            if (API.path !== confirmedPath || RegionalLoadSeq !== confirmedLoad) {
                return;
            }
            switch ( confirmedCategory ) {
                case 'widerregion':
                    clearWiderRegionLabels();
                    break;
                case 'nation': {
                    document.querySelector('#nationalCalendarSettingsForm').reset();
                    document.querySelector('#publishedRomanMissalList').innerHTML = '';
                    const localeOptions = Object.entries(AvailableLocalesWithRegion).map(([localeIso, localeDisplayName]) => {
                        return `<option value="${localeIso}">${localeDisplayName}</option>`;
                    });
                    document.querySelector('#nationalCalendarLocales').innerHTML = localeOptions.join('\n');
                    document.querySelector('.currentLocalizationChoices').innerHTML = localeOptions.join('\n');
                    $('#nationalCalendarLocales').multiselect('rebuild');

                    document.querySelectorAll('.regionalNationalSettingsForm .form-select:not([multiple])').forEach(formSelect => {
                        formSelect.value = '';
                        formSelect.dispatchEvent(new CustomEvent('change', {
                            bubbles: true,
                            cancelable: true
                          }));
                    });
                    break;
                }
            }

            document.querySelector('#removeExistingCalendarDataBtn').disabled = true;
            document.querySelector('#removeCalendarDataPrompt')?.remove();
            document.querySelector('.regionalNationalCalendarName').value = '';
            document.querySelector('.regionalNationalDataForm').innerHTML = '';
            // The emptied form holds no calendar: Save waits for the next load.
            ++RegionalLoadSeq;
            // Clear API state so auth:login handler doesn't act on deleted calendar
            API.clear();
        }, Messages['Calendar deleted'].replace('%s', confirmedId)
        )).catch(error => {
            console.error(error);
            // Show user-facing feedback for unexpected errors (404, 500, network failures, etc.)
            const statusText = error?.status ? `${error.status} ${error.statusText || 'Error'}` : 'Network error';
            toastr["error"](statusText, Messages['Error']);
        }).finally(() => {
            document.querySelector('#overlay').classList.add('hidden');
        });
    };

    // Start the delete flow
    runDeleteFlow();
}


/**
 * Builds national calendar payload structure
 * @returns {Object} National calendar payload with litcal, settings, and metadata
 */
const buildNationalCalendarPayload = () => {
    API.key = document.querySelector('#nationalCalendarName').value;
    API.locale = document.querySelector('.currentLocalizationChoices').value;
    // Option order is already broadest first (fillWiderRegionsControl), which is the order the API applies.
    const widerRegions = Array.from(document.querySelector('#associatedWiderRegions').selectedOptions, ({ value }) => value);
    const selectedLocales = document.querySelector('#nationalCalendarLocales').selectedOptions;
    const holydaysSelect = document.querySelector('#nationalCalendarSettingHolydays');
    const holydays = holydaysOfObligationSetting(
        Array.from(holydaysSelect.options, ({ value }) => value),
        Array.from(holydaysSelect.selectedOptions, ({ value }) => value),
        storedHolydaysOfObligation
    );

    return {
        litcal: [],
        settings: settingsToSave(storedNationalSettings, {
            epiphany: document.querySelector('#nationalCalendarSettingEpiphany').value,
            ascension: document.querySelector('#nationalCalendarSettingAscension').value,
            corpus_christi: document.querySelector('#nationalCalendarSettingCorpusChristi').value,
            eternal_high_priest: document.querySelector('#nationalCalendarSettingHighPriest').checked,
            holydays_of_obligation: holydays,
            ...Object.fromEntries(Object.entries(NATIONAL_OPTIONAL_SETTING_FIELDS).map(
                ([setting, selector]) => [setting, document.querySelector(selector).value]
            ))
        }),
        metadata: {
            nation: API.key,
            wider_regions: widerRegions,
            missals: Array.from(document.querySelectorAll('#publishedRomanMissalList li')).map(el => el.textContent),
            locales: Array.from(selectedLocales).map(({ value }) => value)
        },
        i18n: {}
    };
};

/**
 * Builds wider region calendar payload structure
 * @returns {Object} Wider region calendar payload with litcal, national_calendars, and metadata
 */
const buildWiderRegionPayload = () => {
    API.key = document.querySelector('#widerRegionCalendarName').value;
    API.locale = document.querySelector('.currentLocalizationChoices').value;
    const regionNamesLocalizedEng = new Intl.DisplayNames(['en'], { type: 'region' });
    const selectedLocales = document.querySelector('#widerRegionLocales').selectedOptions;
    const nationalCalendars = Array.from(selectedLocales).map(({ value }) => value).reduce((prev, curr) => {
        curr = curr.replaceAll('_', '-');
        const locale = new Intl.Locale(curr);
        console.log(`curr = ${curr}, nation = ${locale.region}`);
        prev[regionNamesLocalizedEng.of(locale.region)] = locale.region;
        return prev;
    }, {});

    // A prospective region being created brings its whole roster: some members
    // (Brunei, Eswatini, Mauritania) have no locale in the Locales list.
    const prospective = API.method === 'PUT' ? findProspectiveRegion(ProspectiveWiderRegions, API.key) : undefined;
    // An explicit `labels`, even `{}`, replaces the stored ones (API #1018), so a PATCH
    // always sends them: clearing every field clears the region's labels. A new region
    // (PUT) has none stored, and omits them when none is filled. Without a mounted
    // label block (e.g. after a failed load) nothing is known about the labels, so
    // they are omitted and the API keeps the stored ones.
    const labelsMounted = document.querySelector('#widerRegionLabels') !== null;
    const labels = widerRegionLabelsToSave();
    const sendLabels = labelsMounted && (API.method === 'PATCH' || Object.keys(labels).length > 0);

    return {
        litcal: [],
        national_calendars: widerRegionNationalCalendars(
            prospective
                ? prospective.roster
                // An existing region keeps the members no offered locale could select.
                : membersWithoutOfferedLocale(loadedWiderRegionMembers, Object.keys(AvailableLocalesWithRegion)),
            nationalCalendars,
        ),
        metadata: {
            locales: Array.from(selectedLocales).map(({ value }) => value),
            wider_region: API.key,
            ...(sendLabels ? { labels } : {}),
        },
        i18n: {}
    };
};

/**
 * Processes form rows to build liturgical calendar data
 * @param {Object} payload - The payload object to populate
 * @returns {Object} Updated payload with litcal array and i18n data
 */
const buildLitcalDataFromRows = (payload) => {
    // One entry per declared locale, not just the current localization: the rows below only add
    // the locales they carry a name input for, so a calendar with no event rows would otherwise
    // send fewer locales than metadata.locales and be refused.
    payload.i18n = emptyTranslations(payload.metadata.locales);
    payload.i18n[API.locale] ??= {};

    const rows = document.querySelectorAll('.regionalNationalDataForm .row');
    rows.forEach(row => {
        const { action } = row.dataset;
        console.log(`action = ${action}`);

        let rowData = {
            liturgical_event: {},
            metadata: { action }
        };

        if (action === RowAction.SetProperty) {
            rowData.metadata.property = row.dataset.prop;
        }
        saveNameKey(row, action, rowData.liturgical_event, rowData.metadata.property);

        console.log('collecting payload properties', payloadProperties[action], ' based on action', action);
        payloadProperties[action].forEach(prop => {
            const propClass = '.litEvent' + snakeCaseToPascalCase(prop);
            console.log('transforming', prop, 'to Pascal Case: ', propClass);
            const propEl = row.querySelector(propClass);
            if (propEl) {
                let val = propEl.value;
                if (integerProperties.includes(prop)) {
                    val = parseInt(val);
                }
                if (metadataProperties.includes(prop)) {
                    rowData.metadata[prop] = val;
                } else {
                    if (propEl.tagName === 'SELECT' && propEl.multiple) {
                        const selectedOptions = Array.from(propEl.selectedOptions);
                        val = selectedOptions.map(({ value }) => value);
                    }
                    if ('name' === prop) {
                        if (
                            action !== RowAction.SetProperty
                            || (action === RowAction.SetProperty && rowData.metadata.property === 'name')
                        ) {
                            const eventKey = escapeHtml(rowNameKey(row, row.querySelector('.litEventEventKey').value));
                            payload.i18n[API.locale][eventKey] = val;
                            // The names live in the i18n data, but the API's schema still wants a renaming
                            // setProperty row to carry its name in the calendar's own locale.
                            if (action === RowAction.SetProperty) {
                                rowData.liturgical_event.name = val;
                            }

                            // Find all input elements with the data-locale attribute
                            const localeInputs = row.querySelectorAll('input[data-locale]');
                            localeInputs.forEach(el => {
                                const locale = el.dataset.locale;
                                const value = el.value;

                                // Ensure the locale object exists
                                if (false === payload.i18n.hasOwnProperty(locale)) {
                                    payload.i18n[locale] = {};
                                }

                                payload.i18n[locale][eventKey] = value;
                            });
                        }
                    } else {
                        rowData.liturgical_event[prop] = val;
                    }
                }
            } else {
                console.warn(`No element found in current row for ${propClass}`);
            }
        });

        console.log('rowData so far:', rowData);

        // Handle proper readings for createNew action
        if (action === RowAction.CreateNew && rowData.liturgical_event.common.includes('Proper')) {
            rowData.liturgical_event.readings = {
                first_reading: row.querySelector('.litEventReadings_first_reading').value,
                responsorial_psalm: row.querySelector('.litEventReadings_responsorial_psalm').value,
                gospel_acclamation: row.querySelector('.litEventReadings_gospel_acclamation').value,
                gospel: row.querySelector('.litEventReadings_gospel').value
            };
            if (row.querySelector('.litEventReadings_second_reading').value !== '') {
                rowData.liturgical_event.readings.second_reading = row.querySelector('.litEventReadings_second_reading').value;
            }
        }

        // Handle optional metadata fields
        const litEventSinceYearEl = row.querySelector('.litEventSinceYear');
        if (litEventSinceYearEl) {
            const sinceYear = parseInt(litEventSinceYearEl.value);
            if (sinceYear > 1582 && sinceYear <= 9999) {
                rowData.metadata.since_year = sinceYear;
            }
        }

        const litEventUntilYearEl = row.querySelector('.litEventUntilYear');
        if (litEventUntilYearEl) {
            const untilYear = parseInt(litEventUntilYearEl.value);
            if (untilYear >= 1970 && untilYear <= 9999) {
                rowData.metadata.until_year = untilYear;
            }
        }

        const litEventDecreeUrlEl = row.querySelector('.litEventDecreeURL');
        if (litEventDecreeUrlEl) {
            const decreeUrl = litEventDecreeUrlEl.value.trim();
            if (decreeUrl !== '') {
                rowData.metadata.url = decreeUrl;
            }
        }

        const litEventDecreeLangsEl = row.querySelector('.litEventDecreeLangs');
        if (litEventDecreeLangsEl) {
            const decreeLangs = litEventDecreeLangsEl.value.trim();
            if (decreeLangs !== '') {
                rowData.metadata.url_lang_map = decreeLangs.split(',')
                    .map(pair => pair.trim())
                    .filter(pair => pair !== '')
                    .reduce((prevVal, curVal) => {
                        const assoc = curVal.split('=').map(part => part.trim());
                        if (assoc.length === 2 && assoc[0] !== '' && assoc[1] !== '') {
                            prevVal[assoc[0]] = assoc[1];
                        }
                        return prevVal;
                    }, {});
            }
        }

        saveRowMetadata(row, rowData.metadata);

        payload.litcal.push(rowData);
    });

    return payload;
};

/**
 * Whether the national or wider region form can be saved, checked before any request (API #1256). A whole-calendar
 * save is refused for what the API would refuse in a row: a patronage or a change of grade without a reason, a
 * decree with an authority alone or a protocol that starts with "Prot", a move with neither missal nor decree. A
 * translation-only save is refused only for its editable fields. The control at fault is marked and focused, and
 * the reason is shown.
 *
 * @param {boolean} structural - Whether the save sends the rows themselves, not only translations.
 * @returns {boolean}
 */
const regionalFormRowsValid = (structural) => {
    const form = document.querySelector('.regionalNationalDataForm');
    if (form === null) {
        return true;
    }
    clearRowProblems(form);
    const found = findRowProblem(form, { structural });
    if (found === null) {
        return true;
    }
    const message = found.message === null ? (found.control?.validationMessage ?? '') : Messages[found.message];
    if (found.control) {
        markRowProblem(found.control, message);
        found.control.focus();
    }
    toastr['error'](message, Messages['Error']);
    return false;
};

/**
 * TODO: define payload classes for the various possible scenarios
 *
 * The following event handle is used to serialize the data from the wider region or national
 * calendar forms for submission to the API. The event handler receives the jQuery event object as
 * an argument, and prepares a JSON object as the payload with the following structure:
 *
 * The litcal object contains the liturgical events defined for the calendar.
 * litcal is an array of objects, each containing the information about a
 * single event in the calendar.
 * The object structure of the entries for the litcal array depend on the action being taken:
 *
 * - makePatron (will generally take a liturgical event that is already defined in the General Roman Calendar and allow to override the name and grade to indicate patronage):
 *      {
 *          "liturgical_event": {
 *              "event_key": string,
 *              "name": string,
 *              "grade": number
 *          },
 *          "metadata": {
 *              "action": "makePatron"
 *          }
 *     }[]
 *
 * - setProperty (takes a liturgical event that is already defined in the General Roman Calendar and overrides the specified property of the liturgical event)
 *      {
 *          "liturgical_event": {
 *              "event_key": string,
 *              "name": string,      // if metadata.property = 'name'
 *              "grade": number,     // if metadata.property = 'grade'
 *          },
 *          "metadata": {
 *              "action": "setProperty",
 *              "property": string
 *          }
 *     }[]
 *
 * - moveEvent (takes a liturgical event that is already defined in the General Roman Calendar and moves it to a different date)
 *      {
 *          "liturgical_event": {
 *              "event_key": string,
 *              "name": string,
 *              "day": number,
 *              "month": number,
 *              "missal": string,
 *              "reason": string
 *          },
 *          "metadata": {
 *              "action": "moveEvent"
 *          }
 *     }[]
 *
 * - createNew (creates a new fixed date liturgical event for the wider region or national calendar)
 *      - createNew with common=Proper
 *      {
 *          "liturgical_event": {
 *              "event_key": string,
 *              "name": string,
 *              "color": string[],
 *              "grade": number,
 *              "day": number,
 *              "month": number,
 *              "common": [ "Proper" ],
 *              "readings": {
 *                  "first_reading": string,
 *                  "second_reading": string (optional),
 *                  "responsorial_psalm": string,
 *                  "gospel_acclamation": string,
 *                  "gospel": string
 *              }
 *          },
 *          "metadata": {
 *              "action": "createNew"
 *          }
 *     }[]
 *
 *     - createNew without common=Proper
 *      {
 *          "liturgical_event": {
 *              "event_key": string,
 *              "name": string,
 *              "color": string[],
 *              "grade": number,
 *              "day": number,
 *              "month": number,
 *              "common": string[]
 *          },
 *          "metadata": {
 *              "action": "createNew"
 *          }
 *     }[]
 *   N.B. For the createNew action, if the liturgical event is mobile, the "day" and "month" properties will be omitted,
 *          and a "strtotime" property of type string will be added to the liturgical_event object.
 *
 *   N.B. For any action, if since_year, until_year, url, or url_lang_map are defined, they will be added to the metadata object:
 *          - metadata.since_year,
 *          - metadata.until_year,
 *          - metadata.url,
 *          - metadata.url_lang_map
*/
const serializeRegionalNationalDataClicked = (ev) => {
    // The form may still show the calendar chosen before API.path's: only the current load's is saved.
    if (!regionalFormReady()) {
        console.warn('serializeRegionalNationalDataClicked: the calendar chosen has not loaded yet; nothing saved.');
        return;
    }

    // Check authentication before allowing write operations
    if (!requireAuth(() => serializeRegionalNationalDataClicked(ev))) {
        return;
    }

    // Save is disabled while a new national calendar declares an unsupported locale, but
    // the check is repeated here: it is the last point before the PUT is serialized.
    if (ev.target.dataset.category === 'nation') {
        checkNewNationalCalendarLocales();
        if (unofficialLocalesSelected.length > 0) {
            toastr['error'](unofficialLocalesMessage(unofficialLocalesSelected), Messages['Missing Translations'])
                .attr('data-toast-type', 'unofficial-locales');
            return;
        }
    }

    // Last guard: the API answers 422 to a wider region calendar without events.
    if (saveBlockedForMissingEvents(ev.target.dataset.category, document.querySelectorAll('.regionalNationalDataForm .row').length)) {
        refreshMissingEventsRule();
        toastr['error'](Messages['Add at least one liturgical event before saving'], Messages['Error']);
        return;
    }

    // A wider region editor with translation rights only saves names, and cannot change the rows (#1256 review).
    if (!regionalFormRowsValid(!(API.category === 'widerregion' && !editsWholeWiderRegion(CalendarEditRights, API.key)))) {
        return;
    }

    document.querySelector('#overlay').classList.remove('hidden');

    try {
        API.category = ev.target.dataset.category;

        // Build payload based on calendar category
        let payload;
        switch (API.category) {
            case 'nation':
                payload = buildNationalCalendarPayload();
                break;
            case 'widerregion':
                payload = buildWiderRegionPayload();
                break;
        }

        // Process form rows to populate liturgical calendar data
        payload = buildLitcalDataFromRows(payload);

        console.log('payload so far:', payload);
        const finalPayload = API.category === 'nation'
            ? Object.freeze(new NationalCalendarPayload(payload.litcal, payload.settings, payload.metadata, payload.i18n))
            : Object.freeze(new WiderRegionPayload(payload.litcal, payload.national_calendars, payload.metadata, payload.i18n));

        const baseHeaders = new Headers({
            'Content-Type': 'application/json',
            'Accept': 'application/json'
        });
        if (API.locale) {
            baseHeaders.append('Accept-Language', API.locale.replaceAll('_', '-'));
        }

        if (API.category === 'widerregion' && !editsWholeWiderRegion(CalendarEditRights, API.key)) {
            saveOwnWiderRegionLocales(JSON.parse(JSON.stringify(finalPayload.i18n)), baseHeaders, { path: API.path, locales: [] });
            return;
        }

        // The calendar this save was made for: a save resumed after a sign-in goes nowhere else.
        const confirmedPath = API.path;
        const confirmedMethod = API.method;
        const confirmedId = `${API.category}/${API.key}`;
        const makeRequest = () => makeAuthenticatedRequest(confirmedMethod, confirmedPath, {
            body: finalPayload,
            headers: baseHeaders
        });

        console.log('we are ready to make the request');
        console.log('final payload:', finalPayload);
        console.log('json stringified payload:', JSON.stringify(finalPayload));

        // Wrap the entire save flow so retry after login goes through all handlers
        const runSaveFlow = () => {
            if (writeTargetChanged(confirmedPath, confirmedId, 'Save not resumed')) {
                return Promise.resolve();
            }
            return makeRequest()
            .then(async firstResponse => {
                // Handle auth errors - pass low-level request and full flow separately. A request
                // retried after a session refresh is answered like a first one: checked, then parsed.
                const response = (firstResponse.status === 401 || firstResponse.status === 403)
                    ? await handleAuthError(firstResponse, makeRequest, runSaveFlow)
                    : firstResponse;
                if (!response.ok) {
                    return response.json().then(err => { throw err; });
                }
                return response.json();
            })
            .then(data => {
                console.log('Data returned from save action:', data);
                // This handler serves wider regions too (see the category switch above),
                // so the confirmation has to name the category actually being saved.
                const appliedMessage = confirmedId.startsWith('widerregion/')
                    ? Messages['Wider region saved']
                    : Messages['National calendar saved'];
                const outcome = describeWriteOutcome(data, Messages, appliedMessage);
                toastr[outcome.severity](outcome.message, outcome.applied ? Messages['Success'] : Messages['Pending Review']);
            })
            .catch(error => {
                // Handle different error response shapes (RFC 9110 Problem Details, custom API format, simple format)
                const status = error && error.status ? `${error.status}: ` : '';
                const body = extractErrorMessage(error);
                toastr["error"](status + body, Messages['Error']);
            }).finally(() => {
                document.querySelector('#overlay').classList.add('hidden');
            });
        };

        // Start the save flow
        runSaveFlow();
    } catch (error) {
        console.error('Error building calendar payload:', error);
        toastr["error"](error.message || 'Failed to build calendar data', Messages['Error']);
        document.querySelector('#overlay').classList.add('hidden');
    }
}

/**
 * Diocesan Calendar interactions
 */

/**
 * Sets focus on the first tab of the diocesan calendar definition form with non-empty data.
 */
const setFocusFirstTabWithData = () => {
    document.querySelectorAll('#diocesanCalendarDefinitionCardLinks li').forEach(el => el.classList.remove('active'));
    const firstInputWithNonEmptyValue = Array.from(document.querySelectorAll('.carousel-item form .litEventName')).find(el => el.dataset.valuewas !== '');
    if (!firstInputWithNonEmptyValue) {
        return;
    }
    const parentCarouselItem = firstInputWithNonEmptyValue.closest('.carousel-item');
    const itemIndex = Array.from(document.querySelectorAll('.carousel-item')).indexOf(parentCarouselItem);
    const carouselElement = document.querySelector('.carousel');
    const carousel = bootstrap.Carousel.getInstance(carouselElement);
    carousel.to(itemIndex);
    document.querySelector(`#diocesanCalendarDefinitionCardLinks li:nth-child(${itemIndex+2})`).classList.add('active');
}

/** The wider region the form is editing, without the ` - locale` suffix its input may carry. */
const currentWiderRegion = () => (document.querySelector('#widerRegionCalendarName')?.value ?? '').split(' - ')[0];

/**
 * ISO codes of the loaded wider region's member nations, from its `national_calendars`.
 * Set when a wider region loads; empty for one being created.
 * @type {string[]}
 */
let loadedWiderRegionMembers = [];

/**
 * Wider region membership as far as the page can know it: the region's roster
 * (from /calendars, or the loaded region file on an API that does not publish
 * it), and every region each nation belongs to, declared or by a roster. See
 * WiderRegionMembership in widerRegionEditRights.js.
 *
 * @returns {import('./widerRegionEditRights.js').WiderRegionMembership}
 */
const widerRegionMembership = () => {
    const region = (LitCalMetadata.wider_regions ?? []).find(candidate => widerRegionKey(candidate) === currentWiderRegion());
    return {
        members: widerRegionRoster(region) ?? loadedWiderRegionMembers,
        declaredRegions: widerRegionsByNation(LitCalMetadata.national_calendars, LitCalMetadata.wider_regions)
    };
};

/**
 * Lock whatever the caller may not change in a wider region: for an editor of a
 * national calendar (rather than of the region, or a global admin), everything
 * except the region's translations into their own nation's locales, and the
 * Locales options of other nations. Such an editor cannot change the region's
 * labels at all (lockWiderRegionLabels()). See widerRegionEditRights.js.
 *
 * Re-applied after every rebuild of the translation inputs or the label fields,
 * since a rebuild recreates them enabled.
 */
const applyWiderRegionEditRights = () => {
    if (API.category !== 'widerregion') return;
    const region = currentWiderRegion();
    if (region === '' || editsWholeWiderRegion(CalendarEditRights, region)) {
        document.querySelector('#widerRegionEditRightsNotice')?.classList.add('d-none');
        return;
    }
    lockWiderRegionLabels();

    const membership = widerRegionMembership();
    const localesSelect = document.querySelector('#widerRegionLocales');
    if (localesSelect) {
        Array.from(localesSelect.options).forEach(option => {
            option.disabled = !editsWiderRegionLocale(CalendarEditRights, region, option.value, membership);
        });
        $(localesSelect).multiselect('rebuild');
    }

    const current = document.querySelector('.currentLocalizationChoices')?.value ?? '';
    document.querySelectorAll('#widerRegionForm input, #widerRegionForm select, #widerRegionForm textarea, #widerRegionForm button')
        .forEach(el => {
            const locale = el.matches('input[data-locale]')
                ? el.dataset.locale
                : (el.classList.contains('litEventName') ? current : null);
            el.disabled = !(locale !== null && editsWiderRegionLocale(CalendarEditRights, region, locale, membership));
        });
    document.querySelectorAll('.litcalActionButton').forEach(btn => btn.disabled = true);
    const removeBtn = document.querySelector('#removeExistingCalendarDataBtn');
    if (removeBtn) removeBtn.disabled = true;

    const own = Array.from(localesSelect?.selectedOptions ?? [])
        .map(({ value }) => value)
        .filter(locale => editsWiderRegionLocale(CalendarEditRights, region, locale, membership));
    const notice = document.querySelector('#widerRegionEditRightsNotice');
    if (notice) {
        notice.textContent = own.length > 0
            ? Messages['Wider region translations only'].replace('%s', own.join(', '))
            : Messages['Wider region no own translations'];
        notice.classList.remove('d-none');
    }
};

/**
 * For an editor who may not edit the whole region, every label field is read-only:
 * labels are written only by the whole-region PUT/PATCH (`metadata.labels`), and such
 * an editor saves through saveOwnWiderRegionLocales(), whose per-locale PUTs carry
 * translations only (API #1018), so a label they typed would be silently dropped.
 */
const lockWiderRegionLabels = () => {
    document.querySelectorAll('#widerRegionLabels [data-label-key]').forEach(input => {
        input.disabled = true;
        input.title = Messages['Wider region labels whole region only'];
    });
};

/**
 * Report the locales a per-locale wider-region save has sent: one toast for those applied, and
 * one for each left for review, so a pending review does not hide an applied write. Nothing is
 * shown when none was sent.
 *
 * @param {Array<{locale: string, data: Object}>} results - the API's answer for each locale sent
 */
const reportLocaleOutcomes = (results) => {
    const applied = results.filter(({ data }) => describeWriteOutcome(data, Messages, '').applied);
    if (applied.length > 0) {
        const locales = applied.map(({ locale }) => locale).join(', ');
        toastr['success'](Messages['Wider region translations saved'].replace('%s', locales), Messages['Success']);
    }
    // Each locale left for review says so with its own batch, naming the locale.
    results.filter(result => !applied.includes(result)).forEach(({ locale, data }) => {
        const outcome = describeWriteOutcome(data, Messages, '');
        toastr[outcome.severity](`${locale}: ${outcome.message}`, Messages['Pending Review']);
    });
};

/**
 * A national calendar editor's save of a wider region: one
 * `PUT /data/widerregion/{region}/{locale}` per locale they may write, with the
 * translations the whole-region save collected. The whole-region PATCH is not
 * theirs to send.
 *
 * @param {Object<string, Object<string, string>>} i18n
 * @param {Headers} headers
 * @param {{ path: string, locales: string[] }} earlier the region's API path when the save was
 *     asked for, and the locales a save interrupted for a sign-in already sent (and reported),
 *     which are not sent again
 */
const saveOwnWiderRegionLocales = async (i18n, headers, earlier) => {
    const regionKey = API.key;
    const writes = localeWrites(withoutLocales(i18n, earlier.locales), CalendarEditRights, regionKey, widerRegionMembership());
    const results = [];
    const saved = [...earlier.locales];
    try {
        if (writes.length === 0) {
            toastr['warning'](Messages['Wider region nothing to save'], Messages['Warning']);
            return;
        }
        for (const { locale, names } of writes) {
            const makeRequest = () => makeAuthenticatedRequest('PUT', `${earlier.path}/${locale}`, { body: names, headers });
            let response = await makeRequest();
            // As the whole-region save does: a 401 refreshes the session and retries this
            // PUT. If a sign-in is needed, the save resumes with the locales not yet saved:
            // sending a saved one again could overwrite an edit made since.
            if (response.status === 401 || response.status === 403) {
                response = await handleAuthError(response, makeRequest, () => {
                    // Resumed only for the region it was asked for, not one chosen meanwhile.
                    // What was saved before the interruption was reported when it paused.
                    if (writeTargetChanged(earlier.path, `widerregion/${regionKey}`, 'Save not resumed')) {
                        return;
                    }
                    document.querySelector('#overlay').classList.remove('hidden');
                    saveOwnWiderRegionLocales(i18n, headers, { path: earlier.path, locales: [...saved] });
                });
            }
            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw Object.assign(data, { status: response.status });
            }
            saved.push(locale);
            results.push({ locale, data });
        }
        reportLocaleOutcomes(results);
    } catch (error) {
        // The locales accepted before the failure stay saved: say so with the error, also when
        // the save pauses for a sign-in that may never come (a dismissed prompt). A resumed save
        // reports only the locales it sends itself.
        reportLocaleOutcomes(results);
        const status = error && error.status ? `${error.status}: ` : '';
        toastr['error'](status + extractErrorMessage(error), Messages['Error']);
    } finally {
        document.querySelector('#overlay').classList.add('hidden');
    }
};

/**
 * Rebuilds the other localization input fields for the given localization list.
 * This method is used when the user changes the primary localization of the calendar.
 *
 * @param {Array<string>} otherLocalizations - A list of localization codes that are not the primary localization.
 * @returns {void}
 */
const refreshOtherLocalizationInputs = (otherLocalizations) => {
    const previousValues = resetOtherLocalizationInputs();
    console.log('stored previousValues as follows:', previousValues);
    switch (API.category) {
        case 'diocese': {
            Array.from(document.querySelectorAll('.litEventName')).filter(el => el.dataset.valuewas !== '').forEach(el => {
                const otherLocalizationsInputs = otherLocalizations.map(localization => translationTemplate(API.path, localization, el));
                el.insertAdjacentHTML('afterend', otherLocalizationsInputs.join(''));
            });
            break;
        }
        default: {
            Array.from(document.querySelectorAll('.litEventName')).filter(el => {
                const closestRow = el.closest('.row');
                return (
                    closestRow.querySelector('.litEventEventKey')
                    && (
                        [
                            RowAction.CreateNew,
                            RowAction.CreateNewFromExisting,
                            RowAction.MakePatron,
                            RowAction.MakeDoctor
                        ].includes(closestRow.dataset.action)
                        || (closestRow.dataset.action === RowAction.SetProperty && closestRow.dataset.prop === 'name')
                    )
                );
            }).forEach(el => {
                const otherLocalizationsInputs = otherLocalizations.map(localization => translationTemplate(API.path, localization, el));
                el.insertAdjacentHTML('afterend', otherLocalizationsInputs.join(''));
                let currentEl = el;
                while (currentEl.nextSibling) {
                    currentEl = currentEl.nextSibling;
                    const inputEl = currentEl.querySelector('input');
                    if (inputEl.value === '' && previousValues.has(inputEl.id)) {
                        inputEl.value = previousValues.get(inputEl.id);
                    }
                }
            });
        }
    }
    // The inputs were just recreated enabled.
    applyWiderRegionEditRights();
}

/**
 * Resets the localization input fields for liturgical event names.
 *
 * This function iterates over all elements with the class 'litEventName',
 * and removes any sibling elements that follow each 'litEventName' element.
 * This effectively clears any localization inputs that were previously
 * added after these elements, ensuring a clean state for localization input.
 */
const resetOtherLocalizationInputs = () => {
    const previousValues = new Map();
    Array.from(document.querySelectorAll('.litEventName')).forEach(el => {
        while (el.nextElementSibling) {
            const inputEl = el.nextElementSibling.querySelector('input');
            if (inputEl && inputEl.value !== '') {
                console.log('nextSibling input.id:', inputEl.id, 'nextSibling input.value:', inputEl.value);
                previousValues.set(inputEl.id, inputEl.value);
            }
            el.nextElementSibling.remove();
        }
    });
    return previousValues;
}

/**
 * Configures date field settings based on event type
 * @param {Object} liturgical_event - The liturgical event object
 */
const configureDateFieldsForEvent = (liturgical_event) => {
    if (liturgical_event.hasOwnProperty('strtotime')) {
        FormControls.settings.dayField = false;
        FormControls.settings.monthField = false;
        FormControls.settings.strtotimeFieldShow = true;
    } else {
        FormControls.settings.dayField = true;
        FormControls.settings.monthField = true;
        FormControls.settings.strtotimeFieldShow = false;
    }
};

/**
 * Grade configuration mapping for carousel items
 */
const gradeConfig = {
    [Rank.SOLEMNITY]: {
        selector: '#carouselItemSolemnities',
        title: Messages['Other Solemnity']
    },
    [Rank.FEAST]: {
        selector: '#carouselItemFeasts',
        title: Messages['Other Feast']
    },
    [Rank.MEMORIAL]: {
        selector: '#carouselItemMemorials',
        title: Messages['Other Memorial']
    },
    [Rank.OPTIONALMEMORIAL]: {
        selector: '#carouselItemOptionalMemorials',
        title: Messages['Other Optional Memorial']
    }
};

/**
 * Ensures enough form rows exist for the grade and returns the target row
 * @param {number} grade - The liturgical grade (Rank enum value)
 * @param {number} formRowNum - The target row number
 * @returns {HTMLElement} The target row element
 */
const ensureRowsExistForGrade = (grade, formRowNum) => {
    const config = gradeConfig[grade];
    if (!config) {
        throw new Error(`Unknown grade: ${grade}`);
    }

    const formSelector = `${config.selector} form`;
    const rowSelector = `${formSelector} .row`;
    const numLastRow = document.querySelectorAll(rowSelector).length - 1;

    if (formRowNum > numLastRow) {
        const numMissingRows = formRowNum - numLastRow;
        FormControls.title = config.title;
        FormControls.settings.commonField = true;

        for (let i = 0; i < numMissingRows; i++) {
            document.querySelector(formSelector).insertAdjacentHTML('beforeend', FormControls.CreateDiocesanFormRow());
        }
    }

    return document.querySelectorAll(rowSelector)[formRowNum];
};

/**
 * Populates a row with liturgical event data
 * @param {HTMLElement} row - The row element to populate
 * @param {Object} liturgical_event - The liturgical event data
 * @param {Object} metadata - The event metadata
 */
const populateRowWithEventData = (row, liturgical_event, metadata) => {
    // Set name and event key
    row.querySelector('.litEventName').value = liturgical_event.name;
    row.querySelector('.litEventName').setAttribute('data-valuewas', liturgical_event.event_key);

    // Handle date fields (strtotime vs day/month)
    if (liturgical_event.hasOwnProperty('strtotime')) {
        if (row.querySelectorAll('.litEventStrtotime').length === 0) {
            convertToRelativeDateField(row, liturgical_event);
        }
        row.querySelector('.litEventStrtotime').value = liturgical_event.strtotime;
    } else {
        if (row.querySelectorAll('.litEventStrtotime').length > 0) {
            convertToFixedDateFields(row, liturgical_event);
        }
        row.querySelector('.litEventDay').value = liturgical_event.day;
        row.querySelector('.litEventMonth').value = liturgical_event.month;
    }

    // Set common multiselect
    if (Array.isArray(liturgical_event.common) && liturgical_event.common.length) {
        setCommonMultiselect(row, liturgical_event.common);
    }

    // Set color multiselect
    $(row.querySelector('.litEventColor')).multiselect({
        buttonWidth: '100%',
        buttonClass: 'form-select',
        templates: {
            button: '<button type="button" class="multiselect dropdown-toggle" data-bs-toggle="dropdown"><span class="multiselect-selected-text"></span></button>'
        }
    }).multiselect('deselectAll', false).multiselect('select', Array.isArray(liturgical_event.color) ? liturgical_event.color : []);

    // Set year bounds
    row.querySelector('.litEventSinceYear').value = metadata.since_year;
    if (metadata.hasOwnProperty('until_year')) {
        row.querySelector('.litEventUntilYear').value = metadata.until_year;
    } else {
        row.querySelector('.litEventUntilYear').min = metadata.since_year + 1;
    }
};

/**
 * Fetches one secondary localization of the calendar at `path`.
 *
 * The `response.ok` check matters more than it looks. These translations feed
 * TranslationData, from which refreshOtherLocalizationInputs() fills the
 * `input[data-locale]` fields, from which the save handler builds `payload.i18n`.
 * A problem+json error body parses perfectly well as JSON, so without this check a
 * failed fetch would be stored as if it were translations and the resulting blank
 * inputs would be saved as real — but empty — translation strings. Throwing instead
 * routes it to the caller's `.catch()`, which surfaces a toast.
 *
 * The message deliberately does not begin with the status code: the diocesan
 * `.catch()` swallows messages starting with '404' (its own already-handled
 * not-found case), which would silence a 404 from this endpoint too.
 *
 * `credentials: 'omit'` is required, not incidental. Only PUT/PATCH/DELETE on
 * `/data` are authenticated; GET is public and answers with
 * `Access-Control-Allow-Origin: *`, and browsers refuse to pair a wildcard ACAO
 * with a credentialed request. See CLAUDE.md, "API Communication".
 *
 * @param {string} path - The calendar's API path (`API.path`).
 * @param {string} localization - The locale to fetch, e.g. `fr_CA`.
 * @returns {Promise<Object>} The parsed localization data.
 */
const fetchLocalization = (path, localization) => fetchWithRetry(withClientKey(`${path}/${localization}`), {
    credentials: 'omit'
}).then(response => {
    // A locale the calendar declares but that has no translation file yet (Europe's
    // hu_HU, today) has nothing to load: its fields start empty, and the save that
    // fills them in creates the file. Treating it as a failed load instead would
    // keep Save disabled for the whole calendar, with no way to supply it.
    if (response.status === 404) {
        return {};
    }
    if (false === response.ok) {
        throw new Error(`Could not load the ${localization} translation (HTTP ${response.status} ${response.statusText})`);
    }
    return response.json();
});

/**
 * Forgets a diocesan calendar that a reload found deleted (404), so the form creates it anew.
 *
 * Nothing loaded before stands: a PUT save would otherwise write the previous locale's rows,
 * patron titles and other locales' names, or their cached translations, into the new calendar.
 * Nor does the metadata: while it lists the diocese, checkCalendarExists() says the calendar
 * exists, and an event entered would be taken for an update and never recorded. A successful
 * PUT lists the diocese again.
 *
 * @param {string} requestPath - the calendar's API path, whose cached translations are dropped
 */
const forgetDeletedDiocese = (requestPath) => {
    CalendarData = { litcal: [], i18n: {} };
    resetDiocesanCarouselForms();
    // Nor are its overrides of the national settings kept: a save would write them back.
    document.querySelector('#diocesanOverridesForm').reset();
    resetOtherLocalizationInputs();
    TranslationData.delete(requestPath);
    forgetDiocesanCalendarMetadata(API.key, API.rite);
    document.querySelector('#removeExistingDiocesanDataBtn').disabled = true;
    document.getElementById('removeDiocesanCalendarPrompt')?.remove();
};

/**
 * An Ambrosian diocese the API no longer has (404). No Ambrosian calendar is ever created, so,
 * unlike a Roman one, the form does not switch to creating it: it says the calendar is not found,
 * forgets what was loaded, and keeps Save disabled (the method stays PATCH, which a save refuses
 * while nothing is loaded: see diocesanSaveReady).
 * @param {string} requestPath - the calendar's API path
 */
const refuseMissingAmbrosianDiocese = (requestPath) => {
    toastr["error"](Messages['Calendar not found'], Messages['Error']);
    forgetDeletedDiocese(requestPath);
    AmbrosianDioceseMissing = true;
    document.querySelector('#saveDiocesanCalendar_btn').disabled = true;
};

/**
 * Handles retrieving the Diocesan Calendar data and related i18n data from the API.
 * @function
 */
const loadDiocesanCalendarData = () => {
    API.category = 'diocese';
    document.querySelector('#overlay').classList.remove('hidden');

    const dioceseSelect = document.getElementById('diocesanCalendarDioceseName');
    const diocese = dioceseSelect.value;
    const dioceseOption = findDioceseOption(diocese);
    const dioceseKey = dioceseOption ? dioceseOption.dataset.value : null;
    API.key = dioceseKey;

    //let dioceseMetadata = LitCalMetadata.diocesan_calendars.filter(item => item.calendar_id === API.key)[0];
    API.locale = document.querySelector('.currentLocalizationChoices').value;
    // What this load asked for, kept apart from API, which a later load changes (see DiocesanLoadSeq).
    const loadSeq = ++DiocesanLoadSeq;
    DiocesanLoadPending = true;
    const isStale = () => loadSeq !== DiocesanLoadSeq;
    const requestLocale = API.locale;
    const requestPath = API.path;
    // No other locale's names are reused from an earlier load, not even one removed and added
    // back since: a save copies the patron titles from them, so a map cached before someone else
    // changed a title would put the old one back. Cleared as the load starts, so a load that
    // fails leaves none counted as loaded either (diocesanSaveReady); a stale load caches nothing.
    // Nor does the selected locale count as loaded until this load answers: after a failed
    // reload, a save would otherwise send the earlier load's data, older than what is stored.
    TranslationData.set(requestPath, new Map());
    DiocesanLoadedLocale = null;
    // The add buttons of the patron and property editors are disabled until the load ends.
    renderDiocesanEditors();
    const headers = new Headers({
        'Accept': 'application/json'
    });
    if (requestLocale) {
        headers.append('Accept-Language', requestLocale.replaceAll('_', '-'));
    }
    const request = new Request(withClientKey(requestPath), {
        method: 'GET',
        headers
    });
    fetch(request).then(response => {
        if (isStale()) {
            return null;
        }
        if (response.ok) {
            return response.json();
        } else if (response.status === 404 && isAmbrosianDiocese()) {
            refuseMissingAmbrosianDiocese(requestPath);
            return Promise.resolve({});
        } else if (response.status === 404) {
            toastr["warning"](response.status + ' ' + response.statusText + ': ' + response.url + '<br />The Diocesan Calendar for ' + diocese + ' does not exist yet.', Messages['Warning']).attr('data-toast-type', 'calendar-not-found');
            console.log(response.status + ' ' + response.statusText + ': ' + response.url + 'The Diocesan Calendar for ' + diocese + ' does not exist yet.');
            API.method = 'PUT';
            forgetDeletedDiocese(requestPath);
            return Promise.resolve({});
        } else {
            throw new Error(response.status + ' ' + response.statusText + ': ' + response.url);
        }
    }).then(data => {
        if (isStale() || !data || !Array.isArray(data.litcal)) {
            // A newer load has taken over, or the 404 / new calendar case: nothing to fill, remain in PUT mode
            return;
        }
        API.method = 'PATCH';
        console.log('retrieved diocesan data:', data);
        toastr["success"]("Diocesan Calendar was retrieved successfully", Messages['Success']);
        CalendarData = data;
        CalendarData.i18n = {};
        DiocesanLoadedLocale = requestLocale;
        // Every field, so that none keeps a value the stored calendar does not have
        for (const [setting, selector] of Object.entries(DIOCESAN_SETTING_FIELDS)) {
            document.querySelector(selector).value = data.settings?.[setting] ?? '';
        }
        fillDiocesanFormWithData(data, requestLocale);
        refreshMissingEventsRule();
        // The secondary-locale fetches MUST stay in the outer chain. The `.finally()`
        // below hides #overlay, and the save handler builds `payload.i18n` by reading
        // the `input[data-locale]` fields that refreshOtherLocalizationInputs() adds
        // here. Let the overlay lift first and a save lands with one locale in `i18n`
        // while `metadata.locales` announces two, which the API rejects (issue #462).
        let translationsLoaded = Promise.resolve();
        if (document.querySelector('.calendarLocales').selectedOptions.length > 1) {
            const otherLocalizations = Array.from(document.querySelector('.calendarLocales').selectedOptions)
                                        .filter(({ value }) => value !== requestLocale)
                                        .map(({ value }) => value);
            // Every other locale's names are fetched again (the cache was cleared above).
            // Each locale's result is kept on its own: one that fails stays unloaded, and blocks
            // a save only while it is kept (diocesanSaveReady), without losing the others.
            translationsLoaded = mapWithConcurrency(
                otherLocalizations,
                TRANSLATION_FETCH_CONCURRENCY,
                localization => fetchLocalization(requestPath, localization).then(
                    localizationData => ({ localizationData }),
                    error => ({ error })
                )
            ).then(results => {
                // A newer load fetches its own, which this one's must not overwrite.
                if (isStale()) {
                    return;
                }
                const failures = [];
                results.forEach(({ localizationData, error }, i) => {
                    if (error) {
                        failures.push(error);
                    } else {
                        TranslationData.get(requestPath).set(otherLocalizations[i], localizationData);
                        replacePropertyNames(otherLocalizations[i], localizationData);
                    }
                });
                console.log('TranslationData:', TranslationData);
                // The editors' titles in these locales come from the names just loaded, and a
                // locale that failed stays disabled in the patron editor.
                renderDiocesanEditors();
                // The inputs follow the locales selected now, which may have changed while the
                // names were fetched; a locale that failed gets none, as it cannot be saved.
                const loadedTranslations = TranslationData.get(requestPath);
                refreshOtherLocalizationInputs(
                    Array.from(document.querySelector('.calendarLocales').selectedOptions, ({ value }) => value)
                        .filter(localization => localization !== requestLocale && loadedTranslations.has(localization))
                );
                DataLoader.lastRequestPath = requestPath;
                DataLoader.lastRequestLocale = requestLocale;
                if (failures.length > 0) {
                    throw failures[0];
                }
                toastr["success"]("Diocesan Calendar translation data was retrieved successfully", Messages['Success']);
            });
        }

        setFocusFirstTabWithData();
        // Returned, not awaited inline, so focus still moves as soon as the primary
        // locale is on screen — only the overlay waits for the translations.
        return translationsLoaded;
    }).catch(error => {
        if (isStale()) {
            return;
        }
        if ( error instanceof Error && error.message.startsWith('404') ) { //we have already handled 404 Not Found above
            return;
        }
        toastr["error"](error.message, Messages['Error']);
    }).finally(() => {
        // A newer load hides it when it ends; a cancelled one (cancelDiocesanLoads) already has.
        if (!isStale()) {
            DiocesanLoadPending = false;
            document.querySelector('#overlay').classList.add('hidden');
            renderDiocesanEditors();
        }
    });
}


/**
 * Handles the creation of a new liturgical_event row when the corresponding button is clicked in the "On the fly" form.
 * @param {Event} ev - The event object of the click event.
 * @returns {void}
 */
const onTheFlyEventRowClicked = (ev) => {
    let row;
    let form;
    switch (ev.target.id) {
        case "addSolemnity":
            FormControls.title = Messages['Other Solemnity'];
            row = FormControls.CreateDiocesanFormRow();
            form = document.querySelector('.carousel-item:nth-child(1) form');
            form.insertAdjacentHTML('beforeend', row);
            break;
        case "addFeast":
            FormControls.title = Messages['Other Feast'];
            row = FormControls.CreateDiocesanFormRow();
            form = document.querySelector('.carousel-item:nth-child(2) form');
            form.insertAdjacentHTML('beforeend', row);
            break;
        case "addMemorial":
            FormControls.title = Messages['Other Memorial'];
            row = FormControls.CreateDiocesanFormRow();
            form = document.querySelector('.carousel-item:nth-child(3) form');
            form.insertAdjacentHTML('beforeend', row);
            break;
        case "addOptionalMemorial":
            FormControls.title = Messages['Other Optional Memorial'];
            row = FormControls.CreateDiocesanFormRow();
            form = document.querySelector('.carousel-item:nth-child(4) form');
            form.insertAdjacentHTML('beforeend', row);
            break;
    }

    setCommonMultiselect( form.lastElementChild, null );
    $(form.lastElementChild.querySelector('.litEventColor')).multiselect({
        buttonWidth: '100%',
        buttonClass: 'form-select',
        templates: {
            button: '<button type="button" class="multiselect dropdown-toggle" data-bs-toggle="dropdown"><span class="multiselect-selected-text"></span></button>'
        }
    });
}

/**
 * Converts fixed date fields (day number + month select) to a relative date field (strtotime input)
 * @param {HTMLElement} row - The form row containing the date fields
 * @param {Object} LiturgicalEvent - The liturgical event data containing strtotime value
 */
const convertToRelativeDateField = (row, LiturgicalEvent) => {
    row.querySelector('.litEventDay').closest('.form-group').remove();
    const litEventMonth = row.querySelector('.litEventMonth');
    console.log(litEventMonth.id);
    const strtotimeId = litEventMonth.id.replace('Month', 'Strtotime');
    console.log(strtotimeId);
    const litEventMonthFormGrp = litEventMonth.closest('.form-group');
    litEventMonthFormGrp.classList.remove('col-sm-2');
    litEventMonthFormGrp.classList.add('col-sm-3');
    litEventMonth.remove();
    const monthLabel = litEventMonthFormGrp.querySelector('.month-label');
    monthLabel.textContent = 'Relative date';
    monthLabel.setAttribute('for', strtotimeId);
    litEventMonthFormGrp.insertAdjacentHTML('beforeend', `<input type="text" placeholder="e.g. fourth thursday of november" title="e.g. fourth thursday of november | php strtotime syntax supported here!" class="form-control litEvent litEventStrtotime" id="${strtotimeId}" value="${LiturgicalEvent.strtotime}" />`);
}

/**
 * Converts relative date field (strtotime input) to fixed date fields (day number + month select)
 * @param {HTMLElement} row - The form row containing the strtotime field
 * @param {Object} LiturgicalEvent - The liturgical event data containing day and month values
 */
const convertToFixedDateFields = (row, LiturgicalEvent) => {
    const litEventStrtotime = row.querySelector('.litEventStrtotime');
    const strToTimeFormGroup = litEventStrtotime.closest('.form-group');
    strToTimeFormGroup.classList.remove('col-sm-3');
    strToTimeFormGroup.classList.add('col-sm-2');
    const dayId = litEventStrtotime.id.replace('Strtotime', 'Day');
    const monthId = litEventStrtotime.id.replace('Strtotime', 'Month');
    strToTimeFormGroup.insertAdjacentHTML('beforestart', `<div class="form-group col-sm-1">
    <label for="${dayId}">${Messages[ "Day" ]}</label><input type="number" min="1" max="31" class="form-control litEvent litEventDay" id="${dayId}" value="${LiturgicalEvent.day ?? 1}" />
    </div>`);
    litEventStrtotime.remove();
    let formRow = `<select class="form-select litEvent litEventMonth" id="${monthId}">`;
    const formatter = new Intl.DateTimeFormat(jsLocale, { month: 'long' });
    for (let i = 0; i < 12; i++) {
        const month = new Date(Date.UTC(0, i, 2, 0, 0, 0));
        formRow += `<option value=${i + 1}${(i+1)===LiturgicalEvent.month ? ' selected' : ''}>${formatter.format(month)}</option>`;
    }
    formRow += `</select>`;
    strToTimeFormGroup.insertAdjacentHTML('beforeend', formRow);
    const monthLabel = strToTimeFormGroup.querySelector('.month-label');
    monthLabel.textContent = Messages[ 'Month' ];
    monthLabel.setAttribute('for', monthId);
}

/**
 * Populates the diocesan form with data from the provided liturgical calendar object.
 *
 * Iterates through the liturgical calendar data and creates or updates form rows
 * for each liturgical_event based on its grade and metadata. Adjusts the form's input fields
 * and settings according to whether the liturgical_event uses a fixed date or a strtotime format.
 * Sets form fields such as name, date, common, color, and year constraints for each liturgical_event.
 *
 * @param {Object} data - The data object containing the liturgical calendar information.
 * @param {Array} data.litcal - An array of objects representing festivities with their metadata.
 * @param {string} locale - The locale the data was loaded in.
 */
const fillDiocesanFormWithData = (data, locale) => {
    // Patron rows have no date and often no name, so the dated forms cannot hold them: they are
    // edited apart, as the state the save builds them from (issue #702). Their names are in the
    // locale the load asked for.
    DiocesanPatronState = patronStateFromLoad(data.litcal.filter(isPatronRow), locale);
    LoadedPatronGrades = new Map(DiocesanPatronState.map(row => [row.event_key, row.grade]));
    forgetUnreadableYears();
    renderDiocesanPatronRows();
    // Nor can they hold the `setProperty` rows, which have no date: they are edited apart too, and
    // a save sends them named in every locale.
    DiocesanPropertyLines = propertyLinesFromLoad(data.litcal);
    LoadedPropertyGrades = new Map(DiocesanPropertyLines
        .filter(({ row }) => row.metadata.property === 'grade')
        .map(({ id, row }) => [id, row.liturgical_event.grade]));
    replacePropertyNames(locale, Object.fromEntries(data.litcal
        .filter(entry => isPropertyRow(entry) && typeof entry.liturgical_event.name === 'string')
        .map(({ liturgical_event }) => [liturgical_event.event_key, liturgical_event.name])));
    renderDiocesanPropertyRows();

    for (const entry of data.litcal) {
        if (isPatronRow(entry) || isPropertyRow(entry)) {
            continue;
        }
        const { liturgical_event, metadata } = entry;

        // Configure date field visibility
        configureDateFieldsForEvent(liturgical_event);

        // Ensure row exists and get it
        const row = ensureRowsExistForGrade(liturgical_event.grade, metadata.form_rownum);

        // Populate row with event data
        populateRowWithEventData(row, liturgical_event, metadata);
    }
}

/**
 * The diocese's patron rows as the editor holds them: filled by a load, changed by the editor,
 * and the source of the saved `makePatron` rows and their titles (issue #702). The rendered
 * table is drawn from it, never read back.
 * @type {import('./diocesanPatronRows.js').PatronRow[]}
 */
let DiocesanPatronState = [];

/**
 * The diocese's `setProperty` rows as the property editor holds them: filled by a load, changed by
 * the editor, and the source of the saved `setProperty` rows. The rendered editor is drawn from
 * it, never read back, except for the values typed into it.
 * @type {import('./diocesanPropertyRows.js').PropertyLine[]}
 */
let DiocesanPropertyLines = [];

/**
 * The grade each grade line started with, loaded or added, by line id: it stays on offer after it
 * is changed. A line removed is forgotten, since the id of an added line (`n<k>`) may be given to
 * the next line added.
 * @type {Map<string, number>}
 */
let LoadedPropertyGrades = new Map();

/**
 * The names of the diocese's celebrations, by locale and event key, from the loads of its
 * calendar since it was chosen. A save sends them with the `setProperty` rows. Each load of a
 * locale replaces what was kept for it, so a name removed upstream does not come back with the
 * next save: another locale's translation map is the complete set of its names, and the primary
 * load's rows are named by the API from that same map (a row without a name is a key the map no
 * longer has). Locales a reload does not load keep their names.
 * @type {Object<string, Object<string, string>>}
 */
let DiocesanPropertyNames = {};

/**
 * Replaces a locale's names in DiocesanPropertyNames with the names a load of it brought.
 * @param {string} locale
 * @param {Object<string, string>} names - by event key
 */
const replacePropertyNames = (locale, names) => {
    DiocesanPropertyNames[locale] = { ...names };
};

/** Forgets the `setProperty` rows and their names, when the diocese changes or its form is reset. */
const forgetDiocesanPropertyRows = () => {
    DiocesanPropertyLines = [];
    LoadedPropertyGrades = new Map();
    DiocesanPropertyNames = {};
    renderDiocesanPropertyRows();
};

/**
 * The label of each common in the interface's language, by its value, as the dated forms offer them
 * (read from the options of `Messages.commonsTemplate`). Built once.
 * @type {Map<string, string>|null}
 */
let CommonLabels = null;

/**
 * The commons the dated forms offer, with their labels in the interface's language (CommonLabels).
 * @returns {Map<string, string>}
 */
const commonLabels = () => {
    if (CommonLabels === null) {
        const template = document.createElement('template');
        template.innerHTML = Messages.commonsTemplate ?? '';
        CommonLabels = new Map(Array.from(template.content.querySelectorAll('option'), option => [option.value, option.textContent]));
    }
    return CommonLabels;
};

/**
 * The options of the commons for the property editor's common lines, labelled as the dated forms
 * label them (Messages.commonsTemplate), with the given ones selected. A selected common the forms
 * do not offer stays on offer, as it is, so a line holding it can be left as it was.
 *
 * @param {string[]} selected
 * @returns {string}
 */
const propertyCommonOptionsHtml = (selected) => {
    const labels = commonLabels();
    const values = [...labels.keys(), ...selected.filter(common => !labels.has(common))];
    return values.map(value => `<option value="${escapeHtml(value)}"${selected.includes(value) ? ' selected' : ''}>`
        + `${escapeHtml(labels.get(value) ?? value)}</option>`).join('');
};

/**
 * A celebration's name loaded in a locale, for the property editor and its save.
 *
 * @param {string} locale
 * @param {string} eventKey
 * @returns {string|undefined}
 */
const loadedPropertyName = (locale, eventKey) => DiocesanPropertyNames[locale]?.[eventKey];

/**
 * A line's errors, by field, against the locales the editor shows whose names have loaded: a title
 * in a locale still loading, or that failed, is unknown, so it is neither typed nor checked (the
 * save waits for that locale anyway: diocesanSaveReady).
 *
 * @param {import('./diocesanPropertyRows.js').PropertyLine} line
 * @returns {Object<string, string>}
 */
const diocesanPropertyLineErrors = (line) => {
    const { locales, unloadedLocales } = diocesanPatronLocales();
    // The titles of a celebration another row names are not the ones saved (addPropertyNames), and are not edited.
    const checked = diocesanNamedElsewhere().has(line.row.liturgical_event.event_key)
        ? []
        : locales.filter(locale => !unloadedLocales.has(locale));
    return propertyLineErrors(line, DiocesanPropertyLines, checked, loadedPropertyName);
};

/**
 * The celebrations a diocesan save names from a row other than a property line: the diocese's
 * dated rows and its patrons, whose names are written first (addPropertyNames).
 *
 * @returns {Set<string>}
 */
const diocesanNamedElsewhere = () => new Set([...diocesanDatedEventKeys(), ...DiocesanPatronState.map(row => row.event_key)]);

/**
 * A line's errors as the editor is drawn: those of diocesanPropertyLineErrors, but the missing
 * since year and reason of a line just added and not changed yet, which the editor has not had a
 * chance to fill. It shows once the field is left (diocesanPropertyFieldLeft) or a save is refused.
 *
 * @param {import('./diocesanPropertyRows.js').PropertyLine} line
 * @returns {Object<string, string>}
 */
const drawnPropertyLineErrors = (line) => {
    const errors = diocesanPropertyLineErrors(line);
    const sinceYear = line.row.metadata.since_year;
    if (line.added && !line.touched && (sinceYear === null || sinceYear === undefined)) {
        delete errors.since_year;
    }
    // Nor its reason, which the editor has not had a chance to give either.
    if (line.added && !line.touched) {
        delete errors.reason;
    }
    return errors;
};

/**
 * The options the property editor is drawn with. A celebration is named as the load named it,
 * else by the events catalog, else by its key.
 *
 * @param {boolean} [allErrors] - Show every error, a new line's missing since year included.
 * @returns {Object}
 */
const diocesanPropertyEditorOptions = (allErrors = false) => {
    const current = DiocesanLoadedLocale ?? diocesanCurrentLocale() ?? '';
    const { locales, unloadedLocales } = diocesanPatronLocales();
    return {
        locales,
        unloadedLocales,
        eventName:         eventKey => loadedPropertyName(current, eventKey) ?? catalogEventName(eventKey) ?? eventKey,
        messages:          Messages,
        commonOptionsHtml: propertyCommonOptionsHtml,
        loadedValue:       lineId => LoadedPropertyGrades.get(lineId),
        namesFor:          loadedPropertyName,
        localeName:        diocesanLocaleName,
        namedElsewhere:    diocesanNamedElsewhere(),
        rowErrors:         allErrors ? diocesanPropertyLineErrors : drawnPropertyLineErrors
    };
};

/**
 * A control of the property editor, described so that it can be found again once the editor is
 * drawn anew: the add button, or a line's field (a title by its locale), its remove button, or its
 * first field. Good for one drawing only: the id of a line removed may be given to a line added.
 *
 * @typedef {Object} PropertyFocusTarget
 * @property {boolean} [add] - The add button.
 * @property {string} [lineId] - The line.
 * @property {string} [field] - The line's `data-field`.
 * @property {string} [locale] - The title's `data-locale`.
 * @property {boolean} [remove] - The line's remove button.
 * @property {boolean} [first] - The line's first field.
 * @property {number|null} [selectionStart]
 * @property {number|null} [selectionEnd]
 */

/**
 * Describes the property editor's control that has the focus, if one has.
 *
 * @param {HTMLElement} container - #diocesanPropertyRows
 * @returns {PropertyFocusTarget|null}
 */
const propertyFocusTarget = (container) => {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || !container.contains(active)) {
        return null;
    }
    if (active.id === 'addDiocesanPropertyChange') {
        return { add: true };
    }
    const lineId = active.closest('tr[data-line-id]')?.dataset.lineId;
    return lineId === undefined ? null : propertyLineFocusTarget(active, lineId);
};

/**
 * Describes a control of a line of the property editor: its remove button, or its field, with the
 * caret of a text input.
 *
 * @param {HTMLElement} active - The control.
 * @param {string} lineId - Its line's id.
 * @returns {PropertyFocusTarget}
 */
const propertyLineFocusTarget = (active, lineId) => {
    if (active.dataset.propertyAction === 'remove') {
        return { lineId, remove: true };
    }
    const target = { lineId, field: active.dataset.field, locale: active.dataset.locale };
    if (active instanceof HTMLInputElement && active.type === 'text') {
        target.selectionStart = active.selectionStart;
        target.selectionEnd = active.selectionEnd;
    }
    return target;
};

/**
 * The control of the property editor a focus target names.
 *
 * @param {HTMLElement} container - #diocesanPropertyRows
 * @param {PropertyFocusTarget} target
 * @returns {HTMLElement|null}
 */
const findPropertyControl = (container, target) => {
    if (target.add) {
        return container.querySelector('#addDiocesanPropertyChange');
    }
    // Compared, not put in a selector: an id is data.
    const tr = Array.from(container.querySelectorAll('tr[data-line-id]')).find(row => row.dataset.lineId === target.lineId);
    if (!tr) {
        return null;
    }
    if (target.remove) {
        return tr.querySelector('[data-property-action="remove"]');
    }
    const controls = Array.from(tr.querySelectorAll('[data-field]'));
    if (target.first) {
        return controls[0] ?? null;
    }
    return controls.find(control => control.dataset.field === target.field && control.dataset.locale === target.locale) ?? null;
};

/**
 * Enables the add button of a diocesan editor as initPermissionUI() does the page's other
 * `data-requires-auth` buttons: disabled and hidden while the user is not authenticated, and
 * disabled while a load is pending.
 *
 * @param {HTMLButtonElement|null} button
 */
const syncDiocesanAddButton = (button) => {
    if (!button) {
        return;
    }
    const authenticated = typeof Auth !== 'undefined' && Auth.isAuthenticated();
    button.disabled = DiocesanLoadPending || !authenticated;
    button.classList.toggle('d-none', !authenticated);
};

/**
 * Draws the property editor from DiocesanPropertyLines into #diocesanPropertyRows, shown whenever
 * a diocese is chosen (even one without a calendar, so it can be given changes) and hidden and
 * emptied otherwise. Values typed survive it: the input handler keeps them in the state.
 *
 * The focus survives it too: a control of the editor that had it has it again once drawn, unless
 * `focus` names the control to move it to. The add button is drawn as the patron editor's is
 * (syncDiocesanAddButton).
 *
 * @param {Object} [options]
 * @param {PropertyFocusTarget} [options.focus] - Where to move the focus, if not where it was.
 * @param {boolean} [options.allErrors] - Show every error (diocesanPropertyEditorOptions).
 */
const renderDiocesanPropertyRows = ({ focus, allErrors } = {}) => {
    const container = document.getElementById('diocesanPropertyRows');
    if (!container) {
        return;
    }
    const focusTarget = focus ?? propertyFocusTarget(container);
    if (!diocesanCalendarChosen()) {
        container.innerHTML = '';
        container.hidden = true;
        return;
    }
    container.innerHTML = propertyEditorHtml(DiocesanPropertyLines, diocesanPropertyEditorOptions(allErrors));
    syncDiocesanAddButton(container.querySelector('#addDiocesanPropertyChange'));
    container.hidden = false;
    const el = focusTarget ? findPropertyControl(container, focusTarget) : null;
    if (el && !el.disabled) {
        el.focus();
        restorePatronCaret(el, focusTarget);
    }
};

/** Draws the patron and the property editors of the diocesan form. */
const renderDiocesanEditors = () => {
    renderDiocesanPatronRows();
    renderDiocesanPropertyRows();
};

/**
 * A year typed in the property editor, as the state holds it: empty is null (no `until_year`, or a
 * missing `since_year`), and text that is not a number is NaN, so the line stays invalid rather
 * than read as empty.
 *
 * @param {HTMLInputElement} input
 * @returns {number|null}
 */
const typedPropertyYear = (input) => {
    if (input.value === '') {
        return input.validity?.badInput ? NaN : null;
    }
    return Number(input.value);
};

/**
 * The change a control of the property editor makes to its line.
 *
 * @param {HTMLElement} el - A control with a `data-field`.
 * @returns {Object|null} For updatePropertyLine; null for a control it does not know.
 */
const propertyFieldChange = (el) => {
    const { field } = el.dataset;
    if (field === 'title') {
        return { titles: { [el.dataset.locale]: el.value } };
    }
    if (field === 'since_year' || field === 'until_year') {
        return { [field]: typedPropertyYear(el) };
    }
    if (field === 'reason') {
        return { reason: el.value };
    }
    if (field?.startsWith('decree_')) {
        return { decree: withDecreeField(undefined, field, el.value) };
    }
    if (field === 'value' && el instanceof HTMLSelectElement) {
        return { value: el.multiple ? Array.from(el.selectedOptions, ({ value }) => value) : Number(el.value) };
    }
    return null;
};

/**
 * The field of a line's errors a control shows: a title's by its locale, and on `since_year` an
 * overlap when the year itself is valid (as propertyEditorHtml draws them).
 *
 * @param {HTMLElement} control
 * @param {Object<string, string>} errors
 * @returns {string}
 */
const propertyErrorField = (control, errors) => {
    const { field, locale } = control.dataset;
    if (field === 'title') {
        return `title:${locale}`;
    }
    if (field === 'since_year' && errors.since_year === undefined && errors.overlap !== undefined) {
        return 'overlap';
    }
    return field;
};

/**
 * Marks a control of the property editor invalid with a message, or valid without one, as
 * propertyEditorHtml draws it.
 *
 * @param {HTMLElement} control
 * @param {string} errorId - propertyErrorId() of the control's error field.
 * @param {string|undefined} messageKey
 */
const markPropertyControl = (control, errorId, messageKey) => {
    let feedback = control.parentElement.querySelector('.invalid-feedback');
    control.classList.toggle('is-invalid', messageKey !== undefined);
    if (messageKey === undefined) {
        feedback?.remove();
        control.removeAttribute('aria-invalid');
        control.removeAttribute('aria-describedby');
        return;
    }
    if (!feedback) {
        feedback = document.createElement('div');
        feedback.className = 'invalid-feedback';
        control.after(feedback);
    }
    feedback.id = errorId;
    feedback.textContent = Messages[messageKey] ?? messageKey;
    control.setAttribute('aria-invalid', 'true');
    control.setAttribute('aria-describedby', errorId);
};

/**
 * Shows the errors of the property editor's lines on their controls, in place: drawing the editor
 * again would replace the control about to be clicked or focused. With `shownOnly`, only controls
 * that already show an error are updated, so that a value is not an error on its way to a valid one.
 *
 * @param {Object} [options]
 * @param {boolean} [options.shownOnly]
 */
const markDiocesanPropertyErrors = ({ shownOnly = false } = {}) => {
    const container = document.getElementById('diocesanPropertyRows');
    for (const tr of container?.querySelectorAll('tr[data-line-id]') ?? []) {
        markPropertyLineErrors(tr, shownOnly);
    }
};

/**
 * Shows the errors of one line of the property editor on its controls (see markDiocesanPropertyErrors).
 *
 * @param {HTMLTableRowElement} tr - The line's row.
 * @param {boolean} shownOnly - Only update the controls that already show an error.
 */
const markPropertyLineErrors = (tr, shownOnly) => {
    const { lineId } = tr.dataset;
    const line = DiocesanPropertyLines.find(({ id }) => id === lineId);
    const errors = line ? diocesanPropertyLineErrors(line) : {};
    const controls = Array.from(tr.querySelectorAll('[data-field]'))
        .filter(control => !shownOnly || control.classList.contains('is-invalid'));
    for (const control of controls) {
        const field = propertyErrorField(control, errors);
        markPropertyControl(control, propertyErrorId(lineId, field), errors[field]);
    }
};

/**
 * Keeps a value typed or chosen in the property editor in DiocesanPropertyLines, without drawing
 * the editor again (which would move the caret). While typing (`input`), an error shown is updated
 * or cleared but no new one appears; once a value is committed (`change`), every error of its line
 * is shown.
 *
 * @param {Event} ev - An input or change event from a control of the property editor.
 */
const diocesanPropertyFieldChanged = (ev) => {
    const tr = ev.target.closest('tr[data-line-id]');
    const changes = propertyFieldChange(ev.target);
    if (!tr || changes === null) {
        return;
    }
    DiocesanPropertyLines = updatePropertyLine(DiocesanPropertyLines, tr.dataset.lineId, changes);
    // Another line's errors may change too (an overlap), but only those it shows: its own wait for its fields.
    markDiocesanPropertyErrors({ shownOnly: true });
    if (ev.type === 'change') {
        markPropertyLineErrors(tr, false);
    }
};

/**
 * Shows the errors of the line of a field of the property editor that was left, those that waited for it
 * included; another line's errors wait for that line's fields.
 *
 * @param {HTMLElement} control - A control with a `data-field`.
 */
const diocesanPropertyFieldLeft = (control) => {
    const tr = control.closest('tr[data-line-id]');
    if (tr) {
        markPropertyLineErrors(tr, false);
    }
};

/**
 * Removes a line of the property editor; the focus moves to the next line's first field, else to
 * the add button.
 *
 * @param {HTMLElement} button - The line's remove button.
 */
const removeDiocesanPropertyLine = (button) => {
    const tr = button.closest('tr[data-line-id]');
    if (!tr) {
        return;
    }
    const next = tr.nextElementSibling?.dataset.lineId;
    DiocesanPropertyLines = removePropertyLine(DiocesanPropertyLines, tr.dataset.lineId);
    LoadedPropertyGrades.delete(tr.dataset.lineId);
    renderDiocesanPropertyRows({ focus: next === undefined ? { add: true } : { lineId: next, first: true } });
    refreshMissingEventsRule();
};

/**
 * Whether the property lines stop a diocesan save, with the reason shown: a line the editor added
 * or changed with an invalid value or years, or a name line without a title in a selected locale.
 * The editor is drawn again to mark every such field, and the first takes the focus.
 *
 * @returns {boolean}
 */
const diocesanPropertySaveRefused = () => {
    if (!DiocesanPropertyLines.some(line => Object.keys(diocesanPropertyLineErrors(line)).length > 0)) {
        return false;
    }
    renderDiocesanPropertyRows({ allErrors: true });
    toastr['error'](Messages['Property changes invalid'], Messages['Error']);
    document.querySelector('#diocesanPropertyRows .is-invalid')?.focus();
    return true;
};

/**
 * The celebrations the property pop-up offers, by event key, as its catalog gives them: filled
 * each time it opens, emptied when it closes.
 * @type {Map<string, LiturgicalEvent>}
 */
let PropertyCandidates = new Map();

/**
 * Where the focus goes when the property pop-up has closed: the since year of the line it added,
 * or nothing (the pop-up was cancelled, and the focus goes back to the add button).
 * @type {PropertyFocusTarget|null}
 */
let PendingPropertyFocus = null;

/**
 * The name the events catalogs the diocesan editor reads give a celebration in a locale, if one
 * of them is loaded in that locale (catalogUrlsInLookupOrder): no other locale's name stands in.
 *
 * @param {string} locale
 * @param {string} eventKey
 * @returns {string|undefined}
 */
const catalogEventNameIn = (locale, eventKey) => {
    for (const url of catalogUrlsInLookupOrder(diocesanNation())) {
        const name = EventsCollection.get(url)?.get(locale)?.find(event => event.event_key === eventKey)?.name;
        if (name) {
            return name;
        }
    }
    return undefined;
};

/**
 * Validates the property pop-up's celebration: the add button is enabled for a celebration it
 * offers only, and a value typed that it does not offer is marked invalid.
 *
 * @param {HTMLElement} modal - #diocesanPropertyPrompt.
 */
const validatePropertyPromptInput = (modal) => {
    const input = modal.querySelector('#diocesanPropertyCelebration');
    const button = modal.querySelector('#diocesanPropertyPromptAdd');
    if (!input || !button) {
        return;
    }
    const offered = PropertyCandidates.has(input.value);
    const invalid = input.value !== '' && !offered;
    input.classList.toggle('is-invalid', invalid);
    if (invalid) {
        input.setAttribute('aria-invalid', 'true');
    } else {
        input.removeAttribute('aria-invalid');
    }
    button.disabled = !offered;
    offerNameProperty(modal, input.value);
};

/**
 * Whether a celebration already has a name line: it has one name change at most, whatever the years,
 * since its names are kept one per celebration.
 *
 * @param {string} eventKey
 * @returns {boolean}
 */
const hasPropertyNameLine = (eventKey) => DiocesanPropertyLines
    .some(({ row }) => row.liturgical_event.event_key === eventKey && row.metadata.property === 'name');

/**
 * Leaves "Name" out of the property pop-up's properties for a celebration that has a name line;
 * if it was chosen, the grade is chosen instead.
 *
 * @param {HTMLElement} modal - #diocesanPropertyPrompt.
 * @param {string} eventKey - The celebration chosen, or typed.
 */
const offerNameProperty = (modal, eventKey) => {
    const select = modal.querySelector('#diocesanPropertyToChange');
    const option = select?.querySelector('option[value="name"]');
    if (!option) {
        return;
    }
    option.disabled = hasPropertyNameLine(eventKey);
    if (option.disabled && select.value === 'name') {
        select.value = 'grade';
    }
};

/**
 * Offers, in the property pop-up, the catalog's celebrations that are neither the diocese's dated
 * ones nor its patrons, unless the pop-up has closed or opened again for another catalog since.
 *
 * @param {HTMLElement} modal - #diocesanPropertyPrompt.
 * @param {string} request - What the pop-up asked for (its `data-property-candidates-for`).
 * @param {LiturgicalEvent[]} events - The catalog's celebrations.
 */
const fillPropertyCandidates = (modal, request, events) => {
    const input = modal.querySelector('#diocesanPropertyCelebration');
    const list = document.getElementById('diocesanPropertyCandidatesList');
    if (modal.dataset.propertyCandidatesFor !== request || !input || !list) {
        return;
    }
    input.removeAttribute('aria-busy');
    input.removeAttribute('placeholder');
    const offered = patronCandidates(events, diocesanNamedElsewhere());
    PropertyCandidates = new Map(offered.map(event => [event.event_key, event]));
    list.innerHTML = offered
        .map(event => `<option value="${escapeHtml(event.event_key)}">${escapeHtml(event.name ?? '')}</option>`)
        .join('');
    validatePropertyPromptInput(modal);
};

/**
 * Loads the celebrations a diocesan pop-up offers (the patron's, the property's): from the
 * catalog patronCatalogUrl names, the nation's, or the Ambrosian rite's for an Ambrosian diocese.
 * A Roman diocese without a nation is offered the General Roman Calendar's celebrations; where the
 * catalog fails, a Roman diocese is offered them too, and an Ambrosian one nothing, with a warning.
 *
 * @param {string} nation - diocesanNation()
 * @param {string} locale - diocesanCurrentLocale()
 * @param {{ national: string, ambrosian: string }} warnings - The Messages key of the warning a failure gives, by rite.
 * @returns {Promise<{ events: LiturgicalEvent[], loaded: boolean, warning?: string }>} `loaded` when the catalog answered.
 */
const loadDiocesanCandidates = (nation, locale, warnings) => {
    const generalRomanEvents = () => {
        const byLocale = EventsCollection.get(EventsUrl);
        return byLocale?.get(locale) ?? byLocale?.get(LOCALE) ?? [];
    };
    if (nation === '' && !isAmbrosianDiocese()) {
        return Promise.resolve({ events: generalRomanEvents(), loaded: false });
    }
    return loadNationalEvents(nation, locale).then(events => ({ events, loaded: true }), error => {
        console.error(error);
        return isAmbrosianDiocese()
            ? { events: [], loaded: false, warning: warnings.ambrosian }
            : { events: generalRomanEvents(), loaded: false, warning: warnings.national };
    });
};

/** The warnings of the property pop-up when its catalog fails, by rite (loadDiocesanCandidates). */
const PROPERTY_CANDIDATES_WARNINGS = {
    national:  'Patron candidates national unavailable',
    ambrosian: 'Property candidates ambrosian unavailable'
};

/** The warnings of the patron pop-up when its catalog fails, by rite (loadDiocesanCandidates). */
const PATRON_CANDIDATES_WARNINGS = {
    national:  'Patron candidates national unavailable',
    ambrosian: 'Patron candidates ambrosian unavailable'
};

/**
 * Opens the property pop-up for the diocese: its input offers, from a datalist of its own, the
 * celebrations of the rite's catalog that are neither the diocese's dated ones nor its patrons,
 * and must be one of them. Nothing is offered while they load.
 *
 * @param {HTMLElement} modal - #diocesanPropertyPrompt.
 */
const openPropertyPromptForDiocese = (modal) => {
    const input = modal.querySelector('#diocesanPropertyCelebration');
    const list = document.getElementById('diocesanPropertyCandidatesList');
    if (!input || !list) {
        return;
    }
    PendingPropertyFocus = null;
    PropertyCandidates = new Map();
    list.innerHTML = '';
    input.setAttribute('aria-busy', 'true');
    input.placeholder = Messages['Loading celebrations'];
    validatePropertyPromptInput(modal);

    const nation = diocesanNation();
    const locale = diocesanCurrentLocale();
    // The catalog, not the nation alone: an Ambrosian and a Roman diocese of a nation read different ones.
    const request = `${patronCatalogUrl(nation)}|${locale}`;
    modal.dataset.propertyCandidatesFor = request;
    loadDiocesanCandidates(nation, locale, PROPERTY_CANDIDATES_WARNINGS).then(({ events, warning }) => {
        if (warning !== undefined && modal.dataset.propertyCandidatesFor === request) {
            toastr['warning'](Messages[warning], Messages['Warning']);
        }
        fillPropertyCandidates(modal, request, events);
    });
};

/**
 * The value a line added for a celebration starts with, from the catalog: its grade, its commons,
 * or its name in each selected locale whose names have loaded, empty where the catalog has none.
 *
 * @param {LiturgicalEvent} event - The celebration, as the pop-up's catalog gives it.
 * @param {'grade'|'common'|'name'} property
 * @returns {{ value?: number|string[], titles?: Object<string, string> }}
 */
const propertyStartingValue = (event, property) => {
    if (property === 'grade') {
        return { value: Number.isInteger(event.grade) ? event.grade : PROPERTY_GRADES[0] };
    }
    if (property === 'common') {
        return { value: [event.common ?? []].flat() };
    }
    const { locales, unloadedLocales } = diocesanPatronLocales();
    return {
        titles: Object.fromEntries(locales
            .filter(locale => !unloadedLocales.has(locale))
            .map(locale => [locale, catalogEventNameIn(locale, event.event_key) ?? '']))
    };
};

/**
 * Whether a line may be added changing a property of a celebration: its grade or its common, and its
 * name unless it has a name line already (hasPropertyNameLine).
 *
 * @param {string} eventKey
 * @param {string} property
 * @returns {boolean}
 */
const propertyOffered = (eventKey, property) => (property === 'name'
    ? !hasPropertyNameLine(eventKey)
    : ['grade', 'common'].includes(property));

/**
 * The celebration and the property chosen in the property pop-up, if a line may be added for them:
 * a celebration the pop-up offers, and a property propertyOffered allows it.
 *
 * @param {HTMLElement} modal - #diocesanPropertyPrompt.
 * @returns {{ event: LiturgicalEvent, property: 'grade'|'common'|'name' }|null}
 */
const propertyPromptChoice = (modal) => {
    const event = PropertyCandidates.get(modal.querySelector('#diocesanPropertyCelebration')?.value ?? '');
    const property = modal.querySelector('#diocesanPropertyToChange')?.value;
    return event !== undefined && propertyOffered(event.event_key, property) ? { event, property } : null;
};

/**
 * Adds the change chosen in the property pop-up to the diocese's property lines, starting from
 * the catalog's value (propertyStartingValue) and without a since year, which the editor must set;
 * then closes the pop-up, which moves the focus to that year once it has closed. It offers
 * nothing more until it opens again, so a second Add before it has closed adds nothing.
 *
 * @param {HTMLElement} modal - #diocesanPropertyPrompt.
 * @returns {boolean} Whether a line was added: not unless the pop-up offers the celebration and the property (propertyPromptChoice).
 */
const addPropertyChangeFromPrompt = (modal) => {
    const choice = propertyPromptChoice(modal);
    if (choice === null) {
        return false;
    }
    const { event, property } = choice;
    const startingValue = propertyStartingValue(event, property);
    DiocesanPropertyLines = addPropertyLine(DiocesanPropertyLines, { event_key: event.event_key, property, ...startingValue });
    const lineId = DiocesanPropertyLines.at(-1).id;
    if (property === 'grade') {
        LoadedPropertyGrades.set(lineId, startingValue.value);
    }
    PendingPropertyFocus = { lineId, field: 'since_year' };
    // Nothing more to add until it opens again: a second click, or Enter, before it has closed adds nothing.
    PropertyCandidates = new Map();
    const button = modal.querySelector('#diocesanPropertyPromptAdd');
    if (button) {
        button.disabled = true;
    }
    renderDiocesanPropertyRows();
    refreshMissingEventsRule();
    bootstrap.Modal.getInstance(modal)?.hide();
    return true;
};

/**
 * Empties the property pop-up once it has closed, and moves the focus to the line it added, else
 * back to the editor's add button.
 *
 * @param {HTMLElement} modal - #diocesanPropertyPrompt.
 */
const closePropertyPrompt = (modal) => {
    delete modal.dataset.propertyCandidatesFor;
    modal.querySelector('form')?.reset();
    const input = modal.querySelector('#diocesanPropertyCelebration');
    input?.removeAttribute('aria-busy');
    input?.removeAttribute('placeholder');
    PropertyCandidates = new Map();
    const list = document.getElementById('diocesanPropertyCandidatesList');
    if (list) {
        list.innerHTML = '';
    }
    validatePropertyPromptInput(modal);
    renderDiocesanPropertyRows({ focus: PendingPropertyFocus ?? { add: true } });
    PendingPropertyFocus = null;
};

/**
 * The grade each patron row started with, loaded or added, by event key: one outside the patron
 * grades stays on offer after it is changed, so the change can be undone without reloading. A
 * row removed is forgotten, so designating it again does not offer the grade it had.
 * @type {Map<string, number>}
 */
let LoadedPatronGrades = new Map();

/**
 * The patron year fields whose text is not a number (`1e`, `-`), as `eventKey|field`: such a field
 * reads as empty, so the state alone cannot tell it from a cleared one. Kept apart from the inputs
 * so a redraw of the editor does not forget it.
 * @type {Set<string>}
 */
let PatronUnreadableYears = new Set();

/** Forgets the unreadable years of one patron row, or of all when no key is given. */
const forgetUnreadableYears = (eventKey) => {
    if (eventKey === undefined) {
        PatronUnreadableYears = new Set();
        return;
    }
    for (const field of ['since_year', 'until_year']) {
        PatronUnreadableYears.delete(`${eventKey}|${field}`);
    }
};

/**
 * The locale the existing diocesan calendar's data was last loaded in, or null when none is
 * loaded. A save of an existing calendar (PATCH) is refused unless it is the selected locale:
 * after a failed reload the forms and DiocesanPatronState still hold the previous locale's
 * names, which a save would write into the selected one.
 * @type {string|null}
 */
let DiocesanLoadedLocale = null;

/**
 * Counts the diocesan loads started. A load whose number is no longer the latest is stale: the
 * locale or diocese changed while it was in flight (the overlay does not stop the keyboard), and
 * its response, older names, must not replace the newer load's data.
 * @type {number}
 */
let DiocesanLoadSeq = 0;

/** Whether the latest diocesan load is still in flight. @type {boolean} */
let DiocesanLoadPending = false;

/**
 * Makes every diocesan load in flight stale, when the selection moves to a diocese that starts no
 * load of its own (one without a calendar, or none), so a late answer cannot fill the form with
 * the previous diocese's data. The overlay that load put up comes down here, since it no longer will.
 */
const cancelDiocesanLoads = () => {
    DiocesanLoadSeq++;
    if (DiocesanLoadPending) {
        DiocesanLoadPending = false;
        document.querySelector('#overlay').classList.add('hidden');
        renderDiocesanEditors();
    }
};

/**
 * Whether an existing diocesan calendar can be saved without losing names: its data is loaded in
 * the selected locale, and every other locale it had when it loaded, and still has, has its
 * translations loaded. The API replaces each locale's file of names with the save's, so a locale
 * whose names failed to load would be saved empty. A locale added since the load has no names to
 * lose, and a locale being removed keeps none, so neither is asked for. Nor is it ready while a
 * load is running: until it answers, the forms still hold the earlier load, and the overlay stops
 * the mouse but not the keyboard.
 *
 * @param {string} currentLocale - The selected locale.
 * @param {string[]} savedLocales - The locales the save keeps.
 * @returns {boolean}
 */
const diocesanSaveReady = (currentLocale, savedLocales) => {
    if (DiocesanLoadPending || DiocesanLoadedLocale !== currentLocale) {
        return false;
    }
    const loadedLocales = Array.isArray(CalendarData.metadata?.locales) ? CalendarData.metadata.locales : [];
    const translations = TranslationData.get(API.path);
    return loadedLocales.every(locale => locale === currentLocale
        || !savedLocales.includes(locale)
        || translations?.has(locale) === true);
};

/**
 * The name the events catalog gives a celebration: the diocese's own catalog if loaded, which
 * has its nation's celebrations too, otherwise the General Roman Calendar's.
 *
 * @param {string} eventKey
 * @returns {string|undefined}
 */
const catalogEventName = (eventKey) => {
    for (const events of catalogsInLookupOrder()) {
        const name = events.find(event => event.event_key === eventKey)?.name;
        if (name) {
            return name;
        }
    }
    return undefined;
};

/**
 * The diocesan form's current locale, as selected: API.locale follows it on a load only, which a
 * calendar not created yet (PUT) does not start when the locale changes.
 * @returns {string}
 */
const diocesanCurrentLocale = () => document.querySelector('.currentLocalizationChoices')?.value ?? API.locale;

/**
 * The nation the diocesan form depends on, or '' when none is chosen.
 * @returns {string}
 */
const diocesanNation = () => document.getElementById('diocesanCalendarNationalDependency')?.value ?? '';

/**
 * The URL of a nation's events catalog, which lists the General Roman Calendar's celebrations
 * together with the nation's own (what the national form loads as its catalog).
 *
 * @param {string} nation - An ISO 3166-1 alpha-2 code.
 * @returns {string}
 */
const nationalEventsUrl = nation => `${EventsUrl}/nation/${nation}`;

/**
 * The URL of the Ambrosian rite's events catalog, its sanctorale.
 * @type {string}
 */
const AmbrosianEventsUrl = `${EventsUrl}/${AMBROSIAN_RITE}`;

/**
 * The URL of the open diocese's own events catalog: on the Ambrosian rite's path for an Ambrosian
 * diocese.
 *
 * @returns {string}
 */
const diocesanEventsUrl = () => (isAmbrosianDiocese()
    ? `${AmbrosianEventsUrl}/diocese/${API.key}`
    : `${EventsUrl}/${API.category}/${API.key}`);

/**
 * The URL of the catalog the diocesan patron editor offers its celebrations from: the nation's,
 * or for an Ambrosian diocese the Ambrosian rite's (its nation is not a liturgical tier).
 *
 * @param {string} nation - An ISO 3166-1 alpha-2 code.
 * @returns {string}
 */
const patronCatalogUrl = nation => (isAmbrosianDiocese() ? AmbrosianEventsUrl : nationalEventsUrl(nation));

/**
 * The URLs of the catalogs catalogsInLookupOrder reads, in its order.
 *
 * @param {string} nation - The diocese's nation, or ''.
 * @returns {string[]}
 */
const catalogUrlsInLookupOrder = (nation) => {
    if (isAmbrosianDiocese()) {
        return [diocesanEventsUrl(), AmbrosianEventsUrl];
    }
    return [`${EventsUrl}/${API.category}/${API.key}`, ...(nation === '' ? [] : [nationalEventsUrl(nation)]), EventsUrl];
};

/**
 * The events catalogs the diocesan editor reads, in the order it reads them: the diocese's own
 * if loaded, then its nation's (the General Roman Calendar's celebrations and the nation's), then
 * the General Roman Calendar's, each in the current locale if loaded, else in the interface's.
 * An Ambrosian diocese reads its own, then the Ambrosian rite's.
 *
 * @returns {LiturgicalEvent[][]}
 */
const catalogsInLookupOrder = () => {
    const isDiocese = API.category === 'diocese';
    const nation = isDiocese ? diocesanNation() : '';
    const locale = isDiocese ? diocesanCurrentLocale() : API.locale;
    return catalogUrlsInLookupOrder(nation)
        .map(url => {
            const byLocale = EventsCollection.get(url);
            return byLocale?.get(locale) ?? byLocale?.get(LOCALE);
        })
        .filter(Array.isArray);
};

/**
 * The patron editor's catalog of `nation` in `locale` (patronCatalogUrl), from EventsCollection
 * or fetched into it.
 *
 * @param {string} nation
 * @param {string} locale
 * @returns {Promise<LiturgicalEvent[]>} Rejects if the catalog could not be loaded.
 */
const loadNationalEvents = (nation, locale) => loadEventsCatalog(patronCatalogUrl(nation), locale);

/**
 * The events catalog at `url` in `locale`, from EventsCollection or fetched into it.
 * Stored apart from what the national form loads: EventsLoader and #existingLiturgicalEventsList
 * are left as they are. A failed fetch is not stored, so the next open asks again.
 *
 * @param {string} url
 * @param {string} locale
 * @returns {Promise<LiturgicalEvent[]>} Rejects if the catalog could not be loaded.
 */
const loadEventsCatalog = (url, locale) => {
    const cached = EventsCollection.get(url)?.get(locale);
    if (Array.isArray(cached)) {
        return Promise.resolve(cached);
    }
    // One request at a time per catalog: the prefetch and the pop-up share it.
    const key = `${url}|${locale}`;
    if (!NationalEventsRequests.has(key)) {
        NationalEventsRequests.set(key, fetchNationalEvents(url, locale).finally(() => NationalEventsRequests.delete(key)));
    }
    return NationalEventsRequests.get(key);
};

/**
 * The national events catalogs being fetched, by `url|locale`.
 * @type {Map<string, Promise<LiturgicalEvent[]>>}
 */
const NationalEventsRequests = new Map();

/**
 * Fetches an events catalog in `locale` and stores it in EventsCollection.
 *
 * @param {string} url - patronCatalogUrl(nation) or diocesanEventsUrl()
 * @param {string} locale
 * @returns {Promise<LiturgicalEvent[]>}
 */
const fetchNationalEvents = async (url, locale) => {
    const headers = { Accept: 'application/json' };
    if (locale) {
        headers['Accept-Language'] = locale.replaceAll('_', '-');
    }
    // Public: the events catalog answers with a wildcard Access-Control-Allow-Origin.
    const response = await fetch(withClientKey(url), { method: 'GET', headers, credentials: 'omit' });
    if (!response.ok) {
        throw new Error(`${response.status} ${response.statusText}: ${url}`);
    }
    const json = await response.json();
    if (!Array.isArray(json?.litcal_events)) {
        throw new Error(`No litcal_events in ${url}`);
    }
    const events = json.litcal_events.map(el => LiturgicalEvent.fromObject(el));
    if (!EventsCollection.has(url)) {
        EventsCollection.set(url, new Map());
    }
    EventsCollection.get(url).set(locale, events);
    return events;
};

/**
 * The grade the events catalog gives a celebration, looked up as catalogEventName looks up its name.
 *
 * @param {string} eventKey
 * @returns {number|undefined}
 */
const catalogEventGrade = (eventKey) => {
    for (const events of catalogsInLookupOrder()) {
        const grade = events.find(event => event.event_key === eventKey)?.grade;
        if (Number.isInteger(grade) && grade >= 0) {
            return grade;
        }
    }
    return undefined;
};

/**
 * Keys of the diocese's celebrations: those of the carousel's named rows, unsaved ones included,
 * and those of the loaded calendar's rows that `rowFilter` keeps.
 *
 * @param {(row: Object) => boolean} rowFilter - Which loaded rows count.
 * @returns {Set<string>}
 */
const diocesanEventKeys = rowFilter => new Set([
    ...Array.from(document.querySelectorAll('.carousel-item .litEventName'))
        .filter(input => input.value !== '' && input.dataset.valuewas)
        .map(input => input.dataset.valuewas),
    ...(Array.isArray(CalendarData.litcal) ? CalendarData.litcal : [])
        .filter(row => rowFilter(row) && typeof row?.liturgical_event?.event_key === 'string')
        .map(row => row.liturgical_event.event_key)
]);

/**
 * The keys of the celebrations the property editor has lines for, added this session included
 * and removed ones left out.
 *
 * @returns {Set<string>}
 */
const diocesanPropertyKeys = () => propertyKeys(DiocesanPropertyLines);

/**
 * The diocese's own celebrations, which cannot be made its patrons: its dated celebrations and
 * those the property editor has lines for (a celebration it changes keeps its own title there).
 *
 * @returns {Set<string>}
 */
const diocesanOwnEventKeys = () => new Set([...diocesanDatedEventKeys(), ...diocesanPropertyKeys()]);

/**
 * The diocese's dated celebrations: the keys of the carousel's named rows, unsaved ones included,
 * and of the loaded calendar's rows that are neither patron nor `setProperty` rows. The property
 * pop-up does not offer them: a diocese gives its own celebrations their grade, common and name
 * in their dated row.
 *
 * @returns {Set<string>}
 */
const diocesanDatedEventKeys = () => diocesanEventKeys(row => !isPatronRow(row) && !isPropertyRow(row));

/**
 * The locales the patron editor shows a title column for, and which of them cannot be edited.
 *
 * `locales` are the selected locales of the calendar, the current one first. `unloadedLocales`
 * are those of an existing calendar (other than the current one) whose names it had when it
 * loaded but which have not loaded: their titles on the server are unknown, so none may be
 * typed over them. A locale added since the load has no names to lose, and is editable.
 *
 * @returns {{ locales: string[], unloadedLocales: Set<string> }}
 */
const diocesanPatronLocales = () => {
    const current = document.querySelector('.currentLocalizationChoices')?.value ?? '';
    const selected = Array.from(document.querySelector('#diocesanCalendarLocales')?.selectedOptions ?? [], ({ value }) => value);
    const locales = selected.includes(current) ? [current, ...selected.filter(locale => locale !== current)] : selected;
    const loadedLocales = Array.isArray(CalendarData.metadata?.locales) ? CalendarData.metadata.locales : [];
    const translations = TranslationData.get(API.path);
    const unloadedLocales = new Set(API.method === 'PATCH'
        ? locales.filter(locale => locale !== current && loadedLocales.includes(locale) && translations?.has(locale) !== true)
        : []);
    return { locales, unloadedLocales };
};

/**
 * A control of the patron editor, described so that it can be found again once the editor is
 * drawn anew: the add button, or a row's field (a title by its locale) or remove button.
 *
 * @typedef {Object} PatronFocusTarget
 * @property {boolean} [add] - The add button.
 * @property {string} [eventKey] - The row.
 * @property {string} [field] - The row's `data-field`.
 * @property {string} [locale] - The title's `data-locale`.
 * @property {boolean} [remove] - The row's remove button.
 * @property {boolean} [firstTitle] - The row's first enabled title input.
 * @property {number|null} [selectionStart]
 * @property {number|null} [selectionEnd]
 */

/**
 * Describes the patron editor's control that has the focus, if one has.
 *
 * @param {HTMLElement} container - #diocesanPatronCelebrations.
 * @returns {PatronFocusTarget|null}
 */
const patronFocusTarget = (container) => {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || !container.contains(active)) {
        return null;
    }
    if (active.id === 'addDiocesanPatron') {
        return { add: true };
    }
    const eventKey = active.closest('tr[data-event-key]')?.dataset.eventKey;
    if (eventKey === undefined) {
        return null;
    }
    if (active.classList.contains('removePatronRow')) {
        return { eventKey, remove: true };
    }
    if (!active.dataset.field) {
        return null;
    }
    const target = { eventKey, field: active.dataset.field, locale: active.dataset.locale };
    if (active instanceof HTMLInputElement && active.type === 'text') {
        target.selectionStart = active.selectionStart;
        target.selectionEnd = active.selectionEnd;
    }
    return target;
};

/**
 * Focuses the patron editor's control a {@link PatronFocusTarget} describes, if it is there.
 *
 * @param {HTMLElement} container - #diocesanPatronCelebrations.
 * @param {PatronFocusTarget} target
 */
const focusPatronControl = (container, target) => {
    const el = findPatronControl(container, target);
    if (!el || el.disabled) {
        return;
    }
    el.focus();
    restorePatronCaret(el, target);
};

/**
 * The control of the patron editor a focus target names.
 *
 * @param {HTMLElement} container - #diocesanPatronCelebrations
 * @param {PatronFocusTarget} target
 * @returns {HTMLElement|null}
 */
const findPatronControl = (container, target) => {
    if (target.add) {
        return container.querySelector('#addDiocesanPatron');
    }
    // Compared, not put in a selector: an event key is data.
    const tr = Array.from(container.querySelectorAll('tr[data-event-key]')).find(row => row.dataset.eventKey === target.eventKey);
    if (!tr) {
        return null;
    }
    if (target.remove) {
        return tr.querySelector('.removePatronRow');
    }
    const controls = Array.from(tr.querySelectorAll('[data-field]'));
    if (target.firstTitle) {
        return controls.find(control => control.dataset.field === 'title' && !control.disabled) ?? null;
    }
    return controls.find(control => control.dataset.field === target.field && control.dataset.locale === target.locale) ?? null;
};

/**
 * Puts the caret of a text input back where the focus target says it was.
 *
 * @param {HTMLElement} el
 * @param {PatronFocusTarget} target
 */
const restorePatronCaret = (el, target) => {
    if (!(el instanceof HTMLInputElement) || el.type !== 'text' || !Number.isInteger(target.selectionStart)) {
        return;
    }
    try {
        el.setSelectionRange(target.selectionStart, target.selectionEnd ?? target.selectionStart);
    } catch {
        // The caret stays where focus put it.
    }
};

/**
 * The year inputs of the patron editor holding text that is not a number, by `eventKey|field`.
 * Such text cannot be written back into a new number input, so a redraw keeps these inputs
 * themselves (restoreUnreadableYearDrafts): what was typed stays there to correct.
 *
 * @param {HTMLElement} container - #diocesanPatronCelebrations
 * @returns {Map<string, HTMLInputElement>}
 */
const unreadableYearDrafts = (container) => {
    const drafts = new Map();
    for (const input of container.querySelectorAll('tr[data-event-key] input[data-field$="_year"]')) {
        const key = `${input.closest('tr').dataset.eventKey}|${input.dataset.field}`;
        if (PatronUnreadableYears.has(key) && input.validity?.badInput) {
            drafts.set(key, input);
        }
    }
    return drafts;
};

/**
 * Puts the inputs unreadableYearDrafts kept in place of the ones just drawn, with their row's
 * errors as the editor draws them: the field being typed in keeps its error hidden until it is
 * left. An unreadable year without its input to correct is forgotten, so it cannot block a save
 * that nothing in the editor could unblock.
 *
 * @param {HTMLElement} container - #diocesanPatronCelebrations
 * @param {Map<string, HTMLInputElement>} drafts
 * @param {{ eventKey: string, shown: Set<string> }|null} typing - From yearBeingTyped
 */
const restoreUnreadableYearDrafts = (container, drafts, typing) => {
    for (const key of Array.from(PatronUnreadableYears)) {
        if (!drafts.has(key)) {
            PatronUnreadableYears.delete(key);
        }
    }
    for (const [key, draft] of drafts) {
        const [eventKey, field] = key.split('|');
        const tr = Array.from(container.querySelectorAll('tr[data-event-key]')).find(row => row.dataset.eventKey === eventKey);
        const drawn = tr?.querySelector(`[data-field="${field}"]`);
        if (drawn) {
            drawn.parentElement.querySelector('.invalid-feedback')?.remove();
            drawn.replaceWith(draft);
            const row = DiocesanPatronState.find(patronRow => patronRow.event_key === eventKey);
            if (row) {
                showPatronYearErrors(tr, withoutTypedYearError(row, typing));
            }
        }
    }
};

/**
 * Shows a patron row's year errors from its state.
 *
 * @param {HTMLTableRowElement} tr
 */
const markPatronRowYears = (tr) => {
    const row = DiocesanPatronState.find(patronRow => patronRow.event_key === tr.dataset.eventKey);
    if (row) {
        showPatronYearErrors(tr, patronYearErrors(row));
    }
};

/**
 * Starts loading the national events catalog of the chosen diocese's nation, in the form's current
 * locale, unless it is there already: the "Designate patron" pop-up then opens with its list
 * ready, and the editor names the nation's own celebrations as soon as it has them, by drawing
 * itself again. A failure is only logged here: the pop-up asks again, and says so if it fails.
 * For an Ambrosian diocese it loads the Ambrosian rite's catalog instead (patronCatalogUrl),
 * whatever its nation, and the diocese's own catalog too.
 */
const prefetchNationalEvents = () => {
    const nation = diocesanNation();
    const locale = diocesanCurrentLocale();
    if (isAmbrosianDiocese()) {
        prefetchEventsCatalog(diocesanEventsUrl(), nation, locale, `${diocesanEventsUrl()}|${locale}`);
    } else if (nation === '') {
        return;
    }
    prefetchEventsCatalog(patronCatalogUrl(nation), nation, locale, `${nation}|${locale}`);
};

/**
 * Starts loading the catalog at `url` in `locale` for the diocesan editor, unless it is there
 * already or its prefetch has failed (PrefetchFailed, by `key`); draws the editor again once it
 * is there, if a row's name changed.
 *
 * @param {string} url
 * @param {string} nation - diocesanNation()
 * @param {string} locale - diocesanCurrentLocale()
 * @param {string} key - The PrefetchFailed key.
 */
const prefetchEventsCatalog = (url, nation, locale, key) => {
    if (!locale || PrefetchFailed.has(key) || Array.isArray(EventsCollection.get(url)?.get(locale))) {
        return;
    }
    const redraw = redrawWhenRowNamesChange(nation, locale);
    loadEventsCatalog(url, locale).then(redraw, error => {
        // Not tried again on every redraw: the pop-up asks again itself, and warns if it fails.
        PrefetchFailed.add(key);
        console.warn(error);
    });
};

/**
 * Notes the patron rows' catalog names now, and returns what draws the editor again once a
 * national catalog has arrived: only if a row's name changed, and only while the editor still
 * reads that nation's catalog in that locale.
 *
 * @param {string} nation
 * @param {string} locale
 * @returns {() => void}
 */
const redrawWhenRowNamesChange = (nation, locale) => {
    const namesBefore = new Map(DiocesanPatronState.map(row => [row.event_key, catalogEventName(row.event_key)]));
    return () => {
        const stillRead = diocesanNation() === nation && diocesanCurrentLocale() === locale;
        if (stillRead && DiocesanPatronState.some(row => catalogEventName(row.event_key) !== namesBefore.get(row.event_key))) {
            renderDiocesanPatronRows();
        }
    };
};

/**
 * The national catalogs, by `nation|locale`, whose prefetch failed: openPatronPromptForDiocese
 * asks for them again, and forgets them once it has them.
 * @type {Set<string>}
 */
const PrefetchFailed = new Set();

/**
 * The patron row whose year field is being typed in, with the year fields that show an error: a
 * redraw keeps that row's errors as they were shown (an error shown follows the state, a new one
 * waits until the field is left), as typing alone would.
 *
 * @param {HTMLElement} container - #diocesanPatronCelebrations
 * @returns {{ eventKey: string, shown: Set<string> }|null}
 */
const yearBeingTyped = (container) => {
    const el = document.activeElement;
    if (!(el instanceof HTMLInputElement) || !container.contains(el) || !/^(since|until)_year$/.test(el.dataset.field ?? '')) {
        return null;
    }
    const tr = el.closest('tr[data-event-key]');
    const shown = new Set(['since_year', 'until_year']
        .filter(field => tr?.querySelector(`[data-field="${field}"]`)?.classList.contains('is-invalid')));
    return { eventKey: tr?.dataset.eventKey, shown };
};

/**
 * A patron row's year errors; for the row being typed in (see yearBeingTyped), only those of the
 * fields that already show one.
 *
 * @param {import('./diocesanPatronRows.js').PatronRow} row
 * @param {{ eventKey: string, shown: Set<string> }|null} typing
 * @returns {Object<string, string>}
 */
const withoutTypedYearError = (row, typing) => {
    const errors = patronYearErrors(row);
    if (typing?.eventKey !== row.event_key) {
        return errors;
    }
    return Object.fromEntries(Object.entries(errors).filter(([field]) => typing.shown.has(field)));
};

/**
 * A locale's name in the interface's language, as the diocesan editors label their titles; its
 * code where it has none.
 *
 * @param {string} locale - e.g. `it_IT`
 * @returns {string}
 */
const diocesanLocaleName = (locale) => {
    try {
        return new Intl.DisplayNames([LOCALE.replaceAll('_', '-')], { type: 'language' }).of(locale.replaceAll('_', '-')) ?? locale;
    } catch {
        return locale;
    }
};

/**
 * The Messages the patron editor is drawn with: for an Ambrosian diocese, its help names the
 * celebrations of the Ambrosian rite rather than those of the General Roman Calendar or the nation.
 * @returns {Object}
 */
const patronEditorMessages = () => (isAmbrosianDiocese()
    ? { ...Messages, 'Patronal celebrations help': Messages['Patronal celebrations help ambrosian'] }
    : Messages);

/**
 * Draws the patron editor from DiocesanPatronState into #diocesanPatronCelebrations, shown
 * whenever a diocese is chosen (even one without a calendar, so it can be given patrons) and
 * hidden and emptied otherwise. Values typed survive it: the input handler keeps them in the state.
 *
 * The focus survives it too: a control of the editor that had it has it again once drawn, unless
 * `focus` names the control to move it to. The add button is drawn disabled while a load is
 * pending, and disabled and hidden, as initPermissionUI() does with the page's other
 * `data-requires-auth` buttons, while the user is not authenticated.
 *
 * @param {Object} [options]
 * @param {PatronFocusTarget} [options.focus] - Where to move the focus, if not where it was.
 */
const renderDiocesanPatronRows = ({ focus } = {}) => {
    const container = document.getElementById('diocesanPatronCelebrations');
    if (!container) {
        return;
    }
    const focusTarget = focus ?? patronFocusTarget(container);
    if (!diocesanCalendarChosen()) {
        container.innerHTML = '';
        container.hidden = true;
        return;
    }
    prefetchNationalEvents();
    const { locales, unloadedLocales } = diocesanPatronLocales();
    const drafts = unreadableYearDrafts(container);
    const typing = yearBeingTyped(container);
    container.innerHTML = patronEditorHtml(DiocesanPatronState, {
        locales,
        unloadedLocales,
        cachedFor:       locale => TranslationData.get(API.path)?.get(locale),
        catalogName:     catalogEventName,
        messages:        patronEditorMessages(),
        localeName:      diocesanLocaleName,
        rowErrors:       row => withoutTypedYearError(row, typing),
        loadedGrade:     eventKey => LoadedPatronGrades.get(eventKey)
    });
    restoreUnreadableYearDrafts(container, drafts, typing);
    syncDiocesanAddButton(container.querySelector('#addDiocesanPatron'));
    container.hidden = false;
    if (focusTarget) {
        focusPatronControl(container, focusTarget);
    }
};

/**
 * Where the focus goes when the "Designate patron" pop-up, opened by the diocesan patron editor,
 * has closed: the row it added, or nothing (the pop-up was cancelled).
 * @type {PatronFocusTarget|null}
 */
let PendingPatronFocus = null;

/**
 * Points the "Designate patron" pop-up at the diocesan patron editor, as it opens from the
 * editor's add button: its input offers the celebrations of the diocese's events catalog that
 * are neither the diocese's own nor already a patron row, from a datalist of its own, and must
 * be one of them. The national form never sees that list (restorePatronPrompt).
 *
 * @param {HTMLElement} modal - #makePatronActionPrompt.
 */
const openPatronPromptForDiocese = (modal) => {
    const input = modal.querySelector('.existingLiturgicalEventName');
    const list = document.getElementById('diocesanPatronCandidatesList');
    if (!input || !list) {
        return;
    }
    // Kept from the national form's state only, should the pop-up open again before it has closed.
    if (modal.dataset.patronTarget !== 'diocesan') {
        modal.dataset.patronRequiredWas = String(input.required);
    }
    modal.dataset.patronTarget = 'diocesan';
    PendingPatronFocus = null;
    input.setAttribute('list', 'diocesanPatronCandidatesList');
    input.required = true;
    showPatronPromptWording(modal, input);
    // Empty until the nation's catalog is there, so nothing can be designated meanwhile.
    list.innerHTML = '';
    input.setAttribute('aria-busy', 'true');
    input.placeholder = Messages['Loading celebrations'];
    validateActionPromptInput(input);

    const nation = diocesanNation();
    const locale = diocesanCurrentLocale();
    const request = `${nation}|${locale}`;
    modal.dataset.patronCandidatesFor = request;
    const fill = events => {
        // Closed since, or opened again for another nation or locale: this answer is not for it.
        if (modal.dataset.patronTarget !== 'diocesan' || modal.dataset.patronCandidatesFor !== request) {
            return;
        }
        input.removeAttribute('aria-busy');
        input.removeAttribute('placeholder');
        const excluded = new Set([...diocesanOwnEventKeys(), ...DiocesanPatronState.map(row => row.event_key)]);
        list.innerHTML = patronCandidates(events, excluded)
            .map(event => `<option value="${escapeHtml(event.event_key)}">${escapeHtml(event.name ?? '')}</option>`)
            .join('');
        validateActionPromptInput(input);
    };
    // The rows name the nation's own celebrations once its catalog is there.
    const redraw = redrawWhenRowNamesChange(nation, locale);
    loadDiocesanCandidates(nation, locale, PATRON_CANDIDATES_WARNINGS).then(({ events, loaded, warning }) => {
        if (loaded) {
            PrefetchFailed.delete(request);
        }
        if (warning !== undefined && modal.dataset.patronTarget === 'diocesan' && modal.dataset.patronCandidatesFor === request) {
            toastr['warning'](Messages[warning], Messages['Warning']);
        }
        fill(events);
        if (loaded) {
            redraw();
        }
    });
};

/**
 * Labels the "Designate patron" pop-up's input for the diocesan patron editor, by the rite whose
 * celebrations it offers; the national form's label is kept to give back.
 *
 * @param {HTMLElement} modal - #makePatronActionPrompt.
 * @param {HTMLInputElement} input - Its `.existingLiturgicalEventName`.
 */
const showPatronPromptLabel = (modal, input) => {
    const label = input.id ? modal.querySelector(`label[for="${input.id}"]`) : null;
    if (!label) return;
    if (label.dataset.nationalText === undefined) {
        label.dataset.nationalText = label.textContent;
    }
    label.textContent = Messages[isAmbrosianDiocese() ? 'Choose an Ambrosian patron celebration' : 'Choose a patron celebration'];
};

/**
 * Words the "Designate patron" pop-up for the diocesan patron editor. The national form's input
 * is not required there, so its label offers to create a celebration and its only feedback is
 * the "will be created" warning; here a celebration must be chosen from the list. The label's
 * own text is kept to give back (restoreNationalPromptWording), and an error is added under the
 * input, shown by Bootstrap while the input is invalid.
 *
 * @param {HTMLElement} modal - #makePatronActionPrompt.
 * @param {HTMLInputElement} input - Its `.existingLiturgicalEventName`.
 */
const showPatronPromptWording = (modal, input) => {
    showPatronPromptLabel(modal, input);
    let feedback = modal.querySelector('.invalid-feedback');
    if (!feedback) {
        feedback = document.createElement('div');
        feedback.className = 'invalid-feedback';
        feedback.dataset.patronFeedback = 'true';
        input.after(feedback);
    }
    if (feedback.dataset.patronFeedback === 'true') {
        feedback.textContent = Messages['Patron celebration not in list'];
        feedback.id = 'diocesanPatronPromptFeedback';
        // The error describes the input; what described it before is given back on restore.
        if (input.dataset.nationalDescribedby === undefined) {
            input.dataset.nationalDescribedby = input.getAttribute('aria-describedby') ?? '';
        }
        input.setAttribute('aria-describedby', feedback.id);
    }
    const warning = modal.querySelector('.text-warning');
    warning?.classList.add('d-none');
    warning?.classList.remove('d-block');
};

/**
 * Gives the "Designate patron" pop-up its national wording back: the label's own text, and no
 * error of the patron editor's under the input.
 *
 * @param {HTMLElement} modal - #makePatronActionPrompt.
 * @param {HTMLInputElement} input - Its `.existingLiturgicalEventName`.
 */
const restoreNationalPromptWording = (modal, input) => {
    const label = input.id ? modal.querySelector(`label[for="${input.id}"]`) : null;
    if (label && label.dataset.nationalText !== undefined) {
        label.textContent = label.dataset.nationalText;
        delete label.dataset.nationalText;
    }
    modal.querySelectorAll('.invalid-feedback[data-patron-feedback="true"]').forEach(feedback => feedback.remove());
    if (input.dataset.nationalDescribedby !== undefined) {
        if (input.dataset.nationalDescribedby === '') {
            input.removeAttribute('aria-describedby');
        } else {
            input.setAttribute('aria-describedby', input.dataset.nationalDescribedby);
        }
        delete input.dataset.nationalDescribedby;
    }
    input.removeAttribute('aria-invalid');
};

/**
 * Gives the "Designate patron" pop-up back to the national form, as the diocesan patron editor
 * found it: its input on #existingLiturgicalEventsList, required as it was.
 *
 * @param {HTMLElement} modal - #makePatronActionPrompt.
 */
const restorePatronPrompt = (modal) => {
    const input = modal.querySelector('.existingLiturgicalEventName');
    if (input) {
        input.setAttribute('list', 'existingLiturgicalEventsList');
        input.required = modal.dataset.patronRequiredWas === 'true';
        input.removeAttribute('aria-busy');
        input.removeAttribute('placeholder');
        restoreNationalPromptWording(modal, input);
    }
    delete modal.dataset.patronTarget;
    delete modal.dataset.patronRequiredWas;
    delete modal.dataset.patronCandidatesFor;
    const list = document.getElementById('diocesanPatronCandidatesList');
    if (list) {
        list.innerHTML = '';
    }
};

/**
 * Adds the celebration chosen in the "Designate patron" pop-up to the diocese's patron rows: at
 * its grade in the events catalog (a solemnity's at most), from this year, without an end and
 * with empty titles in every locale, even one whose names the diocese had for it before the row
 * was removed. Then closes the pop-up, which focuses the new row once it has closed.
 *
 * @param {HTMLElement} modal - #makePatronActionPrompt.
 */
/**
 * Every locale the diocese has or may have names in: the selected ones, the loaded calendar's,
 * and those of its cached names.
 *
 * @returns {Set<string>}
 */
const knownDiocesanLocales = () => new Set([
    ...diocesanPatronLocales().locales,
    ...(Array.isArray(CalendarData.metadata?.locales) ? CalendarData.metadata.locales : []),
    ...(TranslationData.get(API.path)?.keys() ?? [])
]);

const addDiocesanPatronFromPrompt = (modal) => {
    const input = modal.querySelector('.existingLiturgicalEventName');
    const eventKey = input?.value ?? '';
    const offered = Array.from(input?.list?.options ?? []).some(option => option.value === eventKey);
    const before = DiocesanPatronState;
    if (offered) {
        forgetUnreadableYears(eventKey);
        DiocesanPatronState = addPatron(DiocesanPatronState, {
            event_key: eventKey,
            grade:     catalogEventGrade(eventKey) ?? 6,
            year:      new Date().getUTCFullYear()
        });
    }
    if (DiocesanPatronState !== before) {
        // Its starting grade stays on offer, as a loaded row's does.
        LoadedPatronGrades.set(eventKey, DiocesanPatronState.find(row => row.event_key === eventKey).grade);
        DiocesanPatronState = updatePatron(DiocesanPatronState, eventKey, {
            titles: Object.fromEntries(Array.from(knownDiocesanLocales(), locale => [locale, '']))
        });
        PendingPatronFocus = { eventKey, firstTitle: true };
        renderDiocesanPatronRows();
        refreshMissingEventsRule();
    }
    bootstrap.Modal.getInstance(modal)?.hide();
};

/**
 * Whether the patron rows stop a diocesan save, with the reason shown: a year field holding text
 * that is not a number, a row with an invalid year, or a dated row sharing a patron row's key.
 *
 * @returns {boolean}
 */
const diocesanPatronSaveRefused = () => {
    // A patron row with an invalid or unreadable year is not sent: drawn again, the editor marks
    // every such field.
    if (DiocesanPatronState.some(row => Object.keys(patronYearErrors(row)).length > 0)) {
        renderDiocesanPatronRows();
        toastr['error'](Messages['Patron rows invalid'], Messages['Error']);
        return true;
    }

    // Nor is a dated row sharing its key with a patron row: they would share one name in i18n.
    // A `setProperty` row is no dated row: loaded data may give a patron's key property lines too.
    const patronKeys = new Set(DiocesanPatronState.map(row => row.event_key));
    if (CalendarData.litcal.some(item => !isPatronRow(item) && !isPropertyRow(item) && patronKeys.has(item.liturgical_event.event_key))) {
        toastr['error'](Messages['Event key is a patron celebration'], Messages['Error']);
        return true;
    }
    return false;
};

/**
 * The fields of a patron row whose errors the editor shows: its years, its reason and its decree (API #1256).
 * @type {string[]}
 */
const PATRON_CHECKED_FIELDS = ['since_year', 'until_year', 'reason', 'decree_authority', 'decree_protocol', 'decree_date'];

/**
 * Shows a patron row's errors on its year, reason and decree inputs, as the editor would render them.
 *
 * @param {HTMLTableRowElement} tr
 * @param {Object<string, string>} errors - Message keys, by field, from patronRowErrors.
 */
const showPatronYearErrors = (tr, errors) => {
    const index = Array.from(tr.parentElement?.children ?? []).indexOf(tr);
    for (const field of PATRON_CHECKED_FIELDS) {
        const input = tr.querySelector(`[data-field="${field}"]`);
        if (!input) {
            continue;
        }
        const invalid = errors[field] !== undefined;
        input.classList.toggle('is-invalid', invalid);
        let feedback = input.parentElement.querySelector('.invalid-feedback');
        if (!invalid) {
            feedback?.remove();
            input.removeAttribute('aria-invalid');
            input.removeAttribute('aria-describedby');
            continue;
        }
        if (!feedback) {
            feedback = document.createElement('div');
            feedback.className = 'invalid-feedback';
            input.after(feedback);
        }
        feedback.id = patronErrorId(index, field);
        feedback.textContent = Messages[errors[field]];
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', feedback.id);
    }
};

/**
 * Keeps a value typed in the patron editor in DiocesanPatronState, without drawing the editor
 * again (which would move the caret): only the row's year errors are updated.
 *
 * @param {Event} ev - An input event from a `.patronField`.
 */
const diocesanPatronFieldInput = (ev) => {
    const el = ev.target;
    const tr = el.closest('tr[data-event-key]');
    if (!tr) {
        return;
    }
    const eventKey = tr.dataset.eventKey;
    const { field } = el.dataset;
    let changes;
    if (field === 'title') {
        changes = { titles: { [el.dataset.locale]: el.value } };
    } else if (field === 'reason') {
        changes = { reason: el.value };
    } else if (field.startsWith('decree_')) {
        const row = DiocesanPatronState.find(patronRow => patronRow.event_key === eventKey);
        changes = { decree: withDecreeField(row?.decree, field, el.value) };
    } else if (['grade', 'since_year', 'until_year'].includes(field)) {
        const number = el.value === '' ? null : Number(el.value);
        changes = { [field]: Number.isNaN(number) ? null : number };
        if (field !== 'grade') {
            noteUnreadableYear(eventKey, field, el);
        }
    } else {
        return;
    }
    DiocesanPatronState = updatePatron(DiocesanPatronState, eventKey, changes);
    // While typing, an error already shown is updated or cleared, but no new one appears: that
    // waits until the field is left (diocesanPatronYearLeft), so "2" is not an error on its way to "2030".
    const row = DiocesanPatronState.find(patronRow => patronRow.event_key === eventKey);
    if (row) {
        showPatronYearErrors(tr, shownErrorsOnly(tr, patronYearErrors(row)));
    }
};

/**
 * Remembers whether a year input holds text that is not a number (see PatronUnreadableYears).
 *
 * @param {string} eventKey
 * @param {'since_year'|'until_year'} field
 * @param {HTMLInputElement} input
 */
const noteUnreadableYear = (eventKey, field, input) => {
    const unreadable = `${eventKey}|${field}`;
    if (input.validity?.badInput) {
        PatronUnreadableYears.add(unreadable);
    } else {
        PatronUnreadableYears.delete(unreadable);
    }
};

/**
 * The errors of a patron row's year fields that already show one.
 *
 * @param {HTMLTableRowElement} tr
 * @param {Object<string, string>} errors - The message keys, by field
 * @returns {Object<string, string>}
 */
const shownErrorsOnly = (tr, errors) => Object.fromEntries(Object.entries(errors)
    .filter(([field]) => tr.querySelector(`[data-field="${field}"]`)?.classList.contains('is-invalid')));

/**
 * Shows a patron row's year errors once one of its year fields is left.
 *
 * @param {FocusEvent} ev - A focusout event from a year field of the patron editor.
 */
const diocesanPatronYearLeft = (ev) => {
    const tr = ev.target.closest('tr[data-event-key]');
    if (tr) {
        markPatronRowYears(tr);
    }
};

/**
 * A patron row's year errors, counting a year field whose text is not a number (`1e`, `-`):
 * such a field reads as empty, which for Until would otherwise save the row with no end year.
 *
 * @param {import('./diocesanPatronRows.js').PatronRow} row
 * @returns {Object<string, string>} The message keys, by field
 */
const patronYearErrors = (row) => {
    const errors = { ...patronRowErrors(row) };
    const unreadable = { since_year: 'Patron since year invalid', until_year: 'Patron until year invalid' };
    for (const [field, messageKey] of Object.entries(unreadable)) {
        if (PatronUnreadableYears.has(`${row.event_key}|${field}`)) {
            errors[field] = messageKey;
        }
    }
    return errors;
};


/**
 * Enable or disable nation-dependent inputs on the diocesan calendar form.
 *
 * @param {boolean} enabled - true to enable inputs, false to disable
 */
const setDiocesanNationDependentInputsEnabled = (enabled) => {
    const dioceseInput = document.getElementById('diocesanCalendarDioceseName');
    const dioceseHelp = document.getElementById('diocesanCalendarDioceseNameHelp');
    const diocesanCalendarGroup = document.getElementById('diocesanCalendarGroup');
    const diocesanCalendarLocales = document.getElementById('diocesanCalendarLocales');
    const currentLocalizationDiocesan = document.getElementById('currentLocalizationDiocesan');
    const diocesanCalendarTimezone = document.getElementById('diocesanCalendarTimezone');

    dioceseInput.disabled = !enabled;
    dioceseHelp.classList.toggle('d-none', enabled);
    diocesanCalendarGroup.disabled = !enabled;
    diocesanCalendarLocales.disabled = !enabled;
    $(diocesanCalendarLocales).multiselect(enabled ? 'enable' : 'disable');
    currentLocalizationDiocesan.disabled = !enabled;
    diocesanCalendarTimezone.disabled = !enabled;
};

/**
 * Event handlers for the calendar forms
 */

/**
 * Resets the diocesan carousel forms, to clear any previously loaded diocesan data:
 * keeps the first three (header) rows, removes the data rows and their titles,
 * and restores the default common (Proper), color (white) and data-valuewas
 * of what remains, and forgets the patron rows and the loaded locale. It leaves any
 * running load alone: a caller that drops the diocese calls cancelDiocesanLoads() first.
 */
const resetDiocesanCarouselForms = () => {
    document.querySelectorAll('.carousel-item form').forEach(form => {
        form.reset();
        const rows = form.querySelectorAll('.row');
        // Keep first 3 rows (header rows), remove the rest (data rows)
        for (let i = 3; i < rows.length; i++) {
            rows[i].remove();
        }
        const dataGroupTitles = form.querySelectorAll('div.data-group-title');
        for (let i = 0; i < dataGroupTitles.length; i++) {
            dataGroupTitles[i].remove();
        }
        const litEventCommons = form.querySelectorAll('.litEventCommon');
        for (let i = 0; i < litEventCommons.length; i++) {
            $(litEventCommons[i]).multiselect('deselectAll', false).multiselect('select', 'Proper');
        }
        const litEventColors = form.querySelectorAll('.litEventColor');
        for (let i = 0; i < litEventColors.length; i++) {
            $(litEventColors[i]).multiselect('deselectAll', false).multiselect('select', 'white');
        }
        const litEventNames = form.querySelectorAll('.litEventName');
        for (let i = 0; i < litEventNames.length; i++) {
            litEventNames[i].setAttribute('data-valuewas', '');
        }
    });
    DiocesanPatronState = [];
    LoadedPatronGrades = new Map();
    forgetUnreadableYears();
    DiocesanLoadedLocale = null;
    renderDiocesanPatronRows();
    forgetDiocesanPropertyRows();
};

/**
 * Handles the change event for the national calendar select list.
 *
 * When the selected national calendar changes, we need to update the list of dioceses, locales, and timezones.
 * This function is called when the user selects a different national calendar from the select list.
 *
 * It disables the "Remove diocesan data" button, removes the diocese remove prompt if it exists, and resets the
 * selected diocese, list of dioceses for the current selected nation, diocesanCalendarGroup, list of locales for the
 * current selected nation, and list of timezones for the current selected nation.
 *
 * @param {Event} ev - The event object for the change event.
 */
const diocesanCalendarNationalDependencyChanged = (ev) => {
    console.log('National dependency changed', ev);
    const currentSelectedNation = ev.target.value;

    // Disable "Remove diocesan data" and "Save diocesan data" buttons
    const removeBtn = document.getElementById('removeExistingDiocesanDataBtn');
    const saveBtn = document.getElementById('saveDiocesanCalendar_btn');
    if (removeBtn) removeBtn.disabled = true;
    if (saveBtn) saveBtn.disabled = true;

    // The diocese remove prompt is created when existing Diocesan data is loaded
    const removePrompt = document.getElementById('removeDiocesanCalendarPrompt');
    if (removePrompt) {
        removePrompt.remove();
    }

    // Reset selected diocese and toggle disabled state based on nation selection
    document.getElementById('diocesanCalendarDioceseName').value = '';
    setDiocesanNationDependentInputsEnabled(currentSelectedNation !== '');

    // Disable diocese-dependent sections (carousel, forms) when nation changes
    // They will be re-enabled when a diocese is selected
    document.getElementById('diocesanCalendarDefinitionCardLinks').classList.add('diocesan-disabled');
    document.getElementById('carouselExampleIndicators').classList.add('diocesan-disabled');
    document.getElementById('diocesanOverridesContainer').classList.add('diocesan-disabled');

    // Reset carousel forms to clear any previously loaded diocesan data
    cancelDiocesanLoads();
    resetDiocesanCarouselForms();
    document.querySelector('#diocesanOverridesForm').reset();
    resetOtherLocalizationInputs();
    API.clear();
    // An Ambrosian diocese opened before leaves neither its locales nor its lock.
    CalendarOwnLocales.clear();
    lockAmbrosianDiocese(false);

    // Reset the list of dioceses for the current selected nation
    const diocesesForNation = Object.freeze(DiocesesList.find(item => item.country_iso.toUpperCase() === currentSelectedNation)?.dioceses ?? null);
    const diocesesListElement = document.getElementById('DiocesesList');
    diocesesListElement.innerHTML = '';
    if (currentSelectedNation === '') {
        diocesesListElement.innerHTML = '<option value=""></option>';
    }
    else if (currentSelectedNation === 'US') {
        diocesesForNation.forEach(item => {
            diocesesListElement.insertAdjacentHTML('beforeend', `<option data-value="${item.diocese_id}" value="${item.diocese_name} (${item.province})">`);
        });
    } else {
        diocesesForNation.forEach(item => {
            diocesesListElement.insertAdjacentHTML('beforeend', `<option data-value="${item.diocese_id}" value="${item.diocese_name}">`);
        });
    }

    // Reset the diocesanCalendarGroup
    document.getElementById('diocesanCalendarGroup').value = '';

    // Reset the list of locales for the current selected nation
    let localesForNation;
    if (LitCalMetadata.national_calendars_keys.includes(currentSelectedNation)) {
        localesForNation = Object.freeze(Object.entries(AvailableLocalesWithRegion).filter(([key, ]) => {
            return LitCalMetadata.national_calendars.find(item => item.calendar_id === currentSelectedNation).locales.includes(key);
        }));
    } else {
        localesForNation = currentSelectedNation !== ''
        ? Object.freeze(Object.entries(AvailableLocalesWithRegion).filter(([key, ]) => key.split('_').pop() === currentSelectedNation))
        : Object.freeze(Object.entries(AvailableLocalesWithRegion));
    }
    if (localesForNation.length > 0) {
        const diocesanCalendarLocales = document.getElementById('diocesanCalendarLocales');
        diocesanCalendarLocales.innerHTML = localesForNation.map(item => `<option value="${item[0]}" selected>${item[1]}</option>`).join('');
        $(diocesanCalendarLocales).multiselect('rebuild');
        const currentLocalization = document.querySelector('.currentLocalizationChoices');
        currentLocalization.innerHTML = localesForNation.map(item => `<option value="${item[0]}">${item[1]}</option>`).join('');
        //currentLocalization.value = '';
    } else {
        // this should never be the case?
    }

    // Reset the list of timezones for the current selected nation
    const timezonesForCountry = currentSelectedNation !== '' ? tzdata.filter(tz => tz.countryCode === currentSelectedNation): tzdata;
    const timezonesOptions = timezonesForCountry.map(tz => `<option value="${tz.name}" title="${tz.alternativeName} (${tz.mainCities.join(' - ')})">${tz.name} (${tz.abbreviation})</option>`);
    document.querySelector('#diocesanCalendarTimezone').innerHTML = timezonesOptions.length ? timezonesOptions.join('') : '<option value=""></option>';
}

/**
 * Offers an existing diocesan calendar's locales, and selects them. A Roman diocese's are those of
 * `AvailableLocalesWithRegion` it has; an Ambrosian one's are its own, all of them, Latin included
 * (ICU has no `la_VA`), so the list of locales is rebuilt with them.
 * @param {string[]} locales - the calendar's `locales`
 */
const setDiocesanLocaleChoices = (locales) => {
    const diocesanCalendarLocales = document.querySelector('#diocesanCalendarLocales');
    const localesForDiocese = localizationChoicesFor(locales);
    if (isAmbrosianDiocese()) {
        diocesanCalendarLocales.innerHTML = localesForDiocese.map(([locale, label]) => `<option value="${locale}">${label}</option>`).join('');
        $(diocesanCalendarLocales).multiselect('rebuild');
    } else {
        diocesanCalendarLocales.value = locales;
    }
    document.querySelector('.currentLocalizationChoices').innerHTML = localesForDiocese.map(item => `<option value="${item[0]}">${item[1]}</option>`).join('');
    $('#diocesanCalendarLocales').multiselect('deselectAll', false).multiselect('select', locales);
};

/**
 * Handles the change event for the diocese name input in the diocesan calendar form.
 *
 * This function is triggered when the diocese name input changes. It processes the input
 * value, resets the form, and updates the calendar data and UI elements based on the selected diocese.
 * It also manages the API request setup, including the method and key, and handles the display of
 * localization options and timezone settings for the selected diocese.
 *
 * If the selected diocese is found in the diocesan calendars metadata, it enables the removal
 * of diocesan data and loads additional data for editing. Otherwise, it prepares the form for
 * creating a new diocesan calendar.
 *
 * @param {Event} ev - The event object for the change event.
 */
const diocesanCalendarDioceseNameChanged = (ev) => {
    // Raw, not escapeHtml()'d: it is matched against the list's option values, and
    // an escaped "St. John's" never matched its own option. removeDiocesanCalendarModal()
    // escapes the name itself where it becomes markup.
    const currentVal = ev.target.value;
    CalendarData = { litcal: [], i18n: {} };
    // A load of this diocese, if it has a calendar, starts below; one of the previous is dropped.
    cancelDiocesanLoads();
    // Rendered now, so a diocese without a calendar shows the editor's add button.
    DiocesanPatronState = [];
    LoadedPatronGrades = new Map();
    forgetUnreadableYears();
    DiocesanLoadedLocale = null;
    AmbrosianDioceseMissing = false;
    renderDiocesanPatronRows();
    forgetDiocesanPropertyRows();
    document.querySelectorAll('.carousel-item form').forEach(form => {
        form.reset();
        form.querySelectorAll('.row').forEach((row, idx) => {
            if (idx >= 3) {
                if (row.previousElementSibling && row.previousElementSibling.querySelector('.data-group-title')) {
                    row.previousElementSibling.remove();
                }
                row.remove();
            }
        });
        form.querySelectorAll('.litEventCommon').forEach(el => $(el).multiselect('deselectAll', false).multiselect('select', 'Proper'));
        form.querySelectorAll('.litEventColor').forEach(el => $(el).multiselect('deselectAll', false).multiselect('select', 'white'));
        form.querySelectorAll('.litEventName').forEach(el => el.setAttribute('data-valuewas', ''));
    });
    // Nor does the diocese chosen before leave its overrides of the national settings
    document.querySelector('#diocesanOverridesForm').reset();
    const forms = document.querySelectorAll('form');
    forms.forEach(form => form.classList.remove('was-validated'));
    const selectedOption = findDioceseOption(currentVal);
    if (selectedOption) {
        ev.target.classList.remove('is-invalid');
        resetOtherLocalizationInputs();

        // Enable diocese-dependent sections (carousel, forms, overrides)
        document.getElementById('diocesanCalendarDefinitionCardLinks').classList.remove('diocesan-disabled');
        document.getElementById('carouselExampleIndicators').classList.remove('diocesan-disabled');
        document.getElementById('diocesanOverridesContainer').classList.remove('diocesan-disabled');
        // Enable save button if authenticated (guard for pages without auth.js)
        const saveBtn = document.getElementById('saveDiocesanCalendar_btn');
        if (saveBtn && typeof Auth !== 'undefined' && Auth.isAuthenticated()) {
            saveBtn.disabled = false;
        }
        refreshMissingEventsRule();
        API.category = 'diocese';
        API.key = selectedOption.getAttribute('data-value');
        updateBreadcrumb(API.key, API.rite);
        console.log('selected diocese with key = ' + API.key);
        const diocesan_calendar = findDiocesanCalendar(API.key, API.rite);
        if (diocesan_calendar) {
            API.method = 'PATCH';

            // Enable "Remove diocesan data" button
            document.querySelector('#removeExistingDiocesanDataBtn').disabled = false;

            // Create "Remove diocesan data" modal
            document.body.insertAdjacentHTML('beforeend', removeDiocesanCalendarModal(currentVal, Messages));

            // Set diocesan group if applicable
            if (diocesan_calendar.hasOwnProperty('group')){
                document.querySelector('#diocesanCalendarGroup').value = diocesan_calendar.group;
            }

            // Set the list of locales for the current selected diocese
            setDiocesanLocaleChoices(diocesan_calendar.locales);

            // Set the timezone for the current selected diocese
            document.querySelector('#diocesanCalendarTimezone').value = diocesan_calendar.timezone;

            loadDiocesanCalendarData();
        } else {
            API.method = 'PUT';
            document.querySelector('#removeExistingDiocesanDataBtn').disabled = true;
            const removePrompt = document.getElementById('removeDiocesanCalendarPrompt');
            if (removePrompt) {
                removePrompt.remove();
            }
        }
    } else {
        ev.target.classList.add('is-invalid');
        // Keep diocese-dependent sections disabled when no valid diocese is selected
        document.getElementById('diocesanCalendarDefinitionCardLinks').classList.add('diocesan-disabled');
        document.getElementById('carouselExampleIndicators').classList.add('diocesan-disabled');
        document.getElementById('diocesanOverridesContainer').classList.add('diocesan-disabled');
        // Disable save button when no valid diocese is selected
        const saveBtnInvalid = document.getElementById('saveDiocesanCalendar_btn');
        if (saveBtnInvalid) saveBtnInvalid.disabled = true;
        updateBreadcrumb('');
    }
}

/**
 * Handles the delete button click event for the diocesan calendar form.
 *
 * This function manages the deletion of the diocesan calendar from the API.
 * It checks if the diocese currently selected is present in the list of diocesan calendars.
 * If it is, it sends a request to delete the diocesan calendar and resets the form.
 *
 * The function also updates the global metadata and resets the form inputs.
 *
 * The function handles form validation, error handling, and updates to the global
 * metadata after a successful delete. It sets the request method to DELETE,
 * the API.category to 'diocese', and the API.key based on the current selected calendar.
 *
 * @returns {void}
 */
const deleteDiocesanCalendarConfirmClicked = () => {
    // Check authentication before allowing delete
    if (!requireAuth(deleteDiocesanCalendarConfirmClicked)) {
        return;
    }

    document.querySelector('#overlay').classList.remove('hidden');
    const modalElement = document.getElementById('removeDiocesanCalendarPrompt');
    const modal = bootstrap.Modal.getInstance(modalElement);
    modal.toggle();
    document.querySelector('#diocesanCalendarNationalDependency').focus();

    // The request names its method itself, and the path does not depend on it. API.method stays
    // the loaded calendar's (PATCH): a delete left for review, or one that fails, keeps the
    // calendar, and the next save must not send DELETE.
    API.category = 'diocese';
    const diocese = document.querySelector('#diocesanCalendarDioceseName').value;
    API.key = findDioceseOption(diocese).dataset.value;

    const baseHeaders = new Headers({
        'Accept': 'application/json'
    });

    // The calendar the user confirmed: a delete resumed after a sign-in goes nowhere else.
    const confirmedPath = API.path;
    const confirmedId = `${API.category}/${API.key}`;
    const confirmedKey = API.key;
    const confirmedRite = API.rite;
    // The load the confirmed form came from: a later load, even of the same calendar, owns the form.
    const confirmedLoad = DiocesanLoadSeq;
    const makeDeleteRequest = () => makeAuthenticatedRequest('DELETE', confirmedPath, { headers: baseHeaders });

    // Wrap the entire delete flow so retry after login goes through all handlers
    const runDeleteFlow = () => {
        if (writeTargetChanged(confirmedPath, confirmedId, 'Delete not resumed')) {
            return Promise.resolve();
        }
        return makeDeleteRequest().then(async response => {
            // Handle auth errors - pass low-level request and full flow separately
            if (response.status === 401 || response.status === 403) {
                return await handleAuthError(response, makeDeleteRequest, runDeleteFlow);
            }
            return response;
        }).then(response => handleDeleteResponse(response, () => {
            forgetDiocesanCalendarMetadata(confirmedKey, confirmedRite);
            // Another diocese chosen meanwhile, or a later load, keeps its form: only the deleted one is cleared.
            if (API.path !== confirmedPath || DiocesanLoadSeq !== confirmedLoad) {
                return;
            }

            document.getElementById('diocesanCalendarNationalDependency').value = '';
            document.getElementById('diocesanCalendarNationalDependency').dispatchEvent(new CustomEvent('change', {
                bubbles: true,
                cancelable: true
              }));

            cancelDiocesanLoads();
            resetDiocesanCarouselForms();
            document.querySelector('#diocesanOverridesForm').reset();
            resetOtherLocalizationInputs();
            // Clear API state so auth:login handler doesn't act on deleted calendar
            API.clear();
        }, Messages['Diocesan calendar deleted'].replace('%s', confirmedKey)
        )).catch(error => {
            console.error(error);
            // Show user-facing feedback for unexpected errors (404, 500, network failures, etc.)
            const statusText = error?.status ? `${error.status} ${error.statusText || 'Error'}` : 'Network error';
            toastr["error"](statusText, Messages['Error']);
        }).finally(() => {
            document.querySelector('#overlay').classList.add('hidden');
        });
    };

    // Start the delete flow
    runDeleteFlow();
}

/**
 * Register a diocesan calendar the API has just created in the page's metadata.
 *
 * @param {Object} created - the created calendar's metadata, as the API answers it
 */
const registerCreatedDiocese = (created) => {
    const { diocese_id, diocese_name, ...rest } = created;
    // The id may already be listed, as the calendar of the diocese in another rite.
    const pushOnce = (list, id) => list.includes(id) || list.push(id);
    pushOnce(LitCalMetadata.diocesan_calendars_keys, diocese_id);
    LitCalMetadata.diocesan_calendars.push({ calendar_id: diocese_id, diocese: diocese_name, ...rest });
    pushOnce(LitCalMetadata.national_calendars.filter(el => el.calendar_id === created.nation)[0].dioceses, diocese_id);
    console.log('updated LitCalMetadata:', LitCalMetadata);
};

/**
 * Whether another calendar has been chosen since a save or delete was confirmed, as when it is
 * resumed after a sign-in. If so it is not sent, and the user is told.
 *
 * @param {string} confirmedPath - the API path of the calendar the write was confirmed for
 * @param {string} confirmedId - its category and key, for the message
 * @param {string} messageKey - 'Save not resumed' or 'Delete not resumed'
 * @returns {boolean}
 */
const writeTargetChanged = (confirmedPath, confirmedId, messageKey) => {
    if (API.path === confirmedPath) {
        return false;
    }
    toastr['warning'](Messages[messageKey].replace('%1$s', confirmedId), Messages['Warning']);
    document.querySelector('#overlay').classList.add('hidden');
    return true;
};

/**
 * Whether a diocesan save is refused before it starts, with the reason shown: no events, names
 * not loaded in all the calendar's locales, or patron or property rows that cannot be sent.
 *
 * @returns {boolean}
 */
const diocesanSaveRefused = () => {
    // Last guard: the API answers 422 to a diocesan calendar without events.
    if (saveBlockedForMissingEvents('diocese', diocesanEventCount())) {
        refreshMissingEventsRule();
        toastr['error'](Messages['Add at least one liturgical event before saving'], Messages['Error']);
        return true;
    }

    // An existing calendar is saved only once its names are loaded in all its locales (see diocesanSaveReady).
    const savedLocales = Array.from(document.querySelector('#diocesanCalendarLocales').selectedOptions, ({ value }) => value);
    if (API.method === 'PATCH' && !diocesanSaveReady(document.querySelector('.currentLocalizationChoices').value, savedLocales)) {
        toastr['error'](Messages['Calendar not loaded in this language'], Messages['Error']);
        return true;
    }

    return diocesanPatronSaveRefused() || diocesanPropertySaveRefused();
};

/**
 * The value of each of the diocese's overrides of the national settings the form offers,
 * `''` where none is chosen.
 *
 * @returns {Object<string, string>}
 */
const diocesanSettingsFields = () => Object.fromEntries(
    Object.entries(DIOCESAN_SETTING_FIELDS).map(([setting, selector]) => [setting, document.querySelector(selector).value])
);

/**
 * Validates the inputs of every filled row of the diocesan forms, telling the user of each
 * invalid one.
 *
 * @returns {boolean} Whether all are valid
 */
const diocesanFormsValid = () => {
    let formsValid = true;
    document.querySelectorAll('.carousel-item form .row').forEach(row => {
        if (row.querySelector('.litEventName').value !== '') {
            row.querySelectorAll('input,select').forEach(el => {
                if (el.checkValidity() === false) {
                    formsValid = false;
                    alert(el.validationMessage);
                }
                el.classList.add('was-validated');
            });
        }
    });
    return formsValid;
};

/**
 * Adds to i18n the dated rows' names in the other locales, from their locale inputs.
 *
 * @param {Object<string, Object<string, string>>} i18n - The payload's names, by locale
 * @param {string[]} eventKeys - The dated rows' keys
 */
const addDatedRowTranslations = (i18n, eventKeys) => {
    // Pre-fetch all elements with the class `litEventName` and `data-valuewas` attribute
    const litEventNameElements = document.querySelectorAll(`.litEventName[data-valuewas]`);

    // Create a Map for fast lookups of litEventNameElements by data-valuewas
    const litEventNameMap = new Map();
    litEventNameElements.forEach(el => {
        litEventNameMap.set(el.dataset.valuewas, el);
    });

    eventKeys.forEach(eventKey => {
        // Find the specific litEventNameEl
        const litEventNameEl = litEventNameMap.get(eventKey);

        if (litEventNameEl) {
            // Find all input elements with the data-locale attribute within the same parent
            const localeInputs = litEventNameEl.parentElement.querySelectorAll('input[data-locale]');

            localeInputs.forEach(el => {
                const locale = el.dataset.locale;
                const value = el.value;

                // Ensure the locale object exists in i18n
                if (false === i18n.hasOwnProperty(locale)) {
                    i18n[locale] = {};
                }

                // Assign the value to the corresponding eventKey
                i18n[locale][eventKey] = value;
            });
        }
    });
};

/**
 * Adds to i18n the names of the `setProperty` rows' celebrations, in every locale that has them:
 * the API replaces each locale's file of names, so a name left out would be deleted. A name the
 * dated or patron rows already set is kept.
 *
 * @param {Object<string, Object<string, string>>} i18n - The payload's names, by locale, changed in place
 * @param {string[]} locales - The locales the calendar announces
 */
const addPropertyNames = (i18n, locales) => {
    // A celebration added in this session, with no name loaded, is named by the catalog in each locale it is loaded in;
    // in the current locale, by the catalog in the interface's too, as the editor names it.
    const current = diocesanCurrentLocale();
    const catalogName = (locale, eventKey) => catalogEventNameIn(locale, eventKey)
        ?? (locale === current ? catalogEventName(eventKey) : undefined);
    const names = propertySaveNames(DiocesanPropertyLines, DiocesanPropertyNames, locales, catalogName);
    for (const locale of locales) {
        i18n[locale] ??= {};
        for (const [eventKey, name] of Object.entries(names[locale] ?? {})) {
            i18n[locale][eventKey] ??= name;
        }
    }
};

/**
 * The headers of a diocesan save, in the given locale if there is one.
 *
 * @param {string} locale
 * @returns {Headers}
 */
const diocesanSaveHeaders = (locale) => {
    const headers = new Headers({
        'Content-Type': 'application/json',
        'Accept': 'application/json'
    });
    if (locale) {
        headers.append('Accept-Language', locale.replaceAll('_', '-'));
    }
    return headers;
};

/**
 * The metadata of a diocesan save, read from the form.
 *
 * @param {string|null} diocese_id
 * @returns {Object}
 */
const diocesanSaveMetadata = (diocese_id) => {
    const selectedOptions = document.querySelector('#diocesanCalendarLocales').selectedOptions;
    const metadata = {
        diocese_id,
        diocese_name: document.querySelector('#diocesanCalendarDioceseName').value,
        nation: document.querySelector('#diocesanCalendarNationalDependency').value,
        locales: Array.from(selectedOptions).map(({ value }) => value),
        timezone: document.querySelector('#diocesanCalendarTimezone').value
    };
    const diocesanGroup = document.querySelector('#diocesanCalendarGroup').value;
    if (diocesanGroup !== '') {
        metadata.group = diocesanGroup;
    }
    // The API checks the colours against the rite's own palette; a Roman calendar's file names none.
    if (API.rite !== ROMAN_RITE) {
        metadata.rite = API.rite;
    }
    return metadata;
};

/**
 * Handles the save button click event for the diocesan calendar form.
 *
 * This function collects data from the form related to the diocesan calendar
 * and constructs a payload for an API request. It checks the validity of form inputs
 * and, if valid, sends a request to save or update the diocesan calendar information.
 * The payload includes liturgical events, settings, and metadata for the calendar.
 *
 * The function also manages form validation, error handling, and updates to the global
 * metadata after a successful save. It adapts the request method and API key based on
 * whether the calendar is being created or updated.
 */
const saveDiocesanCalendar_btnClicked = () => {
    // Check authentication before allowing write operations
    if (!requireAuth(saveDiocesanCalendar_btnClicked)) {
        return;
    }

    if (diocesanSaveRefused()) {
        return;
    }

    document.querySelector('#overlay').classList.remove('hidden');
    const diocese = document.querySelector('#diocesanCalendarDioceseName').value;
    const option = findDioceseOption(diocese);
    const diocese_id = option ? option.getAttribute('data-value') : null;
    // A fresh i18n for each save: maps left on the loaded calendar by a failed attempt would
    // carry a locale removed since.
    const saveObj = { payload: { ...CalendarData, i18n: {} } };
    API.category = 'diocese';
    if (API.method === 'PATCH') {
        API.key = diocese_id;
    }
    API.locale = document.querySelector('.currentLocalizationChoices').value;

    // The dated rows; the patron rows are built from the editor's state, after them (issue #702),
    // and the `setProperty` rows, from the property editor's, after those.
    const datedRows = saveObj.payload.litcal.filter(item => !isPatronRow(item) && !isPropertyRow(item));
    const patronRows = patronPayloadRows(DiocesanPatronState);
    saveObj.payload.litcal = [
        ...datedRows,
        ...patronRows,
        ...propertyPayloadRows(DiocesanPropertyLines, datedRows.length + patronRows.length)
    ];

    // The patron rows' titles are added below, for every locale, from the state; none is read from the forms.
    saveObj.payload.i18n[API.locale] = datedRows.reduce((obj, item) => {
        const liturgicalEventCopy = { ...item.liturgical_event };
        if (liturgicalEventCopy.hasOwnProperty('name')) {
            // The name is payload data, stored and served as-is; escaping belongs to
            // whatever renders it. escapeHtml() here saved "d'Arc" as "d&#x27;Arc".
            obj[liturgicalEventCopy.event_key] = liturgicalEventCopy.name;
            delete item.liturgical_event.name;
        } else {
            obj[liturgicalEventCopy.event_key] = document.querySelector(`.litEventName[data-valuewas="${liturgicalEventCopy.event_key}"]`).value;
        }
        return obj;
    }, {});;

    // The diocese's overrides of the national settings, if it has any. A stored one the form
    // has no field for is sent back, since the API writes the settings as given.
    // With none left, the loaded settings copied into the payload are dropped too.
    const diocesanSettings = settingsToSave(CalendarData.settings ?? null, diocesanSettingsFields());
    if (Object.keys(diocesanSettings).length > 0) {
        saveObj.payload.settings = diocesanSettings;
    } else {
        delete saveObj.payload.settings;
    }

    const formsValid = diocesanFormsValid();

    // And if forms are valid, proceed to the API call
    if ( formsValid ) {
        const headers = diocesanSaveHeaders(API.locale);
        saveObj.payload.metadata = diocesanSaveMetadata(diocese_id);

        // If we are dealing with a multi-locale diocesan calendar,
        // we need to build the i18n data for each locale
        if (saveObj.payload.metadata.locales.length > 1) {
            addDatedRowTranslations(saveObj.payload.i18n, Object.keys(saveObj.payload.i18n[API.locale]));
        }

        // The patron rows' titles, in every locale: the API replaces each locale's file of
        // names, so a title left out would be deleted (issue #702). A title neither typed nor
        // loaded with the rows comes from the locale's loaded names.
        addPatronTitles(
            saveObj.payload.i18n,
            DiocesanPatronState,
            saveObj.payload.metadata.locales,
            locale => TranslationData.get(API.path)?.get(locale)
        );
        addPropertyNames(saveObj.payload.i18n, saveObj.payload.metadata.locales);

        // For a patch request, we only need to provide the payload with `litcal` and `i18n` properties
        const finalPayload = saveObj.payload;

        // The diocese this save was made for: a save resumed after a sign-in goes nowhere else.
        const confirmedPath = API.path;
        const confirmedMethod = API.method;
        const confirmedId = `diocese/${API.key}`;
        const makeRequest = () => makeAuthenticatedRequest(confirmedMethod, confirmedPath, {
            body: finalPayload,
            headers
        });

        // Wrap the entire save flow so retry after login goes through all handlers
        const runSaveFlow = () => {
            if (writeTargetChanged(confirmedPath, confirmedId, 'Save not resumed')) {
                return Promise.resolve();
            }
            return makeRequest()
            .then(async firstResponse => {
                // Handle auth errors - pass low-level request and full flow separately. A request
                // retried after a session refresh is answered like a first one: checked, then parsed.
                const response = (firstResponse.status === 401 || firstResponse.status === 403)
                    ? await handleAuthError(firstResponse, makeRequest, runSaveFlow)
                    : firstResponse;
                if (!response.ok) {
                    return response.json().then(err => { throw err; });
                }
                return response.json();
            })
            .then(responseData => {
            console.log('Data returned from save action:', responseData);
            const outcome = describeWriteOutcome(responseData, Messages, responseData.success);
            toastr[outcome.severity](outcome.message, outcome.applied ? Messages['Success'] : Messages['Pending Review']);

            // Everything below this point describes a diocese that exists on the server.
            // In queue mode nothing was created: `responseData.data` is the proposed
            // payload, not a stored resource (API #933), so registering it here would
            // invent a calendar, offer a Delete button for it, and make the next save a
            // PATCH against a 404.
            if (false === outcome.applied) {
                return;
            }
            if (confirmedMethod === 'PUT') {
                registerCreatedDiocese(responseData.data.metadata);
            }
            // Another diocese chosen meanwhile is not the one saved: its form is left as it is.
            if (API.path !== confirmedPath) {
                return;
            }

            document.querySelector('#removeExistingDiocesanDataBtn').disabled = false;

            // Create "Remove diocesan data" modal if it doesn't exist
            const removePrompt = document.getElementById('removeDiocesanCalendarPrompt');
            if (!removePrompt) {
                document.body.insertAdjacentHTML('beforeend', removeDiocesanCalendarModal(document.querySelector('#diocesanCalendarDioceseName').value, Messages));
            }

            // If we just created a calendar, we should now set the method to PATCH to allow updating the calendar
            // and update our global metadata to reflect the new calendar
            if (confirmedMethod === 'PUT') {
                API.method = 'PATCH';
                API.key = responseData.data.metadata.diocese_id;
                API.locale = document.querySelector('.currentLocalizationChoices').value;
                // The calendar now exists as saved in this locale, so the next save may be a PATCH in it.
                DiocesanLoadedLocale = API.locale;
            }
            })
            .catch(error => {
                console.error('Error:', error);
                // Handle different error response shapes (RFC 9110 Problem Details, custom API format, simple format)
                const status = error && error.status ? `${error.status}: ` : '';
                const message = extractErrorMessage(error);
                toastr["error"](status + message, Messages['Error']);
            }).finally(() => {
                document.querySelector('#overlay').classList.add('hidden');
            });
        };

        // Start the save flow
        runSaveFlow();
    } else {
        document.querySelector('#overlay').classList.add('hidden');
    }
}


/**
 * Handles clicks on the diocesan calendar definition card pagination links.
 *
 * Gets the instance of the Bootstrap carousel and navigates to the next or previous slide
 * depending on the link clicked.
 *
 * @param {Event} ev The event object for the click event.
 */
const diocesanCalendarDefinitionsCardLinksClicked = (ev) => {
    ev.preventDefault();
    const carousel = document.querySelector('.carousel');
    const carouselInstance = bootstrap.Carousel.getInstance(carousel);

    if (ev.target.classList.contains('diocesan-carousel-next') || ev.target.parentElement.classList.contains('diocesan-carousel-next')) {
        carouselInstance.next();
    } else if (ev.target.classList.contains('diocesan-carousel-prev') || ev.target.parentElement.classList.contains('diocesan-carousel-prev')) {
        carouselInstance.prev();
    } else {
        const slideTo = parseInt(ev.target.getAttribute('data-bs-slide-to'));
        carouselInstance.to(slideTo);
    }
}

/**
 * Whether an input's value is one of its datalist's options. The datalist is in the main document
 * rather than the modal: #existingLiturgicalEventsList, every existing liturgical_event, or the
 * diocesan patron candidates while the diocesan add has the pop-up open
 * (#diocesanPatronCandidatesList). Compared, not put in a selector: the value is typed.
 *
 * @param {HTMLInputElement} input
 * @returns {boolean}
 */
const valueInInputList = (input) => {
    const options = input.list ? Array.from(input.list.options) : [];
    return options.some(option => option.value === input.value);
};

/**
 * Validates an action prompt input and updates the corresponding button state.
 *
 * When a liturgical_event name is changed (whether selected from a list or entered manually),
 * the 'was-validated' class is removed from the form in the modal.
 * Then, if the input is set to required, the selected liturgical_event is validated
 * by looking for an option with the same value in the input's datalist (#existingLiturgicalEventsList,
 * or #diocesanPatronCandidatesList while the diocesan patron editor has the pop-up open).
 * If the liturgical_event name is not valid, an 'is-invalid' class is added to the input element.
 * If instead the input is not set to required, no validations will take place,
 * but simply a warning message will be displayed to ensure the user understands
 * that they are creating a new liturgical_event that does not already exist.
 * Finally, the buttons in the modal are enabled or disabled
 * based on whether the liturgical_event name is valid or not when the input is set to required.
 * If the input is not set to required, the submission button will always be enabled.
 * In a 'newLiturgicalEventActionPrompt' modal, the button id is 'newLiturgicalEventFromExistingButton' by default,
 * but will be changed to 'newLiturgicalEventExNovoButton' if the liturgical_event name is not found in the list.
 *
 * @param {HTMLInputElement} input - The input element to validate
 */
const validateActionPromptInput = (input) => {
    const modal = input.closest('.actionPromptModal');
    if (!modal) return;
    const form = modal.querySelector('form');
    if (!form) return;
    form.classList.remove('was-validated');

    const inList = valueInInputList(input);
    // if no option corresponding to the selected liturgical_event name is found, disable the submission buttons
    const invalidState = !inList && input.required;
    const warningState = !inList && !input.required;
    input.classList.toggle('is-invalid', invalidState);
    if (invalidState) {
        input.setAttribute('aria-invalid', 'true');
    } else {
        input.removeAttribute('aria-invalid');
    }
    if (!input.required) {
        const warningEl = modal.querySelector('.text-warning');
        warningEl?.classList.toggle('d-block', warningState);
        warningEl?.classList.toggle('d-none', !warningState);
    }
    // Empty value should always be considered invalid, regardless of whether the input is required
    const isEmpty = input.value.trim() === '';
    console.log(`input is required to have an existing value from the list: ${input.required}, selected value: ${input.value}, option found: ${!!inList}, isEmpty: ${isEmpty}`);
    console.log(`invalidState: ${invalidState}, warningState: ${warningState}`);
    switch (modal.id) {
        case 'makePatronActionPrompt':
            // Disable if empty OR if not in datalist (when required)
            document.querySelector('#designatePatronButton').disabled = isEmpty || invalidState;
            break;
        case 'setPropertyActionPrompt':
            document.querySelector('#setPropertyButton').disabled = invalidState;
            break;
        case 'moveLiturgicalEventActionPrompt':
            document.querySelector('#moveLiturgicalEventButton').disabled = invalidState;
            break;
        case 'newLiturgicalEventActionPrompt': {
            const actionPromptButton = modal.querySelector('.actionPromptButton');
            if (inList) {
                actionPromptButton.id = 'newLiturgicalEventFromExistingButton';
                actionPromptButton.disabled = isEmpty;
            } else {
                actionPromptButton.id = 'newLiturgicalEventExNovoButton';
                // Disable if empty OR if required and not in datalist
                actionPromptButton.disabled = isEmpty || invalidState;
            }
            break;
        }
    }
};

/**
 * Event handler for changes to the existing liturgical event name input.
 * Delegates to validateActionPromptInput for the actual validation logic.
 *
 * @param {Event} ev - The input/change event
 */
const existingLiturgicalEventNameChanged = (ev) => {
    validateActionPromptInput(ev.target);
}

/**
 * Re-validates all action prompt buttons by calling the validation logic on each
 * .existingLiturgicalEventName input. This ensures buttons are correctly enabled/disabled
 * based on whether the input has a valid value from the datalist.
 *
 * Call this when re-enabling controls after a translation-blocked state is resolved.
 */
const revalidateActionPromptButtons = () => {
    document.querySelectorAll('.existingLiturgicalEventName').forEach(validateActionPromptInput);
};

/**
 * Handles clicks on the "Add language edition Roman Missal" button in the "Add Missal" modal.
 *
 * Gets the value of the #languageEditionRomanMissalName input, sanitizes it, and adds it to the
 * #publishedRomanMissalList as a new list item. Then, it hides the modal.
 *
 * @param {Event} ev The event object for the click event.
 */
const addLanguageEditionRomanMissalClicked = (ev) => {
    const languageEditionRomanMissal = escapeHtml( document.querySelector('#languageEditionRomanMissalName').value );
    document.querySelector('#publishedRomanMissalList').insertAdjacentHTML('beforeend', `<li class="list-group-item">${languageEditionRomanMissal}</li>`);
    const modal = ev.target.closest('.modal.show');
    bootstrap.Modal.getInstance(modal).hide();
}

document.addEventListener('change', (ev) => {
    if (ev.target.classList.contains('litEvent')) {
        litEventChanged(ev);
    }
    if (ev.target.id === 'diocesanCalendarNationalDependency') {
        diocesanCalendarNationalDependencyChanged(ev);
    }
    if (ev.target.id === 'diocesanCalendarDioceseName') {
        diocesanCalendarDioceseNameChanged(ev);
    }
    if (ev.target.classList.contains('existingLiturgicalEventName')) {
        existingLiturgicalEventNameChanged(ev);
    }
    if (ev.target.id === 'languageEditionRomanMissalName') {
        document.querySelector('#addLanguageEditionRomanMissal').disabled = false;
    }
    if (ev.target.id.startsWith('currentLocalization')) {
        if (API.category === 'diocese') {
            // The pop-up's candidates in the new locale, loading meanwhile.
            prefetchNationalEvents();
            if (API.method === 'PATCH') {
                loadDiocesanCalendarData();
            }
            if (API.method === 'PUT') {
                const currentLocalization = document.querySelector('.currentLocalizationChoices').value;
                const otherLocalizations = Array.from(document.querySelector('.calendarLocales').selectedOptions)
                                            .filter(({ value }) => value !== currentLocalization)
                                            .map(({ value }) => value);
                refreshOtherLocalizationInputs(otherLocalizations);
                // The current locale's title comes first in the patron and property editors.
                renderDiocesanEditors();
            }
        }
        else if (API.method === 'PATCH') {
            if (API.category === 'widerregion') {
                document.querySelector('#widerRegionCalendarName').value = `${API.key} - ${ev.target.value}`;
            }
            API.locale = ev.target.value;
            console.log(`currentLocalization changed to ${ev.target.value}, now fetching events and calendar data...`);
            fetchEventsAndCalendarData();
        }
    }
    if (ev.target.classList.contains('regionalNationalCalendarName')) {
        console.log('wider region or national calendar selection has changed');
        regionalNationalCalendarNameChanged(ev);
    }
    if (ev.target.classList.contains('calendarLocales')) {
        calendarLocalesChanged(ev);
    }
});

// The patron editor is drawn anew, so its listeners are delegated (issue #702).
document.addEventListener('input', (ev) => {
    if (ev.target.closest?.('#diocesanPatronCelebrations') && ev.target.classList.contains('patronField')) {
        diocesanPatronFieldInput(ev);
    }
    if (ev.target.closest?.('#diocesanPropertyRows [data-line-id] [data-field]')) {
        diocesanPropertyFieldChanged(ev);
    }
});

// So is the property editor; a value committed there shows its errors at once.
document.addEventListener('change', (ev) => {
    if (ev.target.closest?.('#diocesanPropertyRows [data-line-id] [data-field]')) {
        diocesanPropertyFieldChanged(ev);
    }
});

document.addEventListener('focusout', (ev) => {
    if (ev.target.closest?.('#diocesanPatronCelebrations') && /^(since_year|until_year|reason|decree_\w+)$/.test(ev.target.dataset?.field ?? '')) {
        diocesanPatronYearLeft(ev);
    }
    if (ev.target.closest?.('#diocesanPropertyRows [data-line-id] [data-field]')) {
        diocesanPropertyFieldLeft(ev.target);
    }
});

document.addEventListener('click', (ev) => {
    /**
     * Diocesan calendar interactions
     */
    const removePatronButton = ev.target.closest?.('#diocesanPatronCelebrations .removePatronRow');
    if (removePatronButton) {
        const tr = removePatronButton.closest('tr[data-event-key]');
        const eventKey = tr?.dataset.eventKey;
        if (eventKey !== undefined) {
            // The focus moves to the next row's remove button, else the previous row's, else the add button.
            const neighbour = (tr.nextElementSibling ?? tr.previousElementSibling)?.dataset?.eventKey;
            DiocesanPatronState = removePatron(DiocesanPatronState, eventKey);
            forgetUnreadableYears(eventKey);
            LoadedPatronGrades.delete(eventKey);
            renderDiocesanPatronRows({ focus: neighbour === undefined ? { add: true } : { eventKey: neighbour, remove: true } });
            // A name line of the celebration names it now (addPropertyNames): its titles can be edited.
            renderDiocesanPropertyRows();
            refreshMissingEventsRule();
        }
    }
    if (ev.target.closest('#diocesanCalendarDefinitionCardLinks a.page-link')) {
        diocesanCalendarDefinitionsCardLinksClicked(ev);
    }
    if (ev.target.classList.contains('onTheFlyEventRow')) {
        onTheFlyEventRowClicked(ev);
    }
    if (ev.target.closest('#saveDiocesanCalendar_btn')) {
        saveDiocesanCalendar_btnClicked();
    }
    if (ev.target.closest('#removeExistingDiocesanDataBtn')) {
        // We don't want any forms to submit, so we prevent the default action
        ev.preventDefault();
        // Since this opens a bootstrap modal, we don't have to do anything here
    }
    if (ev.target.closest('#deleteDiocesanCalendarConfirm')) {
        deleteDiocesanCalendarConfirmClicked();
    }

    /**
     * Wider Region and / or national calendar interactions
     */
    if (ev.target.closest('#addLanguageEditionRomanMissal')) {
        addLanguageEditionRomanMissalClicked(ev);
    }
    if (ev.target.closest('.actionPromptButton')) {
        actionPromptButtonClicked(ev);
    }
    if (ev.target.classList.contains('datetype-toggle-btn')) {
        datetypeToggleBtnClicked(ev);
    }
    if (ev.target.closest('.serializeRegionalNationalData')) {
        serializeRegionalNationalDataClicked(ev);
    }
    if (ev.target.closest('#removeExistingCalendarDataBtn')) {
        ev.preventDefault();
    }
    if (ev.target.closest('#deleteCalendarConfirm')) {
        deleteCalendarConfirmClicked(ev);
    }
});

// The property editor is drawn anew too, so its remove buttons' listener is delegated.
document.addEventListener('click', (ev) => {
    const removePropertyButton = ev.target.closest?.('#diocesanPropertyRows [data-property-action="remove"]');
    if (removePropertyButton) {
        removeDiocesanPropertyLine(removePropertyButton);
    }
});

document.addEventListener('hide.bs.modal', () => {
    document.activeElement.blur();
});

// The patron and property editors' add buttons are drawn from the auth state, which the page may learn only after
// drawing it: login-modal.php marks the body `auth-ready` once /auth/me has answered, as it calls
// initPermissionUI() for the buttons the page rendered. Drawn again then, once.
if (!document.body.classList.contains('auth-ready')) {
    const authReadyObserver = new MutationObserver(() => {
        if (document.body.classList.contains('auth-ready')) {
            authReadyObserver.disconnect();
            renderDiocesanEditors();
        }
    });
    authReadyObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
}

// The diocesan patron editor's add button opens the national form's "Designate patron" pop-up
// with a list of its own (issue #702).
document.addEventListener('show.bs.modal', (ev) => {
    if (ev.target.id !== 'makePatronActionPrompt') {
        return;
    }
    if (ev.relatedTarget?.id === 'addDiocesanPatron') {
        openPatronPromptForDiocese(ev.target);
    } else if (ev.target.dataset.patronTarget) {
        restorePatronPrompt(ev.target);
    }
});

// The property editor's add button opens a pop-up of its own, which is not an action prompt.
document.addEventListener('show.bs.modal', (ev) => {
    if (ev.target.id === 'diocesanPropertyPrompt') {
        openPropertyPromptForDiocese(ev.target);
    }
});

document.addEventListener('hidden.bs.modal', (ev) => {
    if (ev.target.id === 'diocesanPropertyPrompt') {
        closePropertyPrompt(ev.target);
    }
});

for (const type of ['input', 'change']) {
    document.addEventListener(type, (ev) => {
        if (ev.target.id === 'diocesanPropertyCelebration') {
            validatePropertyPromptInput(ev.target.closest('#diocesanPropertyPrompt'));
        }
    });
}

document.addEventListener('click', (ev) => {
    const modal = ev.target.closest?.('#diocesanPropertyPromptAdd')?.closest('#diocesanPropertyPrompt');
    if (modal) {
        addPropertyChangeFromPrompt(modal);
    }
});

// Enter in the pop-up's input submits its form: it adds the change, if there is one to add, and never reloads the page.
document.addEventListener('submit', (ev) => {
    const modal = ev.target.closest?.('#diocesanPropertyPrompt');
    if (modal) {
        ev.preventDefault();
        addPropertyChangeFromPrompt(modal);
    }
});

document.addEventListener('hidden.bs.modal', (ev) => {
    if (ev.target.classList.contains('actionPromptModal')) {
        const patronTarget = ev.target.dataset.patronTarget;
        if (patronTarget) {
            restorePatronPrompt(ev.target);
        }

        // Reset form to default state
        const form = ev.target.querySelector('form');
        if (form) {
            form.reset();
            form.classList.remove('was-validated');
        }

        // Clear validation states on inputs
        const existingEventInput = ev.target.querySelector('.existingLiturgicalEventName');
        if (existingEventInput) {
            existingEventInput.classList.remove('is-invalid');
        }

        // Hide warning messages
        const warningEl = ev.target.querySelector('.text-warning');
        if (warningEl) {
            warningEl.classList.add('d-none');
            warningEl.classList.remove('d-block');
        }

        // Re-disable action prompt buttons (they start disabled until valid input)
        ev.target.querySelectorAll('.actionPromptButton').forEach(btn => {
            btn.disabled = true;
        });

        if (patronTarget === 'diocesan') {
            // The new patron row's first title, or back to the add button if none was added.
            const container = document.getElementById('diocesanPatronCelebrations');
            if (container) {
                focusPatronControl(container, PendingPatronFocus ?? { add: true });
            }
            PendingPatronFocus = null;
        } else {
            // Focus on newly created row's name input if present
            console.log(`attempting to focus on input element with id: #onTheFly${FormControls.uniqid}Name`);
            const litEventNameElements = document.querySelectorAll(`.litEventName`);
            if (litEventNameElements.length > 0) {
                litEventNameElements[litEventNameElements.length-1].focus();
            }
        }
    }
    if (ev.target.id === 'removeCalendarDataPrompt') {
        document.querySelector('.regionalNationalCalendarName').focus();
    }
    if (ev.target.id === 'addPublishedRomanMissalPrompt') {
        document.querySelector('#addPublishedRomanMissal').focus();
    }
});

/**
 * Authentication UI Management
 */

/**
 * Update extending.php-specific navbar authentication UI.
 *
 * Handles login button and user menu visibility in the navbar.
 * This is functionally similar to login-modal.php's global updateNavbarAuthUI(),
 * but is module-scoped to extending.js to avoid naming collisions.
 *
 * Note: This is different from initPermissionUI() (in login-modal.php) which
 * handles data-requires-auth protected elements throughout the page.
 *
 * For complete auth UI update on extending.php, you need:
 * 1. syncExtendingNavbarAuth() (this function) - navbar elements
 * 2. initPermissionUI() - data-requires-auth elements
 * 3. auth:logout event listener - page-specific form resets
 */
function syncExtendingNavbarAuth() {
    // Guard: ensure Auth module is available (safe for pages without auth.js)
    if (typeof Auth === 'undefined') {
        return;
    }

    const loginBtn = document.getElementById('loginBtn');
    const userMenu = document.getElementById('userMenu');
    const username = document.getElementById('username');

    if (!loginBtn || !userMenu) {
        return; // Not on a page with auth UI
    }

    if (Auth.isAuthenticated()) {
        // Show user menu, hide login button
        loginBtn.classList.add('d-none');
        userMenu.classList.remove('d-none');

        // Display the user's first name if available (falls back to full name, then username)
        if (username) {
            const displayName = Auth.getDisplayName();
            if (displayName) {
                username.textContent = displayName;
            }
        }
    } else {
        // Show login button, hide user menu
        loginBtn.classList.remove('d-none');
        userMenu.classList.add('d-none');
    }
}

/**
 * Cleans up Bootstrap modal backdrop and body classes
 * Centralized cleanup to avoid duplication
 */
function cleanupModalBackdrop() {
    const backdrop = document.querySelector('.modal-backdrop');
    if (backdrop) {
        backdrop.remove();
    }
    document.body.classList.remove('modal-open');
    document.body.style.removeProperty('overflow');
    document.body.style.removeProperty('padding-right');
}

// Initialize Auth module and UI
if (typeof Auth !== 'undefined') {
    // Update navbar elements (login button vs user menu)
    // Note: initPermissionUI() in login-modal.php handles data-requires-auth elements separately
    syncExtendingNavbarAuth();

    // Clean up backdrop when login modal is closed
    // (Login/logout button handlers and form submission are in login-modal.php)
    const loginModalEl = document.getElementById('loginModal');
    if (loginModalEl) {
        loginModalEl.addEventListener('hidden.bs.modal', cleanupModalBackdrop);
    }
}

// Handle auth:logout event to reset page-specific form controls not covered by data-requires-auth
document.addEventListener('auth:logout', () => {
    // Update extending.php navbar elements
    syncExtendingNavbarAuth();

    // Reset national calendar settings form
    setFormEnabled('#nationalCalendarSettingsForm', false);

    // Disable save diocesan calendar button
    const saveDiocesanBtn = document.getElementById('saveDiocesanCalendar_btn');
    if (saveDiocesanBtn) {
        saveDiocesanBtn.disabled = true;
    }

    // Disable action buttons
    document.querySelectorAll('.litcalActionButton').forEach(btn => btn.disabled = true);
    document.querySelector('.serializeRegionalNationalData')?.setAttribute('disabled', 'disabled');

    // The patron and property editors' add buttons, drawn after the page loaded
    renderDiocesanEditors();
});

// Handle auth:login event to enable page-specific form controls
document.addEventListener('auth:login', () => {
    // Update extending.php navbar elements
    syncExtendingNavbarAuth();

    // Enable national calendar settings form if a national calendar is selected
    if (API.category === 'nation' && API.key) {
        setFormEnabled('#nationalCalendarSettingsForm', true);
    }

    // Enable save diocesan calendar button if a valid diocese is selected
    const dioceseNameInput = document.getElementById('diocesanCalendarDioceseName');
    const saveDiocesanBtn = document.getElementById('saveDiocesanCalendar_btn');
    if (saveDiocesanBtn && dioceseNameInput?.value.trim()) {
        saveDiocesanBtn.disabled = false;
    }
    refreshMissingEventsRule();

    // Enable action buttons only if a calendar is selected
    if (API.key) {
        document.querySelectorAll('.litcalActionButton').forEach(btn => btn.disabled = false);
    }

    // Re-enable serialize button if there are form rows
    const formRows = document.querySelectorAll('.regionalNationalDataForm .row');
    if (formRows.length > 0) {
        enableSerializeButton();
    }

    // Re-validate action prompt buttons based on current input values
    revalidateActionPromptButtons();

    // The patron and property editors' add buttons, drawn after the page loaded
    renderDiocesanEditors();
});

// Re-evaluate the "at least one event" rule whenever event rows come, go or are named.
// Rows are added, removed and reset through many paths, so watch the forms themselves.
{
    const rowObserver = new MutationObserver(() => refreshMissingEventsRule());
    document.querySelectorAll('.regionalNationalDataForm, #carouselExampleIndicators')
        .forEach(el => rowObserver.observe(el, { childList: true, subtree: true }));
    document.addEventListener('input', ev => {
        if (ev.target.closest?.('.carousel-item form') && ev.target.classList.contains('litEventName')) {
            refreshMissingEventsRule();
        }
    });
    document.addEventListener('change', ev => {
        if (ev.target.closest?.('.carousel-item form') && ev.target.classList.contains('litEventName')) {
            refreshMissingEventsRule();
        }
    });
    refreshMissingEventsRule();
}

// For the unit tests: the page itself uses neither the proxied API object nor openDeepLink() from here.
export { sanitizeProxiedAPI, openDeepLink, reportLocaleOutcomes };
