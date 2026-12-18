import js from "@eslint/js";
import globals from "globals";
import { defineConfig } from "eslint/config";

export default defineConfig( [
  {
    ignores: ["**/vendor/**", "**/.yarn/**", "**/.pnp.cjs"],
  },
  {
    files: [ "**/*.{js,mjs,cjs}" ],
    plugins: {
      js
    },
    extends: [ "js/recommended" ],
    languageOptions: {
      globals: {
        ...globals.browser,
        $: "readonly",
        jQuery: "readonly",
        Messages: "readonly",
        LiturgicalEventCollection: "readonly",
        LiturgicalEventCollectionKeys: "readonly",
        LitCalMetadata: "readonly",
        CalendarEditRights: "readonly",
        AppEnv: "readonly",
        CalendarUrl: "readonly",
        EventsUrl: "readonly",
        MissalsUrl: "readonly",
        MetadataUrl: "readonly",
        DecreesUrl: "readonly",
        TemporaleUrl: "readonly",
        RegionalDataUrl: "readonly",
        AdminPages: "readonly",
        BaseUrl: "readonly",
        ClientKey: "readonly",
        toastr: "readonly",
        bootstrap: "readonly",
        Cookies: "readonly",
        LITCAL_LOCALE: "writable",
        currentLocale: "writable",
        Auth: "readonly",
        OidcEnabled: "readonly",
        Notifications: "readonly",
        NotificationTranslations: "readonly",
        ChangeRequestCommon: "readonly",
        SourceDataRepoUrl: "readonly",
        createAdminModule: "readonly",
        showToast: "readonly",
      }
    },
    rules: {
      'no-prototype-builtins': 'off'
    }
  },
  {
    // Vitest suites run in Node, not in the browser: they read module sources
    // off disk with node:fs and resolve them against process.cwd().
    files: [ "assets/js/__tests__/**/*.js" ],
    languageOptions: {
      globals: {
        ...globals.node
      }
    }
  },
] );
