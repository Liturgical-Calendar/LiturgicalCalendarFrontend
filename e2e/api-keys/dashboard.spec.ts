import { test, expect } from '@playwright/test';
import path from 'path';
import { seedUserRecord, loginAndSaveStateAs } from '../rbac/support/seed';
import { ZitadelAdmin } from '../rbac/support/zitadel';
import type { RbacUser } from '../rbac/support/users';

/**
 * developer-dashboard.php explains the two kinds of key where they are created.
 *
 * The page admits only the `developer` role (the shared e2e administrator is
 * redirected away), so the spec seeds a developer of its own, kept out of USERS
 * for the same reason E2E_ADMIN is (see e2e/auth.setup.ts). Runs in
 * `chromium-ci-auth`; it can only run where Zitadel is reachable.
 */

const FRONTEND = process.env.FRONTEND_URL || 'http://localhost:3000';
const authFile = path.join(__dirname, '..', '.auth', 'e2e-developer.json');

const DEVELOPER = {
    id: 'e2e-api-keys-developer',
    email: 'e2e-api-keys-developer+e2e@litcal.test',
    password: 'E2e-Test-Passw0rd!',
    role: 'developer',
    fga: null,
} as unknown as RbacUser;

test.describe('api keys - developer dashboard explanation', () => {
    test.beforeAll(async () => {
        test.setTimeout(120_000);
        const z = new ZitadelAdmin();
        const loginClientUserId = await z.findUserIdByUsername('login-client');
        if (!loginClientUserId) throw new Error('login-client machine user not found in Zitadel');
        const pat = await z.mintPat(loginClientUserId);
        try {
            const userId = await seedUserRecord(DEVELOPER);
            await loginAndSaveStateAs(DEVELOPER, pat.token, userId, authFile);
        } finally {
            await z.deletePat(loginClientUserId, pat.tokenId).catch(() => undefined);
        }
    });

    test.use({ storageState: authFile });

    test('says what project keys and client keys are for', async ({ page }) => {
        await page.goto(`${FRONTEND}/developer-dashboard.php`);
        const box = page.locator('#apiKeyKinds');
        await expect(box).toContainText('project key');
        await expect(box).toContainText('X-Api-Key');
        await expect(box).toContainText('client key');
        await expect(box).toContainText('client_key');
        await expect(box).toContainText('Calendar subscriptions need no key');
    });
});
