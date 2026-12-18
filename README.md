# Liturgical Calendar Frontend

**Code quality**

|                     MAIN                     |                DEVELOPMENT                 |
| :------------------------------------------: | :----------------------------------------: |
| [![CodeFactor][cf-main-badge]][cf-main-link] | [![CodeFactor][cf-dev-badge]][cf-dev-link] |

This is the frontend website for the Liturgical Calendar API, using bootstrap theming.
See the live instance at [https://litcal.johnromanodorazio.com/](https://litcal.johnromanodorazio.com/).
Development is done initially on the development branch with a frontend at [https://litcal-staging.johnromanodorazio.com/](https://litcal-staging.johnromanodorazio.com/).

The Liturgical Calendar project offers an API that generates data for the liturgical events in the General Roman Calendar,
as well as an API that generates the dates of easter in both the gregorian and the julian calendar from the year 1583 to the year 9999.
Data from the Liturgical Calendar API can be requested in either JSON or XML format, to be consumed by any kind of application that can read JSON or XML data.
It can also be requested in ICS format, to be consumed by any kind of iCal or Calendar application.

This frontend is an interface with documentation and examples for the API.

The API can be extended with National Calendars, based on the Roman Missals issued in the region;
these calendars can then be requested on the Liturgical Calendar API `/calendar/nation/{NATION}` path,
where `{NATION}` is the two-letter ISO country code, as defined in [ISO 3166-1 alpha-2](https://en.wikipedia.org/wiki/ISO_3166-1_alpha-2).

The API is also extendable for Diocesan Calendars, which however can only be defined after the National Calendar for the region has been defined;
once the Diocesan Calendar is defined, it can be requested on the Liturgical Calendar API `/calendar/diocese/{DIOCESE}` path,
where `{DIOCESE}` is the code for the diocese as defined in [/assets/data/WorldDiocesesByNation.json](https://github.com/Liturgical-Calendar/LiturgicalCalendarFrontend/blob/development/assets/data/WorldDiocesesByNation.json)
in this frontend repository.

The National and Diocesan Calendar data can be defined directly through the interfaces offered by this frontend.

## Development

To test the frontend locally, first install all package dependencies with `composer install`.

Then make sure you have an instance of the API running locally (see [Liturgical-Calendar/LiturgicalCalendarAPI/README.md#testing-locally](https://github.com/Liturgical-Calendar/LiturgicalCalendarAPI/tree/development?tab=readme-ov-file#testing-locally)).

Then copy `.env.example` to `.env.development`. You shouldn't have to change any values, unless you are running the local API instance on a port other than 8000.

Finally, launch PHP's built-in server from a separate terminal instance than the one on which you are running the local API instance:

```console
php -S localhost:3000 router.php
```

> [!WARNING]
> Always pass `router.php`, and keep the server bound to `localhost`. PHP's built-in server serves dotfiles, so without the router
> `/.env.development` (which holds `LITCAL_API_KEY`) is readable by anyone who can reach the port. The router answers 404 for any path with a dot-prefixed segment.

Then navigate to `localhost:3000` in your browser, and you should see a running instance of the frontend website that is fully communicational with the backend API.

> [!TIP]
> For convenience when using VSCode, a `tasks.json` has been defined so that you can simply type <kbd>CTRL</kbd>+<kbd>SHIFT</kbd>+<kbd>B</kbd>
> (<kbd>CMD</kbd>+<kbd>SHIFT</kbd>+<kbd>B</kbd> on macOS) to start the PHP built-in server and open the browser at `localhost:3000`.

### Local Docker stack and API keys

The `docker-compose.yml` stack (Postgres, Zitadel, OpenFGA, the API and this frontend) is set up with
`./scripts/setup-zitadel.sh --update-env --docker-init`. The API requires a key on data requests when its
`REQUIRE_API_KEY` switch is on, so the stack makes and registers its own test keys:

- the setup (or `./scripts/setup-api-keys.sh` alone) generates `LITCAL_API_KEY`, `WS_API_KEY`, `LITCAL_CLIENT_KEY`
  and `LITCAL_EXAMPLES_CLIENT_KEY` in `.env`, only where they are missing, so running it again (with
  `--force-secrets` too) keeps the same keys. It writes nothing while a frontend at `FRONTEND_URL` serves this folder's dotfiles
  (a `php -S` started without `router.php`), or when it cannot tell (no `curl`, or a frontend that does not answer):
  restart that server with the router first. A run that finds every key in place skips the check;
- the one-shot `litcal-keys` service registers them with the API on every start, before `litcal-api` serves. It needs
  an API image with `--if-absent` on the mint scripts; on an older one it registers nothing (rebuild with
  `docker compose build litcal-api`). Either failure, an empty key, or a key the API refuses stops the start only when the
  switch is on.

The switch is off by default. To turn it on locally, set `REQUIRE_API_KEY=true` in `.env` and run
`docker compose up -d --force-recreate litcal-api`; `GET /health` then reports `"required": true` under `api_keys`.

These keys are valid in the local stack only. To call the staging API from a local machine you need a system key minted
for that purpose; keep it outside the repositories, never in a committed file. Do not export it as `LITCAL_API_KEY` (or
any of the stack's key names) in a shell that runs `docker compose`: compose prefers an exported variable to `.env`, so the
local containers would get it. Use another name, such as `LITCAL_STAGING_API_KEY`.

## Production Deployment

### Security Headers

This application uses a **hybrid approach** for security headers:

- **PHP** sets dynamic headers that require environment variables (see `includes/common.php:57-83`)
    - `Content-Security-Policy` (includes dynamic API URL from `.env`)
    - `Strict-Transport-Security` (requires HTTPS detection)

- **nginx** should set static security headers for better performance

**CSP Directives:**

**`script-src`** - JavaScript sources:

- `'self'` - Same-origin scripts
- `'unsafe-inline'` - Inline scripts (required for legacy code)
- `https://cdn.jsdelivr.net` - npm packages (liturgy-components-js)
- `https://cdnjs.cloudflare.com` - Common libraries (Bootstrap, jQuery)
- `https://unpkg.com` - npm CDN alternative
- `https://cdn.skypack.dev` - FullCalendar example dependencies

**`connect-src`** - Fetch/XHR requests:

- `'self'` - Same-origin requests
- `http://localhost:8000` - API endpoint (from `.env`)
- `https://api.github.com` - GitHub API for release info
- `https://raw.githubusercontent.com` - CLDR territory data (extending.php)
- `https://cdn.jsdelivr.net` - Source maps + dynamic imports
- `https://cdnjs.cloudflare.com` - Source maps for debugging
- `https://cdn.skypack.dev` - FullCalendar module loading

**Note:** CDN domains are needed in `connect-src` because:

- Browsers fetch source maps (`.map` files) via fetch/XHR for debugging
- ES modules may dynamically import dependencies from CDNs
- extending.php fetches CLDR (Common Locale Data Repository) territory info for national calendar forms

#### nginx Configuration

Add the following to your nginx configuration (in `server` block or `location` block):

```nginx
# Static Security Headers
# X-Frame-Options - Prevent clickjacking
add_header X-Frame-Options "DENY" always;

# X-Content-Type-Options - Prevent MIME sniffing
add_header X-Content-Type-Options "nosniff" always;

# X-XSS-Protection - Enable browser XSS protection
add_header X-XSS-Protection "1; mode=block" always;

# Referrer-Policy - Control referrer information
add_header Referrer-Policy "strict-origin-when-cross-origin" always;

# Optional: Permissions-Policy (formerly Feature-Policy)
# Disable unnecessary browser features
add_header Permissions-Policy "geolocation=(), microphone=(), camera=()" always;
```

**Note:** If nginx always handles HTTPS termination, you can also add:

```nginx
# HSTS - Force HTTPS for 1 year (only if using HTTPS)
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains; preload" always;
```

In this case, you can remove the HSTS header from `includes/common.php` (lines 77-81).

#### Why Hybrid Approach?

- **PHP CSP** is necessary because the `connect-src` directive includes the API URL from `.env` configuration
- **nginx static headers** provide better performance for headers that don't change
- This approach works in any environment (shared hosting, nginx, Apache, etc.)

### Cookie-Based Authentication (HttpOnly JWT)

The application uses **HttpOnly cookie-based JWT authentication** for secure token storage
(see `assets/js/auth.js` and API documentation).

**How It Works:**

1. **Login**: User submits credentials to `/auth/login` API endpoint
2. **Token Storage**: API sets HttpOnly cookies (`litcal_access_token`, `litcal_refresh_token`)
3. **Authentication**: Frontend uses `credentials: 'include'` in fetch requests to automatically send cookies
4. **Verification**: Use `Auth.checkAuthAsync()` to verify session with the server

**Security Features:**

| Flag       | Purpose                                               |
| ---------- | ----------------------------------------------------- |
| `HttpOnly` | Prevents JavaScript access (XSS protection)           |
| `SameSite` | Prevents cross-site request forgery (CSRF protection) |
| `Secure`   | Cookie only sent over HTTPS (when HTTPS detected)     |

**Client-Side Authentication API (`assets/js/auth.js`):**

```javascript
// Check authentication state (async, server-verified)
const authState = await Auth.checkAuthAsync();
if (authState.authenticated) {
    console.log('Logged in as:', authState.user.username);
}

// Synchronous check (uses cached state, may be stale)
if (Auth.isAuthenticated()) {
    // User was authenticated at last check
}

// Make authenticated requests (cookies sent automatically)
const response = await fetch('/api/endpoint', {
    method: 'POST',
    credentials: 'include', // Required for HttpOnly cookies
});
```

**Why HttpOnly Cookies Over localStorage/sessionStorage?**

- ✅ **XSS Protection**: Tokens inaccessible to JavaScript (prevents token theft via XSS)
- ✅ **CSRF Protection**: SameSite flag prevents cross-origin cookie transmission
- ✅ **Automatic Transmission**: Browser handles cookie sending (no manual header management)
- ✅ **Secure Refresh**: Refresh tokens are also HttpOnly (reduces risk of token theft/replay via XSS)
- ✅ **Server-Side Validation**: Full JWT validation (signature, expiry, claims) done by API

**Deprecated Methods:**

The following `Auth` methods are deprecated and will return `null` or show warnings:

- `Auth.getToken()` - Tokens no longer accessible to JavaScript
- `Auth.getPayload()` - Use `checkAuthAsync()` for user info
- `Auth.setToken()` - Tokens stored by API via Set-Cookie header
- `Auth.setRefreshToken()` - Tokens stored by API via Set-Cookie header

**Helper Function for Custom Cookies:**

If you need to set custom cookies in the application, use the `setSecureCookie()` helper:

```php
// Example: Set a preference cookie
setSecureCookie(
    name: 'user_language',
    value: 'en-US',
    expire: time() + (86400 * 30),  // 30 days
    sameSite: 'Lax'  // 'Strict', 'Lax', or 'None'
);
```

## Localization of the Frontend

<a href="https://translate.johnromanodorazio.com/engage/liturgical-calendar/">
<img src="https://translate.johnromanodorazio.com/widgets/liturgical-calendar/-/frontend/open-graph.png" alt="Translation status" />
</a>

[cf-main-badge]: https://www.codefactor.io/repository/github/liturgical-calendar/liturgicalcalendarfrontend/badge/main
[cf-main-link]: https://www.codefactor.io/repository/github/liturgical-calendar/liturgicalcalendarfrontend/overview/main
[cf-dev-badge]: https://www.codefactor.io/repository/github/liturgical-calendar/liturgicalcalendarfrontend/badge/development
[cf-dev-link]: https://www.codefactor.io/repository/github/liturgical-calendar/liturgicalcalendarfrontend/overview/development
