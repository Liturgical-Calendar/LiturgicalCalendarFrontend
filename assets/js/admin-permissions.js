/**
 * Admin Permissions Management JavaScript
 *
 * Handles the admin interface for managing OpenFGA permission tuples.
 * Provides functionality for listing, granting, and revoking permissions.
 */

import {
    ApiClient,
    CalendarSelect,
    CalendarSelectFilter,
    RiteSelect,
} from '@liturgical-calendar/components-js';
import {
    AMBROSIAN_RITE,
    qualifyObjectId,
    RITE_CALENDAR_TYPE,
    ROMAN_RITE,
} from './riteScopedObjectId.js';
import { buildNationObjectIdSelectFromConfig, NATIONAL_CALENDAR_TYPE } from './nationObjectIdSelect.js';
import { DIOCESAN_CALENDAR_TYPE, loadWorldDioceses, mountDioceseObjectIdPicker } from './dioceseObjectIdPicker.js';
import {
    buildWiderRegionObjectIdSelectFromConfig,
    WIDER_REGION_TYPE,
} from './widerRegionObjectIdSelect.js';

// Initialize the API client once; CalendarSelect requires this to have resolved.
// Since components-js 2.0.0 init() rejects on failure rather than resolving to
// false, so the `instanceof` check it used to need is gone: the fulfilled value
// is always a client. The catch still maps failure to false, which is what the
// `if (!client)` guards below test for.
const apiClientReady = ApiClient.init(BaseUrl, { clientKey: ClientKey ?? null })
    .catch(function(err) {
        console.error('Failed to initialize ApiClient for permission fields:', err);
        return false;
    });

document.addEventListener('DOMContentLoaded', function() {
    const config = window.AdminPermissionsConfig;
    if (!config) {
        console.error('AdminPermissionsConfig not found');
        return;
    }

    // DOM elements
    const permissionsTableBody = document.getElementById('permissionsTableBody');
    const permissionsCount = document.getElementById('permissionsCount');
    const refreshBtn = document.getElementById('refreshBtn');
    const grantPermissionBtn = document.getElementById('grantPermissionBtn');
    const applyFiltersBtn = document.getElementById('applyFiltersBtn');
    const clearFiltersBtn = document.getElementById('clearFiltersBtn');

    // Filter inputs
    const filterUser = document.getElementById('filterUser');
    const filterObjectType = document.getElementById('filterObjectType');
    const filterObjectId = document.getElementById('filterObjectId');
    const filterRelation = document.getElementById('filterRelation');

    // Grant modal elements
    const grantModalEl = document.getElementById('grantModal');
    const grantModal = grantModalEl ? new bootstrap.Modal(grantModalEl) : null;
    const grantUser = document.getElementById('grantUser');
    const grantObjectType = document.getElementById('grantObjectType');
    // Note: the Object ID control is looked up live (document.getElementById) wherever it is
    // used, because syncObjectIdField() swaps the input<->select element when the object type
    // changes; a cached reference would go stale after that swap.
    const grantRelation = document.getElementById('grantRelation');
    const grantModalAlerts = document.getElementById('grantModalAlerts');
    const confirmGrantBtn = document.getElementById('confirmGrantBtn');

    // The eight object ids valid for the `rite_calendar` type, per rite, in the
    // API's own order. Keep in sync with the service RiteCalendarObjectIds and
    // the identical copy in assets/js/permission-requests.js. `decrees` and
    // `supported_locales` are Roman-only; the typical editions listed are the
    // ones that actually carry sanctorale data, which is what makes them
    // grantable.
    const RITE_CALENDAR_OBJECT_IDS = [
        {
            rite:  ROMAN_RITE,
            label: config.i18n.romanRite,
            ids:   [
                { id: 'temporale',          label: config.i18n.grcTemporale },
                { id: 'decrees',            label: config.i18n.grcDecrees },
                { id: 'supported_locales',  label: config.i18n.rcSupportedLocales },
                { id: 'EDITIO_TYPICA_1970', label: config.i18n.grcSanctorale1970 },
                { id: 'EDITIO_TYPICA_2002', label: config.i18n.grcSanctorale2002 },
                { id: 'EDITIO_TYPICA_2008', label: config.i18n.grcSanctorale2008 }
            ]
        },
        {
            rite:  AMBROSIAN_RITE,
            label: config.i18n.ambrosianRite,
            ids:   [
                { id: 'temporale',          label: config.i18n.grcTemporale },
                { id: 'EDITIO_TYPICA_2024', label: config.i18n.rcSanctorale2024 }
            ]
        }
    ];

    const NATIONAL_FILTER_TYPES = ['national_calendar', 'national_calendar_test'];
    const DIOCESAN_FILTER_TYPES = ['diocesan_calendar', 'diocesan_calendar_test'];

    /**
     * Build a native <select class="form-select" id="grantObjectId"> for the
     * non-calendar scopes (rite calendar / GRC / GRC test).
     *
     * `rite_calendar` gets an <optgroup> per rite, and its option values are the
     * FULL rite-qualified ids: the grant modal mounts a RiteSelect only for the
     * calendar-backed scopes, so there is no rite control to combine a bare id
     * with. `qualifyObjectId()` on submit is idempotent and passes them through.
     * @param {string} objectType - The currently selected object type
     * @returns {HTMLSelectElement} The built select element
     */
    function buildStaticGrantObjectId(objectType) {
        const select = document.createElement('select');
        select.className = 'form-select';
        select.id = 'grantObjectId';
        select.required = true;
        const placeholder = document.createElement('option');
        placeholder.value = '';
        placeholder.textContent = config.i18n.selectCalendarId || 'Select calendar ID...';
        placeholder.disabled = true;
        placeholder.selected = true;
        select.appendChild(placeholder);

        if (objectType === RITE_CALENDAR_TYPE) {
            for (const group of RITE_CALENDAR_OBJECT_IDS) {
                const optgroup = document.createElement('optgroup');
                optgroup.label = group.label || group.rite;
                for (const entry of group.ids) {
                    const o = document.createElement('option');
                    o.value = qualifyObjectId(RITE_CALENDAR_TYPE, entry.id, group.rite);
                    o.textContent = entry.label;
                    optgroup.appendChild(o);
                }
                select.appendChild(optgroup);
            }
            return select;
        }

        let entries = [];
        if (objectType === 'rite_calendar_test') {
            // The test tier's id IS the rite, bare — `roman`, `ambrosian` — not
            // rite-qualified like the data types. Mirrors AccessRequestRepository,
            // which validates it against Rite::cases().
            entries = RITE_CALENDAR_OBJECT_IDS.map(function(g) {
                return { value: g.rite, label: g.label };
            });
        }
        for (const e of entries) {
            const o = document.createElement('option');
            o.value = e.value;
            o.textContent = e.label;
            select.appendChild(o);
        }
        return select;
    }

    /**
     * Mount the nation picker for the `national_calendar` scope.
     *
     * See permission-requests.js: a CalendarSelect lists only nations whose
     * calendar already exists, so it could never grant the `admin` that
     * creating a new national calendar needs (API #669).
     * @param {HTMLElement} mount - #grantObjectIdMount
     */
    async function mountNationObjectIdSelect(mount) {
        const client = await apiClientReady;
        if (grantObjectType.value !== NATIONAL_CALENDAR_TYPE) return; // scope changed again meanwhile
        // Replace, not append: overlapping calls (national -> another scope ->
        // national before the client resolves) each pass the guard above, and
        // appending would leave two #grantObjectId controls in the mount.
        mount.replaceChildren(buildNationObjectIdSelectFromConfig(config, client, {
            locale:    LITCAL_LOCALE,
            className: 'form-select',
            id:        'grantObjectId'
        }));
    }

    /**
     * Mount the wider region picker for the `wider_region` scope (#591).
     *
     * See permission-requests.js: offers existing and prospective regions, so
     * `admin` can be granted on a region before it is created.
     * @param {HTMLElement} mount - #grantObjectIdMount
     */
    async function mountWiderRegionObjectIdSelect(mount) {
        const client = await apiClientReady;
        if (grantObjectType.value !== WIDER_REGION_TYPE) return; // scope changed again meanwhile
        mount.replaceChildren(
            buildWiderRegionObjectIdSelectFromConfig(config, client, {
                locale: LITCAL_LOCALE,
                className: 'form-select',
                id: 'grantObjectId',
            }),
        );
    }

    /**
     * Build the disabled stand-in shown when the calendar list cannot be loaded.
     * @returns {HTMLSelectElement} A disabled #grantObjectId carrying the failure notice
     */
    function buildGrantObjectIdLoadFailure() {
        const failed = document.createElement('select');
        failed.className = 'form-select is-invalid';
        failed.id = 'grantObjectId';
        failed.disabled = true;
        failed.dataset.loadFailed = 'true';
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = config.i18n.calendarIdLoadFailed || 'Could not load calendars — try reloading the page';
        opt.selected = true;
        failed.appendChild(opt);
        return failed;
    }

    /**
     * Mount the diocese picker for the `diocesan_calendar` scope.
     *
     * See permission-requests.js: a CalendarSelect lists only dioceses whose
     * calendar already exists, so it could never grant the `admin` that
     * creating a new diocesan calendar needs (issue #563).
     * @param {HTMLElement} mount - #grantObjectIdMount
     */
    async function mountDioceseObjectIdSelect(mount) {
        try {
            const [client, dioceses] = await Promise.all([apiClientReady, loadWorldDioceses()]);
            if (!client) throw new Error('ApiClient initialization failed');
            if (grantObjectType.value !== DIOCESAN_CALENDAR_TYPE) return; // scope changed again meanwhile
            const riteSelect = new RiteSelect(LITCAL_LOCALE)
                .class('form-select mb-2')
                .id('grantObjectRite')
                .label({ class: 'form-label' });
            const riteHolder = document.createElement('div');
            riteSelect.appendTo(riteHolder);
            mountDioceseObjectIdPicker({
                mount,
                riteEl:    riteSelect._domElement,
                riteNodes: [...riteHolder.childNodes],
                metadata:  client._metadata,
                dioceses,
                loadDioceses: loadWorldDioceses,
                locale:    LITCAL_LOCALE,
                nation:    {
                    className: 'form-select mb-2',
                    id:        'grantObjectNation',
                    label:     { text: config.i18n.nation || 'Nation', className: 'form-label' }
                },
                diocese:   { className: 'form-select', id: 'grantObjectId' },
                i18n:      {
                    selectNation:  config.i18n.selectNation || 'Select a nation...',
                    selectDiocese: config.i18n.selectDiocese || 'Select a diocese...',
                    existingGroup: config.i18n.existingDiocesanCalendars || 'Existing diocesan calendars',
                    newGroup:      config.i18n.newDiocesanCalendars || 'New diocesan calendars (not yet created)',
                    diocesesUnavailable: config.i18n.diocesesUnavailable
                        || 'The dioceses without a calendar yet could not be loaded; only existing calendars are listed.',
                    retry:         config.i18n.retry || 'Retry'
                }
            });
        } catch (err) {
            console.error('[admin-permissions] Could not build the diocese picker:', err);
            // The scope may have changed while this was loading: its own control
            // is in the mount now, and must not be replaced by this failure.
            if (grantObjectType.value !== DIOCESAN_CALENDAR_TYPE) return;
            mount.replaceChildren(buildGrantObjectIdLoadFailure());
        }
    }

    /**
     * Swap the contents of #grantObjectIdMount.
     * Calendar-backed scopes mount a CalendarSelect; the rest use a native select.
     * @param {string} objectType - The currently selected object type
     */
    async function syncObjectIdField(objectType) {
        const mount = document.getElementById('grantObjectIdMount');
        if (!mount) return;
        mount.innerHTML = '';
        if (objectType === NATIONAL_CALENDAR_TYPE) {
            await mountNationObjectIdSelect(mount);
            return;
        }
        if (objectType === DIOCESAN_CALENDAR_TYPE) {
            await mountDioceseObjectIdSelect(mount);
            return;
        }
        if (objectType === WIDER_REGION_TYPE) {
            await mountWiderRegionObjectIdSelect(mount);
            return;
        }
        if (
            NATIONAL_FILTER_TYPES.includes(objectType) ||
            DIOCESAN_FILTER_TYPES.includes(objectType)
        ) {
            // See permission-requests.js: an unhandled rejection here leaves the
            // mount empty, which is indistinguishable from "still loading". Fail
            // loudly and leave a visible, disabled control behind instead.
            try {
                const client = await apiClientReady;
                if (!client) throw new Error('ApiClient initialization failed');
                if (grantObjectType.value !== objectType) return; // scope changed again meanwhile
                const isNational = NATIONAL_FILTER_TYPES.includes(objectType);
                const filter = isNational
                    ? CalendarSelectFilter.NATIONAL_CALENDARS
                    : CalendarSelectFilter.DIOCESAN_CALENDARS;
                // The Ambrosian rite has no national tier: a `nations` filtered select
                // under it holds only the rite-level calendar and hides itself, which
                // would strand the admin with no way to fill a required field. So the
                // rite select is offered for diocesan scopes only, where the Ambrosian
                // rite does have calendars (Lugano, Bergamo, Milano, Novara).
                //
                // It must be in the DOM before linkToRiteSelect() below, which attaches
                // its change listener to this element.
                let riteSelect = null;
                if (!isNational) {
                    riteSelect = new RiteSelect(LITCAL_LOCALE)
                        .class('form-select mb-2')
                        .id('grantObjectRite')
                        .label({ class: 'form-label' });
                    riteSelect.appendTo(mount);
                }
                const calSelect = new CalendarSelect(LITCAL_LOCALE)
                    .filter(filter)
                    .allowNull(true)
                    .class('form-select')
                    .id('grantObjectId');
                calSelect.appendTo(mount);
                // CalendarSelect's allowNull adds an empty option that semantically
                // means "no nation/diocese" = General Roman Calendar, which is not a
                // valid national/diocesan object_id. Turn it into a disabled
                // placeholder so the user must pick a concrete calendar.
                //
                // Re-applied on every rite change: linkToRiteSelect() rebuilds the
                // option list from scratch, which discards this customization.
                const applyCalendarIdPlaceholder = () => {
                    const calNullOpt = mount.querySelector('#grantObjectId option[value=""]');
                    if (calNullOpt) {
                        calNullOpt.textContent = config.i18n.selectCalendarId || 'Select calendar ID...';
                        calNullOpt.disabled = true;
                        calNullOpt.selected = true;
                    }
                };
                if (riteSelect) {
                    calSelect.linkToRiteSelect(riteSelect);
                    riteSelect._domElement.addEventListener('change', applyCalendarIdPlaceholder);
                }
                applyCalendarIdPlaceholder();
            } catch (err) {
                console.error(
                    `[admin-permissions] Could not build the calendar select for object type "${objectType}":`,
                    err
                );
                mount.appendChild(buildGrantObjectIdLoadFailure());
            }
        } else {
            mount.appendChild(buildStaticGrantObjectId(objectType));
        }
    }

    // Revoke modal elements
    const revokeModalEl = document.getElementById('revokeModal');
    const revokeModal = revokeModalEl ? new bootstrap.Modal(revokeModalEl) : null;
    const revokeConfirmText = document.getElementById('revokeConfirmText');
    const revokeModalAlerts = document.getElementById('revokeModalAlerts');
    const confirmRevokeBtn = document.getElementById('confirmRevokeBtn');

    // Current revoke target
    let currentRevoke = null;

    // Map of zitadel userId → { userId, displayName, username, email, roles, ... }
    // Populated by loadUserMap() and used by displayPermissions() to show
    // human-readable user info instead of raw zitadel IDs in the tuple table.
    let userMap = new Map();

    // Whether the /admin/users fetch succeeded at least once. Distinguishes
    // "this user ID is not in Zitadel" (orphaned tuple — flag it) from
    // "we couldn't load the user list at all" (don't flag anyone).
    let userMapLoaded = false;

    // Object type display names.
    //
    // The two `general_roman_calendar*` entries are RETIRED but retained here:
    // `rite_calendar` / `rite_calendar_test` supersede them, and both old types
    // were dropped from the FGA model outright at the #955 prune milestone — so
    // nothing new can be created on them. Rendering is not creating, though:
    // stored access requests and `audit_log` rows keep the old names, and the
    // audit log is never rewritten, so it keeps them permanently. Dropping them
    // here would render those historical rows as a raw type id.
    const objectTypeNames = {
        'national_calendar': config.i18n.nationalCalendar,
        'diocesan_calendar': config.i18n.diocesanCalendar,
        'wider_region': config.i18n.widerRegion,
        'rite_calendar': config.i18n.riteCalendar,
        'general_roman_calendar': config.i18n.generalRomanCalendar,
        'national_calendar_test': config.i18n.testsNational,
        'diocesan_calendar_test': config.i18n.testsDiocesan,
        'rite_calendar_test': config.i18n.testsRiteCalendar,
        'general_roman_calendar_test': config.i18n.testsGeneralRoman
    };

    // Relation display names and badge classes
    const relationNames = {
        'viewer': config.i18n.viewer,
        'editor': config.i18n.editor,
        'admin': config.i18n.admin
    };

    const relationBadgeClasses = {
        'viewer': 'bg-info',
        'editor': 'bg-primary',
        'admin': 'bg-dark'
    };

    /**
     * Escape HTML entities
     * @param {string} text - Text to escape
     * @returns {string} Escaped text
     */
    function escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    /**
     * Build query string from filter values
     * @returns {string} Query string
     */
    function buildFilterParams() {
        const params = new URLSearchParams();
        const user = filterUser.value.trim();
        const objectType = filterObjectType.value;
        const objectId = filterObjectId.value.trim();
        const relation = filterRelation.value;

        if (user) params.set('user', user);
        if (objectType) params.set('object_type', objectType);
        if (objectId) params.set('object_id', objectId);
        if (relation) params.set('relation', relation);

        const queryString = params.toString();
        return queryString ? '?' + queryString : '';
    }

    /**
     * Load the user list from /admin/users and rebuild userMap so
     * displayPermissions() can show display name + email instead of
     * the raw zitadel ID. Fails silently — on error userMap is left
     * empty and tuples render with their raw IDs (the prior behavior).
     */
    async function loadUserMap() {
        try {
            // limit=1000 is the API maximum; sufficient for this project's scale.
            const response = await fetch(config.apiUrl + '/admin/users?limit=1000', {
                method: 'GET',
                headers: { 'Accept': 'application/json' },
                credentials: 'include'
            });
            if (!response.ok) return;
            const data = await response.json();
            const users = [
                ...(Array.isArray(data.usersWithRoles) ? data.usersWithRoles : []),
                ...(Array.isArray(data.usersWithoutRoles) ? data.usersWithoutRoles : [])
            ];
            userMap = new Map(users.map(function (u) { return [u.userId, u]; }));
            userMapLoaded = true;
        } catch (error) {
            console.error('Failed to load user map for permissions display:', error);
        }
    }

    /**
     * Load permissions from the API
     */
    async function loadPermissions() {
        permissionsTableBody.innerHTML = `
            <div class="text-center text-muted">
                <i class="fas fa-spinner fa-spin me-2"></i>${config.i18n.loading}
            </div>
        `;

        try {
            const filterParams = buildFilterParams();
            const response = await fetch(config.apiUrl + '/admin/permissions' + filterParams, {
                method: 'GET',
                headers: { 'Accept': 'application/json' },
                credentials: 'include'
            });

            if (!response.ok) {
                throw new Error('Failed to load permissions');
            }

            const data = await response.json();
            const tuples = data.tuples || data.permissions || [];

            permissionsCount.textContent = tuples.length;
            displayPermissions(tuples);
        } catch (error) {
            console.error('Error loading permissions:', error);
            permissionsTableBody.innerHTML = `
                <div class="alert alert-danger mb-0">
                    <i class="fas fa-exclamation-triangle me-2"></i>
                    ${config.i18n.failedToLoad}
                </div>
            `;
        }
    }

    /**
     * Render the Subject cell for a permission tuple.
     * The tuple subject is either a human ("user:<zitadel-id>") or another
     * resource ("national_calendar:CA" powering e.g. wider_region membership).
     * @param {string} subject - The tuple's user field
     * @returns {string} HTML for the subject cell
     */
    function renderSubjectCell(subject) {
        if (subject.startsWith('user:')) {
            const lookupId = subject.slice('user:'.length);
            const userInfo = userMap.get(lookupId);
            if (userInfo) {
                return `<strong>${escapeHtml(userInfo.displayName || userInfo.username || lookupId)}</strong>`
                    + (userInfo.email ? `<br><small class="text-muted">${escapeHtml(userInfo.email)}</small>` : '');
            }
            // An ID missing from a successfully loaded user map means the
            // Zitadel user no longer exists: an orphaned tuple (e.g. a grant
            // that survived an identity-store reset). Flag it so admins spot
            // and revoke it.
            const orphanBadge = userMapLoaded
                ? `<span class="badge bg-warning text-dark me-1">${escapeHtml(config.i18n.unknownUser)}</span>`
                : '';
            return orphanBadge
                + `<small class="text-muted font-monospace">${escapeHtml(subject)}</small>`;
        }
        const colonIdx = subject.indexOf(':');
        const subjType = colonIdx !== -1 ? subject.substring(0, colonIdx) : subject;
        const subjId = colonIdx !== -1 ? subject.substring(colonIdx + 1) : '';
        const subjTypeName = objectTypeNames[subjType] || subjType;
        return `<span class="badge bg-secondary me-1">${escapeHtml(subjTypeName)}</span>`
            + (subjId ? `<code>${escapeHtml(subjId)}</code>` : '');
    }

    /**
     * Render a single permission tuple table row.
     * @param {Object} tuple - Permission tuple
     * @returns {string} HTML for the table row
     */
    function renderPermissionRow(tuple) {
        const user = tuple.user || '';
        const relation = tuple.relation || '';
        // The API returns "object" as "type:id" (e.g., "national_calendar:IT")
        const objectFull = tuple.object || '';
        const colonIdx = objectFull.indexOf(':');
        const objectType = colonIdx !== -1 ? objectFull.substring(0, colonIdx) : objectFull;
        const objectId = colonIdx !== -1 ? objectFull.substring(colonIdx + 1) : '';

        const objectTypeName = objectTypeNames[objectType] || objectType;
        const relationName = relationNames[relation] || relation;
        const badgeClass = relationBadgeClasses[relation] || 'bg-secondary';

        return `
            <tr>
                <td>${renderSubjectCell(user)}</td>
                <td>${escapeHtml(objectTypeName)}</td>
                <td><code>${escapeHtml(objectId)}</code></td>
                <td><span class="badge ${badgeClass}">${escapeHtml(relationName)}</span></td>
                <td>
                    <button class="btn btn-outline-danger btn-sm revoke-btn"
                            data-user="${escapeHtml(user)}"
                            data-object-type="${escapeHtml(objectType)}"
                            data-object-id="${escapeHtml(objectId)}"
                            data-relation="${escapeHtml(relation)}"
                            data-requires-auth>
                        <i class="fas fa-trash-alt me-1"></i>${config.i18n.revoke}
                    </button>
                </td>
            </tr>
        `;
    }

    /**
     * Display permissions in a table
     * @param {Array} tuples - Permission tuples
     */
    function displayPermissions(tuples) {
        if (tuples.length === 0) {
            permissionsTableBody.innerHTML = `
                <div class="text-center text-muted py-4">
                    <i class="fas fa-shield-alt fa-3x text-muted mb-3"></i>
                    <p class="mb-0">${config.i18n.noPermissions}</p>
                </div>
            `;
            return;
        }

        let html = '<div class="table-responsive"><table class="table table-hover mb-0">';
        html += `
            <thead>
                <tr>
                    <th>${config.i18n.subject}</th>
                    <th>${config.i18n.objectType}</th>
                    <th>${config.i18n.objectId}</th>
                    <th>${config.i18n.relation}</th>
                    <th>${config.i18n.actions}</th>
                </tr>
            </thead>
            <tbody>
        `;

        for (const tuple of tuples) {
            html += renderPermissionRow(tuple);
        }

        html += '</tbody></table></div>';
        permissionsTableBody.innerHTML = html;

        // Add event listeners to revoke buttons
        document.querySelectorAll('.revoke-btn').forEach(function(btn) {
            btn.addEventListener('click', function(e) {
                e.preventDefault();
                openRevokeModal(this.dataset);
            });
        });
    }

    /**
     * Open the grant permission modal
     */
    function openGrantModal() {
        grantUser.value = '';
        grantObjectType.value = '';
        syncObjectIdField('');
        document.getElementById('grantObjectId').value = '';
        grantRelation.value = '';
        grantModalAlerts.innerHTML = '';
        grantModal.show();
    }

    /**
     * Handle grant permission confirmation
     */
    async function handleGrant() {
        const user = grantUser.value.trim();
        const objectType = grantObjectType.value;
        const objectIdEl = document.getElementById('grantObjectId');
        const objectId = objectIdEl ? objectIdEl.value.trim() : '';
        const objectRiteEl = document.getElementById('grantObjectRite');
        const objectRite = objectRiteEl ? objectRiteEl.value : undefined;
        const relation = grantRelation.value;

        if (!user || !objectType || !objectId || !relation) {
            grantModalAlerts.innerHTML = `
                <div class="alert alert-warning">
                    <i class="fas fa-exclamation-triangle me-2"></i>
                    ${config.i18n.allFieldsRequired}
                </div>
            `;
            return;
        }

        confirmGrantBtn.disabled = true;
        const originalText = confirmGrantBtn.innerHTML;
        confirmGrantBtn.innerHTML = '<i class="fas fa-spinner fa-spin me-1"></i>' + config.i18n.granting;

        try {
            const response = await fetch(config.apiUrl + '/admin/permissions', {
                method: 'POST',
                headers: {
                    'Accept': 'application/json',
                    'Content-Type': 'application/json'
                },
                credentials: 'include',
                body: JSON.stringify({
                    user: user,
                    object_type: objectType,
                    // The CalendarSelect's option values are bare calendar ids;
                    // the API authorizes against rite-qualified ones for every
                    // type that names a calendar (LiturgicalCalendarAPI #786).
                    // #grantObjectRite is the RiteSelect the diocesan calendar
                    // list is filtered by, so it carries the diocese's announced
                    // rite; national / wider-region scopes have no rite select
                    // and are pinned to `roman` structurally.
                    object_id: qualifyObjectId(objectType, objectId, objectRite),
                    relation: relation
                })
            });

            if (!response.ok) {
                let errorMsg = config.i18n.failedToGrant;
                try {
                    const data = await response.json();
                    errorMsg = data.detail || data.message || data.error || errorMsg;
                } catch { /* non-JSON response */ }
                throw new Error(errorMsg);
            }

            const data = await response.json();

            grantModalAlerts.innerHTML = `
                <div class="alert alert-success">
                    <i class="fas fa-check-circle me-2"></i>
                    ${escapeHtml(data.message || config.i18n.grantSuccess)}
                </div>
            `;

            setTimeout(function() {
                confirmGrantBtn.disabled = false;
                confirmGrantBtn.innerHTML = originalText;
                grantModal.hide();
                loadPermissions();
            }, 1500);
        } catch (error) {
            console.error('Error granting permission:', error);
            grantModalAlerts.innerHTML = `
                <div class="alert alert-danger">
                    <i class="fas fa-exclamation-triangle me-2"></i>
                    ${escapeHtml(error.message || config.i18n.failedToGrant)}
                </div>
            `;
            confirmGrantBtn.disabled = false;
            confirmGrantBtn.innerHTML = originalText;
        }
    }

    /**
     * Open the revoke confirmation modal
     * @param {Object} data - Dataset from revoke button
     */
    function openRevokeModal(data) {
        currentRevoke = {
            user: data.user,
            objectType: data.objectType,
            objectId: data.objectId,
            relation: data.relation
        };

        const objectTypeName = objectTypeNames[data.objectType] || data.objectType;
        const relationName = relationNames[data.relation] || data.relation;

        revokeConfirmText.innerHTML = `
            ${config.i18n.confirmRevoke}<br><br>
            <strong>${config.i18n.subject}:</strong> ${escapeHtml(data.user)}<br>
            <strong>${config.i18n.objectType}:</strong> ${escapeHtml(objectTypeName)}<br>
            <strong>${config.i18n.objectId}:</strong> <code>${escapeHtml(data.objectId)}</code><br>
            <strong>${config.i18n.relation}:</strong> ${escapeHtml(relationName)}
        `;
        revokeModalAlerts.innerHTML = '';
        revokeModal.show();
    }

    /**
     * Handle revoke permission confirmation
     */
    async function handleRevoke() {
        if (!currentRevoke) return;

        confirmRevokeBtn.disabled = true;
        const originalText = confirmRevokeBtn.innerHTML;
        confirmRevokeBtn.innerHTML = '<i class="fas fa-spinner fa-spin me-1"></i>' + config.i18n.revoking;

        try {
            const response = await fetch(config.apiUrl + '/admin/permissions', {
                method: 'DELETE',
                headers: {
                    'Accept': 'application/json',
                    'Content-Type': 'application/json'
                },
                credentials: 'include',
                body: JSON.stringify({
                    user: currentRevoke.user,
                    object_type: currentRevoke.objectType,
                    object_id: currentRevoke.objectId,
                    relation: currentRevoke.relation
                })
            });

            if (!response.ok) {
                let errorMsg = config.i18n.failedToRevoke;
                try {
                    const data = await response.json();
                    errorMsg = data.detail || data.message || data.error || errorMsg;
                } catch { /* non-JSON response */ }
                throw new Error(errorMsg);
            }

            const data = await response.json();

            revokeModalAlerts.innerHTML = `
                <div class="alert alert-success">
                    <i class="fas fa-check-circle me-2"></i>
                    ${escapeHtml(data.message || config.i18n.revokeSuccess)}
                </div>
            `;

            // If the API cascaded a role revoke (deleted the user's last
            // in-scope tuple), the related access_requests have just been
            // marked revoked too — refresh that section so it doesn't show
            // stale "Approved" entries. Skip the extra fetch when nothing
            // cascaded.
            const cascaded = Array.isArray(data.cascaded_roles) && data.cascaded_roles.length > 0;

            setTimeout(function() {
                confirmRevokeBtn.disabled = false;
                confirmRevokeBtn.innerHTML = originalText;
                revokeModal.hide();
                loadPermissions();
                if (cascaded) {
                    loadAccessRequests();
                }
            }, 1500);
        } catch (error) {
            console.error('Error revoking permission:', error);
            revokeModalAlerts.innerHTML = `
                <div class="alert alert-danger">
                    <i class="fas fa-exclamation-triangle me-2"></i>
                    ${escapeHtml(error.message || config.i18n.failedToRevoke)}
                </div>
            `;
            confirmRevokeBtn.disabled = false;
            confirmRevokeBtn.innerHTML = originalText;
        }
    }

    // Event listeners — the FGA permission-tuple management section is
    // global-admin-only; its DOM is absent for resource-admins, so skip its
    // wiring and initial load entirely.
    if (config.isGlobalAdmin) {
        refreshBtn.addEventListener('click', async function() {
            const icon = this.querySelector('i');
            icon.classList.add('fa-spin');
            // Refresh user map first so newly-granted-to users appear with friendly names.
            await loadUserMap();
            loadPermissions().finally(function() {
                icon.classList.remove('fa-spin');
            });
        });

        grantPermissionBtn.addEventListener('click', openGrantModal);
        grantObjectType.addEventListener('change', (e) => syncObjectIdField(e.target.value));
        confirmGrantBtn.addEventListener('click', handleGrant);
        confirmRevokeBtn.addEventListener('click', handleRevoke);
        applyFiltersBtn.addEventListener('click', loadPermissions);

        clearFiltersBtn.addEventListener('click', function() {
            filterUser.value = '';
            filterObjectType.value = '';
            filterObjectId.value = '';
            filterRelation.value = '';
            loadPermissions();
        });

        // Apply deep-link filters from URL query params before loading
        (function applyDeepLinkFilters() {
            const params = new URLSearchParams(window.location.search);
            const qObjectType = params.get('object_type');
            const qObjectId   = params.get('object_id');
            if (qObjectType && filterObjectType) {
                filterObjectType.value = qObjectType;
            }
            if (qObjectId && filterObjectId) {
                filterObjectId.value = qObjectId;
            }
        })();

        // Load user map and then permissions on page load
        loadUserMap().then(loadPermissions);
    }

    // ========================================================================
    // Access Requests Review Section
    // ========================================================================

    const accessReqI18n = config.i18n.accessReq;
    if (!accessReqI18n) {
        console.warn('Access requests i18n config not found');
        return;
    }

    // Role display names for access requests
    const accessReqRoleNames = {
        'calendar_editor': accessReqI18n.calendarEditor,
        'test_editor': accessReqI18n.testEditor,
        'developer': accessReqI18n.developer
    };

    // Relation display names reuse the main map (which includes admin from i18n)
    const accessReqRelationNames = relationNames;

    const accessReqRelationBadgeClasses = {
        ...relationBadgeClasses,
        'admin': 'bg-warning text-dark'
    };

    // Access requests state
    let accessReqItems = {
        pending: [],
        approved: [],
        rejected: [],
        revoked: []
    };
    let currentAccessReqId = null;

    const accessReqReviewModal = new bootstrap.Modal(document.getElementById('permReqReviewModal'));

    /**
     * Summarize a permissions array for table display
     * @param {Array} permissions - Permission objects
     * @returns {string} Summary HTML
     */
    function summarizeAccessPermissions(permissions) {
        if (!permissions || permissions.length === 0) {
            return '-';
        }
        const parts = [];
        for (const perm of permissions) {
            const typeName = objectTypeNames[perm.object_type] || perm.object_type;
            const relName = accessReqRelationNames[perm.relation] || perm.relation;
            const badgeClass = accessReqRelationBadgeClasses[perm.relation] || 'bg-secondary';
            parts.push(
                '<span class="badge ' + badgeClass + ' me-1">'
                + escapeHtml(relName)
                + '</span> '
                + escapeHtml(typeName) + ': <code>' + escapeHtml(perm.object_id) + '</code>'
            );
        }
        return parts.join('<br>');
    }

    /**
     * Load all access requests from admin API
     */
    async function loadAccessRequests() {
        const statuses = ['pending', 'approved', 'rejected', 'revoked'];
        const bodyPrefix = 'permReq';

        statuses.forEach(function(status) {
            const container = document.getElementById(bodyPrefix + status.charAt(0).toUpperCase() + status.slice(1) + 'Body');
            if (container) {
                container.innerHTML = `
                    <div class="text-center text-muted">
                        <i class="fas fa-spinner fa-spin me-2"></i>${accessReqI18n.loading}
                    </div>
                `;
            }
        });

        try {
            const response = await fetch(config.apiUrl + '/admin/access-requests', {
                method: 'GET',
                headers: { 'Accept': 'application/json' },
                credentials: 'include'
            });

            if (!response.ok) {
                throw new Error('Failed to load access requests');
            }

            const data = await response.json();

            // Group requests by status
            const requests = data.requests || [];
            accessReqItems = {
                pending: requests.filter(function(r) { return r.status === 'pending'; }),
                approved: requests.filter(function(r) { return r.status === 'approved'; }),
                rejected: requests.filter(function(r) { return r.status === 'rejected'; }),
                revoked: requests.filter(function(r) { return r.status === 'revoked'; })
            };

            // Update counts
            updateAccessReqCounts();

            // Render active tab
            renderAccessReqActiveTab();
        } catch (error) {
            console.error('Error loading access requests:', error);
            statuses.forEach(function(status) {
                const container = document.getElementById(bodyPrefix + status.charAt(0).toUpperCase() + status.slice(1) + 'Body');
                if (container) {
                    container.innerHTML = `
                        <div class="alert alert-danger mb-0">
                            <i class="fas fa-exclamation-triangle me-2"></i>
                            ${accessReqI18n.failedToLoad}
                        </div>
                    `;
                }
            });
        }
    }

    /**
     * Update access request count displays
     */
    function updateAccessReqCounts() {
        const countEl = document.getElementById('permRequestsCount');
        const totalPending = accessReqItems.pending.length;
        if (countEl) countEl.textContent = totalPending;

        const badges = {
            permReqPendingBadge: totalPending,
            permReqApprovedBadge: accessReqItems.approved.length,
            permReqRejectedBadge: accessReqItems.rejected.length,
            permReqRevokedBadge: accessReqItems.revoked.length
        };
        for (const [id, count] of Object.entries(badges)) {
            const badge = document.getElementById(id);
            if (badge) badge.textContent = count;
        }
    }

    /**
     * Render the active access requests tab
     */
    function renderAccessReqActiveTab() {
        const activeTab = document.querySelector('#permRequestStatusTabs button.active');
        if (!activeTab) return;

        // Extract status from tab id: 'permReq-pending-tab' -> 'pending'
        const status = activeTab.id.replace('permReq-', '').replace('-tab', '');
        renderAccessReqList(status);
    }

    /**
     * Render a user cell (name + email) for an access request row.
     * @param {Object} req - Access request item
     * @returns {string} HTML for the user cell
     */
    function renderAccessReqUserCell(req) {
        let html = '<td><strong>' + escapeHtml(req.user_name || '-') + '</strong>';
        if (req.user_email) {
            html += '<br><small class="text-muted">' + escapeHtml(req.user_email) + '</small>';
        }
        return html + '</td>';
    }

    /**
     * Render a single access request table row.
     * @param {Object} req - Access request item
     * @param {string} status - Request status
     * @returns {string} HTML for the table row
     */
    function renderAccessReqRow(req, status) {
        const roleName = accessReqRoleNames[req.requested_role] || req.requested_role;
        const requestedDate = req.created_at ? new Date(req.created_at).toLocaleDateString() : '-';
        const justification = req.justification
            ? (req.justification.length > 40
                ? escapeHtml(req.justification.substring(0, 40)) + '...'
                : escapeHtml(req.justification))
            : '-';

        let html = '<tr>';
        html += renderAccessReqUserCell(req);
        html += '<td><span class="badge bg-info">' + escapeHtml(roleName) + '</span></td>';
        html += '<td>' + summarizeAccessPermissions(req.permissions) + '</td>';
        html += '<td><small class="text-muted fst-italic">' + justification + '</small></td>';
        html += '<td><small>' + requestedDate + '</small></td>';
        if (status !== 'pending') {
            const reviewedDate = req.reviewed_at ? new Date(req.reviewed_at).toLocaleDateString() : '-';
            html += '<td><small>' + reviewedDate + '</small></td>';
        }
        html += '<td>';
        html += '<button class="btn btn-outline-primary btn-sm permReq-review-btn" ';
        html += 'data-permreq-id="' + escapeHtml(String(req.id || '')) + '" ';
        html += 'data-permreq-status="' + status + '" data-requires-auth>';
        html += '<i class="fas fa-eye me-1"></i>' + accessReqI18n.review;
        html += '</button></td></tr>';
        return html;
    }

    /**
     * Render access request list for a specific status
     * @param {string} status - Request status
     */
    function renderAccessReqList(status) {
        const containerId = 'permReq' + status.charAt(0).toUpperCase() + status.slice(1) + 'Body';
        const container = document.getElementById(containerId);
        if (!container) return;

        const items = accessReqItems[status] || [];

        if (items.length === 0) {
            const message = status === 'pending' ? accessReqI18n.noPendingRequests : accessReqI18n.noRequests;
            const icon = status === 'pending' ? 'check-circle text-success' : 'inbox';
            container.innerHTML = '<div class="text-center text-muted py-4">'
                + '<i class="fas fa-' + icon + ' fa-3x mb-3"></i>'
                + '<p class="mb-0">' + message + '</p></div>';
            return;
        }

        let html = '<div class="table-responsive"><table class="table table-hover mb-0"><thead><tr>';
        html += '<th>' + accessReqI18n.user + '</th>';
        html += '<th>' + accessReqI18n.role + '</th>';
        html += '<th>' + accessReqI18n.permissions + '</th>';
        html += '<th>' + accessReqI18n.justification + '</th>';
        html += '<th>' + accessReqI18n.date + '</th>';
        if (status !== 'pending') {
            html += '<th>' + accessReqI18n.reviewedAt + '</th>';
        }
        html += '<th>' + accessReqI18n.actions + '</th>';
        html += '</tr></thead><tbody>';

        for (const req of items) {
            html += renderAccessReqRow(req, status);
        }

        html += '</tbody></table></div>';
        container.innerHTML = html;

        container.querySelectorAll('.permReq-review-btn').forEach(function(btn) {
            btn.addEventListener('click', function() {
                openAccessReqReviewModal(this.dataset.permreqId, this.dataset.permreqStatus);
            });
        });
    }

    /**
     * Build a detail row for the review modal table.
     * @param {string} icon - FontAwesome icon name
     * @param {string} label - Row label
     * @param {string} value - Row value HTML (not escaped - caller must escape)
     * @returns {string} HTML table row
     */
    function detailRow(icon, label, value) {
        return '<tr><th class="text-muted" style="width: 35%;"><i class="fas fa-' + icon + ' me-2"></i>'
            + label + '</th><td>' + value + '</td></tr>';
    }

    /**
     * Render the detail table for an access request in the review modal.
     * @param {Object} item - Access request item
     * @param {string} status - Current status
     * @returns {string} HTML for the detail table
     */
    function renderAccessReqDetails(item, status) {
        const roleName = accessReqRoleNames[item.requested_role] || item.requested_role;
        const requestedDate = item.created_at ? new Date(item.created_at).toLocaleDateString() : '-';

        const statusBadges = {
            pending: '<span class="badge bg-warning text-dark"><i class="fas fa-clock me-1"></i>' + accessReqI18n.statusPending + '</span>',
            approved: '<span class="badge bg-success"><i class="fas fa-check-circle me-1"></i>' + accessReqI18n.statusApproved + '</span>',
            rejected: '<span class="badge bg-danger"><i class="fas fa-times-circle me-1"></i>' + accessReqI18n.statusRejected + '</span>',
            revoked: '<span class="badge bg-secondary"><i class="fas fa-ban me-1"></i>' + accessReqI18n.statusRevoked + '</span>'
        };

        let userValue = '<strong>' + escapeHtml(item.user_name || '-') + '</strong>';
        if (item.user_email) {
            userValue += '<br><small class="text-muted">' + escapeHtml(item.user_email) + '</small>';
        }

        let html = '<table class="table table-borderless mb-0">';
        html += detailRow('user', accessReqI18n.user, userValue);
        html += detailRow('user-tag', accessReqI18n.role, '<span class="badge bg-info">' + escapeHtml(roleName) + '</span>');

        // Permissions detail
        if (item.permissions && item.permissions.length > 0) {
            html += detailRow('key', accessReqI18n.permissions, summarizeAccessPermissions(item.permissions));
        }

        if (item.justification) {
            html += detailRow('comment', accessReqI18n.justification, '<em>"' + escapeHtml(item.justification) + '"</em>');
        }
        if (item.credentials) {
            html += detailRow('id-badge', accessReqI18n.credentials, '<em>' + escapeHtml(item.credentials) + '</em>');
        }

        html += detailRow('info-circle', accessReqI18n.status, statusBadges[status] || status);
        html += detailRow('calendar', accessReqI18n.requested, requestedDate);

        if (status !== 'pending' && item.reviewed_at) {
            const reviewedDate = new Date(item.reviewed_at).toLocaleDateString();
            html += detailRow('calendar-check', accessReqI18n.reviewedAt, reviewedDate);
        }
        if (item.review_notes) {
            html += detailRow('sticky-note', accessReqI18n.reviewNotes, '<em>"' + escapeHtml(item.review_notes) + '"</em>');
        }

        html += '</table>';
        return html;
    }

    /**
     * Configure review modal buttons based on request status.
     * @param {string} status - Current request status
     */
    function configureReviewModalButtons(status) {
        const approveBtn = document.getElementById('permReqApproveBtn');
        const rejectBtn = document.getElementById('permReqRejectBtn');
        const revokeBtn = document.getElementById('permReqRevokeBtn');
        const notesSection = document.getElementById('permReqNotesSection');

        approveBtn.classList.add('d-none');
        rejectBtn.classList.add('d-none');
        revokeBtn.classList.add('d-none');
        approveBtn.disabled = false;
        rejectBtn.disabled = false;
        revokeBtn.disabled = false;

        if (status === 'pending') {
            approveBtn.classList.remove('d-none');
            rejectBtn.classList.remove('d-none');
            notesSection?.classList.remove('d-none');
        } else if (status === 'approved') {
            revokeBtn.classList.remove('d-none');
            notesSection?.classList.remove('d-none');
        } else if (status === 'rejected') {
            // Rejected requests cannot be approved by admin — user must resubmit
            notesSection?.classList.add('d-none');
        } else {
            notesSection?.classList.add('d-none');
        }
    }

    /**
     * Open the review modal for an access request
     * @param {string} reqId - Request ID
     * @param {string} status - Current status
     */
    function openAccessReqReviewModal(reqId, status) {
        const item = accessReqItems[status]?.find(function(i) { return String(i.id) === String(reqId); });
        if (!item) return;

        currentAccessReqId = reqId;

        document.getElementById('permReqReviewNotes').value = '';
        document.getElementById('permReqModalAlerts').innerHTML = '';

        configureReviewModalButtons(status);
        document.getElementById('permReqDetails').innerHTML = renderAccessReqDetails(item, status);

        accessReqReviewModal.show();
    }

    /**
     * Process an access request action (approve/reject/revoke)
     * @param {string} action - Action to perform
     */
    async function processAccessReq(action) {
        if (!currentAccessReqId) return;

        const notes = document.getElementById('permReqReviewNotes').value.trim();
        const approveBtn = document.getElementById('permReqApproveBtn');
        const rejectBtn = document.getElementById('permReqRejectBtn');
        const revokeBtn = document.getElementById('permReqRevokeBtn');
        const modalAlerts = document.getElementById('permReqModalAlerts');

        approveBtn.disabled = true;
        rejectBtn.disabled = true;
        revokeBtn.disabled = true;

        const btnMap = { approve: approveBtn, reject: rejectBtn, revoke: revokeBtn };
        const btn = btnMap[action];
        const originalText = btn?.innerHTML || '';

        if (btn) {
            btn.innerHTML = '<i class="fas fa-spinner fa-spin me-1"></i>' + accessReqI18n.processing;
        }

        try {
            const response = await fetch(
                config.apiUrl + '/admin/access-requests/' + encodeURIComponent(currentAccessReqId) + '/' + action,
                {
                    method: 'POST',
                    headers: {
                        'Accept': 'application/json',
                        'Content-Type': 'application/json'
                    },
                    credentials: 'include',
                    body: JSON.stringify({
                        notes: notes || null
                    })
                }
            );

            if (!response.ok) {
                let errorMsg = 'Request failed';
                try {
                    const errData = await response.json();
                    errorMsg = errData.detail || errData.message || errData.error || errorMsg;
                } catch { /* non-JSON error response */ }
                throw new Error(errorMsg);
            }

            const data = await response.json();

            const successMessages = {
                approve: accessReqI18n.approveSuccess,
                reject: accessReqI18n.rejectSuccess,
                revoke: accessReqI18n.revokeSuccess
            };

            modalAlerts.innerHTML = `
                <div class="alert alert-success">
                    <i class="fas fa-check-circle me-2"></i>
                    ${escapeHtml(data.message || successMessages[action])}
                </div>
            `;

            setTimeout(function() {
                // Restore button state before hiding modal
                approveBtn.disabled = false;
                rejectBtn.disabled = false;
                revokeBtn.disabled = false;
                if (btn) {
                    btn.innerHTML = originalText;
                }
                accessReqReviewModal.hide();
                loadAccessRequests();
                // Approving creates a tuple, revoking removes one; reject doesn't
                // affect tuples but a re-fetch is cheap. Refresh userMap first so
                // a freshly-promoted user appears with their friendly name.
                // The FGA permissions table only exists for global admins; resource-admins
                // have no such DOM, so skip its refresh (loadAccessRequests above already
                // refreshed the review list they care about).
                if (config.isGlobalAdmin) {
                    loadUserMap().then(loadPermissions);
                }
                // Refresh notifications
                if (typeof Notifications !== 'undefined' && Notifications.fetchNotifications) {
                    Notifications.fetchNotifications();
                }
            }, 1500);
        } catch (error) {
            console.error('Error processing access request:', error);
            modalAlerts.innerHTML = `
                <div class="alert alert-danger">
                    <i class="fas fa-exclamation-triangle me-2"></i>
                    ${escapeHtml(error.message || accessReqI18n.failedToProcess)}
                </div>
            `;
            approveBtn.disabled = false;
            rejectBtn.disabled = false;
            revokeBtn.disabled = false;
            if (btn) {
                btn.innerHTML = originalText;
            }
        }
    }

    // Access request event listeners
    document.getElementById('permReqApproveBtn')?.addEventListener('click', function() {
        processAccessReq('approve');
    });
    document.getElementById('permReqRejectBtn')?.addEventListener('click', function() {
        processAccessReq('reject');
    });
    document.getElementById('permReqRevokeBtn')?.addEventListener('click', function() {
        processAccessReq('revoke');
    });

    document.getElementById('refreshPermRequestsBtn')?.addEventListener('click', function() {
        const icon = this.querySelector('i');
        icon?.classList.add('fa-spin');
        loadAccessRequests().finally(function() {
            icon?.classList.remove('fa-spin');
        });
    });

    // Tab change events for access requests
    document.querySelectorAll('#permRequestStatusTabs button[data-bs-toggle="tab"]').forEach(function(tab) {
        tab.addEventListener('shown.bs.tab', function() {
            renderAccessReqActiveTab();
        });
    });

    // Load access requests on page load
    loadAccessRequests();
});
