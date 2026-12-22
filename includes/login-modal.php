<!-- Session Expiry Warning Toast -->
<div class="toast-container position-fixed bottom-0 end-0 p-3" style="z-index: 1090;">
    <div id="sessionExpiryToast" class="toast bg-white text-dark border-warning" role="alert" aria-live="assertive" aria-atomic="true" data-bs-autohide="false">
        <div class="toast-header bg-warning text-dark">
            <i class="fas fa-clock me-2"></i>
            <strong class="me-auto"><?php echo _('Session Expiring'); ?></strong>
        </div>
        <div class="toast-body bg-white text-dark">
            <p id="sessionExpiryMessage" class="mb-3"></p>
            <div class="d-flex justify-content-end gap-2">
                <button type="button" class="btn btn-sm btn-outline-secondary" id="sessionExpiryLogout">
                    <i class="fas fa-sign-out-alt me-1"></i><?php echo _('Logout'); ?>
                </button>
                <button type="button" class="btn btn-sm btn-primary" id="sessionExpiryExtend">
                    <i class="fas fa-refresh me-1"></i><?php echo _('Extend Session'); ?>
                </button>
            </div>
        </div>
    </div>
</div>

<!-- Login Modal for JWT Authentication -->
<div class="modal fade" id="loginModal" tabindex="-1" aria-labelledby="loginModalLabel">
    <div class="modal-dialog">
        <div class="modal-content">
            <div class="modal-header">
                <h5 class="modal-title" id="loginModalLabel"><?php echo _('Administrator Login'); ?></h5>
                <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
            </div>
            <div class="modal-body">
                <form id="loginForm">
                    <div class="mb-3">
                        <label for="loginUsername" class="form-label"><?php echo _('Username'); ?></label>
                        <input type="text" class="form-control" id="loginUsername" name="username" required autocomplete="username">
                    </div>
                    <div class="mb-3">
                        <label for="loginPassword" class="form-label"><?php echo _('Password'); ?></label>
                        <div class="input-group">
                            <input type="password" class="form-control" id="loginPassword" name="password" required autocomplete="current-password">
                            <button class="btn btn-outline-secondary" type="button" id="togglePassword" title="<?php echo _('Show password'); ?>">
                                <i class="fas fa-eye" id="togglePasswordIcon"></i>
                            </button>
                        </div>
                    </div>
                    <div class="mb-3 form-check">
                        <input type="checkbox" class="form-check-input" id="rememberMe" name="rememberMe">
                        <label class="form-check-label" for="rememberMe"><?php echo _('Remember me'); ?></label>
                    </div>
                    <div class="alert alert-danger d-none" id="loginError" role="alert"></div>
                    <!-- Hidden submit button to enable Enter key submission -->
                    <button type="submit" class="d-none" aria-hidden="true"></button>
                </form>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary" data-bs-dismiss="modal"><?php echo _('Cancel'); ?></button>
                <button type="button" class="btn btn-primary" id="loginSubmit"><?php echo _('Login'); ?></button>
            </div>
        </div>
    </div>
</div>

<script>
// Module-scoped variables to avoid global pollution
let loginModal = null;
let loginSuccessCallback = null;
// Counts the openings of the modal that have ended. A sign-in compares it before and after it
// waits for the API, so one completing after its prompt was dismissed adopts nothing that a
// later prompt registered: that prompt keeps its own sign-in decision.
let loginPromptGeneration = 0;
let expiryWarningShown = false;
let sessionExpiryToast = null;
let sessionExpiryTimeout = null;

/**
 * Initialize authentication UI components
 *
 * IMPORTANT: Click handlers are attached IMMEDIATELY when DOM is ready to ensure
 * buttons are interactive right away. The async auth cache population happens
 * separately and updates the UI when complete.
 */
document.addEventListener('DOMContentLoaded', () => {
    // Guard against missing Auth dependency
    if (typeof Auth === 'undefined') {
        console.error('Auth module not loaded - authentication UI will not function');
        return;
    }

    // =======================================================================
    // PHASE 1: Attach all click handlers IMMEDIATELY (no async waiting)
    // This ensures buttons are interactive as soon as the page loads
    // =======================================================================

    // Login button click handler
    const loginBtn = document.getElementById('loginBtn');
    if (loginBtn) {
        loginBtn.addEventListener('click', () => {
            if (Auth.getMode() === 'oidc') {
                Auth.loginWithOidc();
            } else {
                showLoginModal();
            }
        });
    }

    // Logout button click handler
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', async () => {
            if (confirm(<?php echo json_encode(_('Are you sure you want to logout?')); ?>)) {
                // Clear session expiry timeout to avoid confusing auto-logout message
                if (sessionExpiryTimeout) {
                    clearTimeout(sessionExpiryTimeout);
                    sessionExpiryTimeout = null;
                }
                hideSessionExpiryToast();
                await Auth.logout();
                // Update navbar (login button vs user menu) and protected elements (data-requires-auth)
                updateNavbarAuthUI();
                initPermissionUI(true);
                // Dispatch event for page-specific form resets (e.g., #nationalCalendarSettingsForm)
                document.dispatchEvent(new CustomEvent('auth:logout'));
            }
        });
    }

    // Login form submit handler
    const loginSubmit = document.getElementById('loginSubmit');
    if (loginSubmit) {
        loginSubmit.addEventListener('click', async () => {
            await handleLogin();
        });
    }

    // Allow Enter key to submit login form
    const loginForm = document.getElementById('loginForm');
    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            await handleLogin();
        });
    }

    // Toggle password visibility
    const togglePassword = document.getElementById('togglePassword');
    if (togglePassword) {
        togglePassword.addEventListener('click', () => {
            const passwordInput = document.getElementById('loginPassword');
            const toggleIcon = document.getElementById('togglePasswordIcon');
            const toggleButton = document.getElementById('togglePassword');

            if (passwordInput && toggleIcon && toggleButton) {
                if (passwordInput.type === 'password') {
                    passwordInput.type = 'text';
                    toggleIcon.classList.remove('fa-eye');
                    toggleIcon.classList.add('fa-eye-slash');
                    toggleButton.title = <?php echo json_encode(_('Hide password')); ?>;
                } else {
                    passwordInput.type = 'password';
                    toggleIcon.classList.remove('fa-eye-slash');
                    toggleIcon.classList.add('fa-eye');
                    toggleButton.title = <?php echo json_encode(_('Show password')); ?>;
                }
            }
        });
    }

    // Focus username input when login modal is shown
    const loginModalElement = document.getElementById('loginModal');
    if (loginModalElement) {
        // A dismissed modal drops the action that asked for the sign-in: a later sign-in from
        // elsewhere (the navbar), or one still in flight when the modal was closed, must not run
        // a save or delete the user walked away from. Cleared as hiding starts, not once the fade
        // ends, so a sign-in that resolves during the fade finds nothing to run. A successful
        // sign-in takes its callback before hiding the modal, so this cannot drop it.
        loginModalElement.addEventListener('hide.bs.modal', () => {
            loginPromptGeneration += 1;
            loginSuccessCallback = null;
            window.postLoginCallback = null;
            // Read by the pages that reopen the modal: Bootstrap ignores show() until the fade ends.
            loginModalElement.dataset.hiding = 'true';
        });
        loginModalElement.addEventListener('hidden.bs.modal', () => {
            delete loginModalElement.dataset.hiding;
        });
        loginModalElement.addEventListener('shown.bs.modal', () => {
            const usernameInput = document.getElementById('loginUsername');
            if (usernameInput) {
                usernameInput.focus();
            }
        });
    }

    // Initialize session expiry warning toast event handlers (buttons only, no timers yet)
    const extendButton = document.getElementById('sessionExpiryExtend');
    const logoutToastButton = document.getElementById('sessionExpiryLogout');
    if (extendButton) {
        extendButton.addEventListener('click', handleExtendSession);
    }
    if (logoutToastButton) {
        logoutToastButton.addEventListener('click', handleSessionExpiryLogout);
    }

    // =======================================================================
    // PHASE 2: Async auth cache population (runs in background)
    // UI is already interactive; this just updates state when ready
    // =======================================================================
    (async () => {
        try {
            // Wait for auth cache to be populated (auth.js may have already done this)
            // If cache is empty, fetch auth state from server with retry and user feedback
            if (Auth.isAuthenticatedCached() === null) {
                const maxRetries = 2;
                let authState = null;

                for (let attempt = 0; attempt <= maxRetries; attempt++) {
                    authState = await Auth.updateAuthCache();

                    if (!authState.error) {
                        break; // Success - no network error
                    }

                    if (attempt < maxRetries) {
                        // Wait before retry (exponential backoff: 1s, 2s)
                        await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
                    }
                }

                // Show warning if auth check failed after all retries
                if (authState && authState.error) {
                    const message = <?php echo json_encode(_('Unable to verify authentication status. The server may be unavailable.')); ?>;
                    if (typeof toastr !== 'undefined') {
                        toastr.warning(message, <?php echo json_encode(_('Connection Issue')); ?>);
                    } else {
                        console.warn(message);
                    }
                }
            }

            // Initialize navbar UI based on current auth state (login button vs user menu)
            updateNavbarAuthUI();
            // Mark auth as ready to reveal the appropriate auth button (prevents flash)
            document.body.classList.add('auth-ready');

            // Start session expiry warning timer (only if authenticated)
            startSessionExpiryWarning();

            // Initialize data-requires-auth elements (forms, buttons, etc.) based on current auth state
            // Don't force update - preserve server-side rendered auth state on initial load
            initPermissionUI();
        } catch (error) {
            console.error('Phase 2 auth initialization failed:', error);
            // Still mark auth-ready to prevent infinite loading state
            document.body.classList.add('auth-ready');
        }
    })();
});

/**
 * Show login modal
 *
 * @param {Function} onSuccess - Callback to execute after successful login
 */
function showLoginModal(onSuccess = null) {
    // Always reset callback to prevent stale callbacks from previous modal opens
    loginSuccessCallback = null;

    // Guard against missing bootstrap or modal element
    if (typeof bootstrap === 'undefined') {
        console.error('Bootstrap library not loaded - cannot show login modal');
        return;
    }

    const loginModalElement = document.getElementById('loginModal');
    if (!loginModalElement) {
        console.error('Login modal element not found');
        return;
    }

    // Initialize modal instance only once
    if (!loginModal) {
        loginModal = new bootstrap.Modal(loginModalElement);
    }

    // Store success callback in module scope if provided
    if (onSuccess !== null) {
        if (typeof onSuccess === 'function') {
            loginSuccessCallback = onSuccess;
        } else {
            console.warn('showLoginModal: onSuccess callback should be a function');
        }
    }

    // Clear previous errors and form values
    const loginError = document.getElementById('loginError');
    const loginForm = document.getElementById('loginForm');

    if (loginError) {
        loginError.classList.add('d-none');
    }
    if (loginForm) {
        loginForm.reset();
    }

    // Bootstrap ignores show() while the modal is still fading out: show once the fade has ended.
    if (loginModalElement.dataset.hiding === 'true') {
        loginModalElement.addEventListener('hidden.bs.modal', () => loginModal.show(), { once: true });
    } else {
        loginModal.show();
    }
}

/**
 * The action a sign-in was asked for: the module-scoped callback first, then the fallback
 * extending.js sets. Both slots are emptied.
 *
 * @returns {Function|null}
 */
function takeLoginCallback() {
    const callback = loginSuccessCallback
        ?? (typeof window.postLoginCallback === 'function' ? window.postLoginCallback : null);
    loginSuccessCallback = null;
    window.postLoginCallback = null;
    return callback;
}

/**
 * Handle login form submission
 */
async function handleLogin() {
    const usernameInput = document.getElementById('loginUsername');
    const passwordInput = document.getElementById('loginPassword');
    const rememberMeInput = document.getElementById('rememberMe');
    const errorDiv = document.getElementById('loginError');
    const loginSubmit = document.getElementById('loginSubmit');

    // Guard against missing form elements
    if (!usernameInput || !passwordInput || !rememberMeInput || !errorDiv || !loginSubmit) {
        console.error('Login form elements not found');
        return;
    }

    // Guard against rapid double-submits
    if (loginSubmit.disabled) {
        return;
    }

    const username = usernameInput.value.trim();
    const password = passwordInput.value;
    const rememberMe = rememberMeInput.checked;

    if (!username || !password) {
        errorDiv.textContent = <?php echo json_encode(_('Please enter both username and password')); ?>;
        errorDiv.classList.remove('d-none');
        return;
    }

    try {
        // Show loading state
        loginSubmit.disabled = true;
        loginSubmit.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>' + <?php echo json_encode(_('Logging in...')); ?>;

        const generation = loginPromptGeneration;
        await Auth.login(username, password, rememberMe);
        // The prompt this sign-in was typed into is still open: it may take its action and close.
        const promptStillOpen = generation === loginPromptGeneration;

        // Take the callback this sign-in was asked for (the module-scoped one first, then the
        // fallback extending.js sets) before hiding the modal: dismissing the modal clears both,
        // and Bootstrap may fire `hidden.bs.modal` synchronously when the modal has no transition.
        // A sign-in whose prompt was dismissed takes nothing: the callbacks belong to a later prompt.
        const pendingLoginCallback = promptStillOpen ? takeLoginCallback() : null;

        // Hide modal with proper cleanup after transition
        const loginModalElement = document.getElementById('loginModal');
        if (promptStillOpen && loginModalElement && typeof bootstrap !== 'undefined') {
            const modalInstance = bootstrap.Modal.getInstance(loginModalElement);

            if (modalInstance) {
                // Add one-time listener for modal hide completion
                loginModalElement.addEventListener('hidden.bs.modal', () => {
                    // Clean up modal backdrop and body styles after transition completes
                    const backdrop = document.querySelector('.modal-backdrop');
                    if (backdrop) {
                        backdrop.remove();
                    }
                    document.body.classList.remove('modal-open');
                    document.body.style.removeProperty('overflow');
                    document.body.style.removeProperty('padding-right');
                }, { once: true });

                modalInstance.hide();
            }
        }

        // Update navbar (login button vs user menu) and enable data-requires-auth elements
        updateNavbarAuthUI();
        initPermissionUI(true);
        document.dispatchEvent(new CustomEvent('auth:login'));

        // Start auto-refresh and expiry warning for new session
        Auth.startAutoRefresh();
        startSessionExpiryWarning();

        // Show success message
        if (typeof toastr !== 'undefined') {
            toastr.success(<?php echo json_encode(_('Login successful')); ?>, <?php echo json_encode(_('Success')); ?>);
        } else {
            console.log('Login successful');
        }

        // Run the action that asked for this sign-in, if any
        if (pendingLoginCallback) {
            pendingLoginCallback();
        }
    } catch (error) {
        errorDiv.textContent = error.message || <?php echo json_encode(_('Login failed. Please check your credentials.')); ?>;
        errorDiv.classList.remove('d-none');
    } finally {
        // Reset button state
        loginSubmit.disabled = false;
        loginSubmit.textContent = <?php echo json_encode(_('Login')); ?>;
    }
}

/**
 * Update navbar authentication UI based on auth state.
 *
 * Handles visibility of login button and user menu in the navbar.
 * This is separate from initPermissionUI() which handles data-requires-auth elements.
 *
 * Call this function together with initPermissionUI() after any auth state change
 * (login, logout, token refresh) to ensure both navbar and protected elements are updated.
 *
 * Note: extending.js has syncExtendingNavbarAuth() for page-specific navbar elements.
 * On the extending page, both functions should be called after auth changes.
 */
function updateNavbarAuthUI() {
    const isAuth = Auth.isAuthenticated();
    const loginBtnContainer = document.getElementById('loginBtnContainer');
    const userMenuContainer = document.getElementById('userMenuContainer');

    if (isAuth) {
        if (loginBtnContainer) {
            loginBtnContainer.classList.add('d-none');
        }
        if (userMenuContainer) {
            userMenuContainer.classList.remove('d-none');
        }

        // Display the user's first name (falls back to full name, then username)
        const usernameElement = document.getElementById('username');
        if (usernameElement) {
            const displayName = Auth.getDisplayName();
            usernameElement.textContent = displayName || 'Admin';
        }
    } else {
        if (loginBtnContainer) {
            loginBtnContainer.classList.remove('d-none');
        }
        if (userMenuContainer) {
            userMenuContainer.classList.add('d-none');
        }
    }
}

/**
 * Initialize permission-based UI elements.
 *
 * Handles elements with data-requires-auth (visible when authenticated) and
 * data-requires-no-auth (visible when NOT authenticated).
 *
 * For data-requires-auth elements, handles three types differently:
 * - FORM elements: Toggles opacity-50 class and disables/enables all child form controls
 *   (skipping controls that have their own data-requires-auth attribute)
 * - Form controls (INPUT, SELECT, TEXTAREA): Only disables when logged out; does NOT
 *   enable when logged in, leaving domain-specific code to manage enabled state
 * - Other elements (buttons, divs): Toggles d-none class for visibility
 *
 * For data-requires-no-auth elements:
 * - Shows when NOT authenticated, hides when authenticated
 *
 * This is separate from updateNavbarAuthUI() which handles navbar login/logout buttons.
 * Call both functions together after any auth state change.
 *
 * Note: Some page-specific forms (e.g., #nationalCalendarSettingsForm) may not have
 * data-requires-auth and are handled by the auth:logout event in extending.js.
 *
 * IMPORTANT for mixed auth/non-auth forms: If a form has data-requires-auth but contains
 * controls that should NOT be auto-enabled on login (e.g., they depend on translation
 * availability or other conditions), mark those controls with their own data-requires-auth
 * attribute so they are skipped during form control iteration.
 */
function initPermissionUI(forceUpdate = false) {
    // Guard: ensure Auth module is available (safe for pages without auth.js)
    if (typeof Auth === 'undefined') {
        return;
    }

    // Skip visibility changes if auth state is unknown (cache not yet populated),
    // UNLESS forceUpdate is true (called after login/logout when state IS known).
    // This preserves server-side rendered auth state and prevents UI flash on initial load.
    if (!forceUpdate && !Auth.isAuthStateKnown()) {
        return;
    }

    const isAuth = Auth.isAuthenticated();
    const formControlTags = ['INPUT', 'SELECT', 'TEXTAREA'];

    // Handle data-requires-auth and data-requires-role elements (visible when authenticated)
    // Include [data-requires-role] to ensure role-gated elements are always auth-protected
    const protectedElements = document.querySelectorAll('[data-requires-auth], [data-requires-role]');
    protectedElements.forEach(el => {
        if (el.tagName === 'FORM') {
            // For forms, disable/enable all form controls inside
            // Skip controls that have their own data-requires-auth (they're handled separately)
            const formControls = el.querySelectorAll('input, select, textarea, button');
            formControls.forEach(control => {
                if (!control.hasAttribute('data-requires-auth')) {
                    control.disabled = !isAuth;
                }
            });
            // Add visual indicator for disabled forms
            if (isAuth) {
                el.classList.remove('opacity-50');
            } else {
                el.classList.add('opacity-50');
            }
        } else if (formControlTags.includes(el.tagName)) {
            // For standalone form controls, only disable when not authenticated
            // Don't enable when authenticated - let other code manage that based on form state
            if (!isAuth) {
                el.disabled = true;
                // Handle bootstrap-multiselect elements
                if (el.tagName === 'SELECT' && el.hasAttribute('multiple') && typeof $ !== 'undefined' && $.fn.multiselect) {
                    $(el).multiselect('disable');
                }
            }
        } else {
            // For other elements (buttons, nav items, etc.), control visibility
            // Don't touch disabled state - let other code manage that based on form state
            // Check for role requirements if data-requires-role is present
            const requiredRoles = el.dataset.requiresRole;
            let hasRequiredRole = true;

            if (requiredRoles && isAuth) {
                // Check if user has at least one of the required roles (comma-separated)
                const roleList = requiredRoles.split(',').map(r => r.trim());
                hasRequiredRole = roleList.some(role => Auth.hasRole(role));
            }

            if (isAuth && hasRequiredRole) {
                el.classList.remove('d-none');
            } else {
                el.classList.add('d-none');
            }
        }
    });

    // Handle data-requires-no-auth elements (visible when NOT authenticated)
    const noAuthElements = document.querySelectorAll('[data-requires-no-auth]');
    noAuthElements.forEach(el => {
        if (isAuth) {
            el.classList.add('d-none');
        } else {
            el.classList.remove('d-none');
        }
    });
}

/**
 * Format the session expiry message with proper localization
 *
 * @param {number} seconds - Seconds until session expires
 * @returns {string} Localized message
 */
function formatExpiryMessage(seconds) {
    // Clamp to minimum of 1 second to avoid "0 minutes" or negative values
    const clampedSeconds = Math.max(1, Math.floor(seconds));
    const minutes = Math.ceil(clampedSeconds / 60);
    // Use localized message template with proper singular/plural forms
    const singular = <?php echo json_encode(ngettext(
        'Your session will expire in less than %1$d minute.',
        'Your session will expire in less than %1$d minutes.',
        1
    )); ?>;
    const plural = <?php echo json_encode(ngettext(
        'Your session will expire in less than %1$d minute.',
        'Your session will expire in less than %1$d minutes.',
        2
    )); ?>;
    return (minutes === 1 ? singular : plural).replace('%1$d', minutes);
}

/**
 * Show the session expiry warning toast
 *
 * @param {number} timeUntilExpiry - Seconds until session expires
 */
function showSessionExpiryToast(timeUntilExpiry) {
    const toastElement = document.getElementById('sessionExpiryToast');
    const messageElement = document.getElementById('sessionExpiryMessage');

    if (!toastElement || !messageElement) {
        console.warn('Session expiry toast elements not found');
        return;
    }

    // Update the message with current time remaining
    messageElement.textContent = formatExpiryMessage(timeUntilExpiry);

    // Initialize Bootstrap Toast if not already done
    if (!sessionExpiryToast) {
        if (typeof bootstrap === 'undefined' || !bootstrap.Toast) {
            console.error('Bootstrap Toast is not available - cannot show session expiry toast');
            return;
        }
        sessionExpiryToast = new bootstrap.Toast(toastElement);
    }

    // Show the toast
    sessionExpiryToast.show();
}

/**
 * Hide the session expiry warning toast
 */
function hideSessionExpiryToast() {
    if (sessionExpiryToast) {
        sessionExpiryToast.hide();
    }
}

/**
 * Handle the "Extend Session" button click
 * Attempts to refresh the token and hides the warning on success
 */
async function handleExtendSession() {
    const extendButton = document.getElementById('sessionExpiryExtend');
    const originalContent = extendButton ? extendButton.innerHTML : '';

    try {
        // Show loading state
        if (extendButton) {
            extendButton.disabled = true;
            extendButton.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>' +
                <?php echo json_encode(_('Extending...')); ?>;
        }

        // Clear the auto-logout timeout
        if (sessionExpiryTimeout) {
            clearTimeout(sessionExpiryTimeout);
            sessionExpiryTimeout = null;
        }

        // Refresh the token
        await Auth.refreshToken();

        // Hide the warning toast
        hideSessionExpiryToast();

        // Restart auto-refresh and expiry warning for the new session
        Auth.startAutoRefresh();
        startSessionExpiryWarning();

        // Show success notification
        if (typeof toastr !== 'undefined') {
            toastr.success(
                <?php echo json_encode(_('Your session has been extended.')); ?>,
                <?php echo json_encode(_('Session Extended')); ?>
            );
        }
    } catch (error) {
        console.error('Failed to extend session:', error);

        // Show error notification
        if (typeof toastr !== 'undefined') {
            toastr.error(
                <?php echo json_encode(_('Failed to extend session. Please login again.')); ?>,
                <?php echo json_encode(_('Error')); ?>
            );
        }

        // Hide the warning and stop all auth timers
        hideSessionExpiryToast();
        if (sessionExpiryTimeout) {
            clearTimeout(sessionExpiryTimeout);
            sessionExpiryTimeout = null;
        }
        Auth.stopAllTimers();
        Auth.clearTokens();

        // Perform full logout sequence (same as handleAutoLogout)
        updateNavbarAuthUI();
        initPermissionUI(true);
        document.dispatchEvent(new CustomEvent('auth:logout'));

        showLoginModal();
    } finally {
        // Reset button state
        if (extendButton) {
            extendButton.disabled = false;
            extendButton.innerHTML = originalContent;
        }
    }
}

/**
 * Handle the "Logout" button click from the session expiry warning
 * Toast remains visible if user cancels, allowing them to extend session instead
 */
async function handleSessionExpiryLogout() {
    if (confirm(<?php echo json_encode(_('Are you sure you want to logout?')); ?>)) {
        // Clear the auto-logout timeout
        if (sessionExpiryTimeout) {
            clearTimeout(sessionExpiryTimeout);
            sessionExpiryTimeout = null;
        }
        hideSessionExpiryToast();
        await Auth.logout();
        // Update navbar (login button vs user menu) and protected elements (data-requires-auth)
        updateNavbarAuthUI();
        initPermissionUI(true);
        // Dispatch event for page-specific form resets (e.g., #nationalCalendarSettingsForm)
        document.dispatchEvent(new CustomEvent('auth:logout'));
    }
}

/**
 * Handle automatic logout when session expires
 * Called when user ignores the expiry warning
 */
function handleAutoLogout() {
    // Clear the timeout reference
    sessionExpiryTimeout = null;

    // Hide the warning toast
    hideSessionExpiryToast();

    // Show notification
    if (typeof toastr !== 'undefined') {
        toastr.warning(
            <?php echo json_encode(_('Your session has expired. Please login again.')); ?>,
            <?php echo json_encode(_('Session Expired')); ?>
        );
    }

    // Clear tokens and stop timers (this will show the logged-out state)
    Auth.clearTokens();
    Auth.stopAllTimers();

    // Update navbar (login button vs user menu) and protected elements (data-requires-auth)
    updateNavbarAuthUI();
    initPermissionUI(true);
    // Dispatch event for page-specific form resets (e.g., #nationalCalendarSettingsForm)
    document.dispatchEvent(new CustomEvent('auth:logout'));
}

/**
 * Expiry warning callback - handles the warning display and timers
 * Extracted to a named function so it can be reused after re-login
 *
 * @param {number} timeUntilExpiry - Seconds until token expires
 */
function expiryWarningCallback(timeUntilExpiry) {
    if (expiryWarningShown) {
        // Update the message if toast is already visible
        const messageElement = document.getElementById('sessionExpiryMessage');
        if (messageElement) {
            messageElement.textContent = formatExpiryMessage(timeUntilExpiry);
        }
        // Update the auto-logout timer to stay in sync with actual expiry time
        if (sessionExpiryTimeout) {
            clearTimeout(sessionExpiryTimeout);
            sessionExpiryTimeout = setTimeout(handleAutoLogout, timeUntilExpiry * 1000);
        }
        return;
    }

    expiryWarningShown = true;

    // Stop auto-refresh - user must explicitly extend session
    Auth.stopAutoRefresh();

    // Set auto-logout timer for when the token actually expires
    if (sessionExpiryTimeout) {
        clearTimeout(sessionExpiryTimeout);
    }
    sessionExpiryTimeout = setTimeout(handleAutoLogout, timeUntilExpiry * 1000);

    // Show the warning toast
    showSessionExpiryToast(timeUntilExpiry);
}

/**
 * Start or restart the session expiry warning timer
 * Can be called after login to restart the warning system
 */
function startSessionExpiryWarning() {
    // Only start expiry warnings when authenticated
    if (!Auth.isAuthenticated()) {
        return;
    }

    // Reset the warning flag
    expiryWarningShown = false;

    // Clear any existing auto-logout timeout
    if (sessionExpiryTimeout) {
        clearTimeout(sessionExpiryTimeout);
        sessionExpiryTimeout = null;
    }

    // Stop any existing expiry warning timer before starting a new one
    Auth.stopExpiryWarning();

    // Start the expiry warning timer with our callback
    Auth.startExpiryWarning(expiryWarningCallback);
}

/**
 * Initialize the session expiry warning system
 * Note: Button event handlers are set up in the DOMContentLoaded Phase 1
 *
 * Flow:
 * 1. Auto-refresh runs normally until warning threshold
 * 2. When warning appears: stop auto-refresh, set auto-logout timer
 * 3. User clicks "Extend": refresh token, restart auto-refresh
 * 4. User does nothing: auto-logout when token expires
 *
 * @deprecated Use startSessionExpiryWarning() instead. Kept for backwards compatibility.
 */
function initSessionExpiryWarning() {
    // Start the expiry warning timer
    startSessionExpiryWarning();
}
</script>
