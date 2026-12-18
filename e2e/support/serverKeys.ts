import type { APIRequestContext } from '@playwright/test';

/**
 * playwright.config.ts supplies fallback client keys, but only to a frontend server Playwright starts
 * itself. A reused, manually started `php -S` without the keys reports `null` for them, and a spec
 * comparing the page's key to the fallback would then fail for a reason that is not a bug.
 *
 * Returns a skip reason only when Playwright reused a server it found running (playwright.config.ts records
 * that before it starts one), the page reports no key AND the spec's key is only the fallback. A server
 * Playwright started itself was given the keys, so a null there stays a test failure.
 */
async function missingKeyReason(request: APIRequestContext, path: string, constName: string, fallbackFlag: string): Promise<string | null> {
    if (process.env.E2E_FRONTEND_REUSED !== '1' || process.env[fallbackFlag] !== '1') return null;
    const base = process.env.FRONTEND_URL || 'http://localhost:3000';
    const html = await (await request.get(`${base}/${path}`)).text();
    const match = html.match(new RegExp(`const ${constName}\\s*=\\s*(null|"[^"]*")`));
    if (match && match[1] === 'null') {
        return `the reused frontend server has no ${constName === 'ClientKey' ? 'LITCAL_CLIENT_KEY' : 'LITCAL_EXAMPLES_CLIENT_KEY'} and the spec's key is only the config fallback`;
    }
    return null;
}

export const clientKeyMissingReason = (request: APIRequestContext) => missingKeyReason(request, 'index.php', 'ClientKey', 'E2E_CLIENT_KEY_IS_FALLBACK');

export const examplesKeyMissingReason = (request: APIRequestContext) =>
    missingKeyReason(request, 'examples.php?example=JavaScript', 'ExamplesClientKey', 'E2E_EXAMPLES_KEY_IS_FALLBACK');
