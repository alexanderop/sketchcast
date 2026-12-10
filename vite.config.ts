import "vite-plus/test/config";
import { defineConfig } from "vite-plus";

const IGNORED = [
  "node_modules",
  "dist",
  "pnpm-lock.yaml",
  "patches/**",
  "videos/**",
  // Raw records of exploratory sessions: kept as captured.
  "exploration/**",
  "voice/**",
  "assets/**",
];

const TEST_FILES = "**/*.{test,spec}.{ts,tsx}";

// One package may only reach another through its public entry. The messages name the way in.
const BOUNDARIES = {
  serverFromWeb: {
    group: ["@sketchcast/server", "@sketchcast/server/*", "**/apps/server/**"],
    message:
      "The editor talks to the server through @sketchcast/contracts (the RPC group) and EditorClient in apps/web/src/services.",
  },
  webFromServer: {
    group: ["@sketchcast/web", "@sketchcast/web/*", "**/apps/web/**", "@effect/ui", "@effect/ui/*"],
    message: "The server has no UI. What both sides share lives in @sketchcast/contracts.",
  },
  appsFromPackages: {
    group: ["@sketchcast/server", "@sketchcast/server/*", "@sketchcast/web", "@sketchcast/web/*"],
    message: "Packages are used by the apps, never the other way round.",
  },
  runtimeFromContracts: {
    group: ["@sketchcast/core", "@sketchcast/core/*", "node:*"],
    message:
      "Contracts are schemas only, loaded by the server and the browser. Runtime logic goes in @sketchcast/core or a server service.",
  },
  rawRpcOutsideServices: {
    group: ["effect/rpc/*", "@sketchcast/contracts/rpc"],
    message:
      "Components run a Command.Service or a Query.Service over apps/web/src/services/EditorClient.ts. The raw RPC client stays inside services/.",
  },
  vueInWeb: {
    group: ["vue", "vue/*", "@vue/*", "@nuxt/*", "@effect/atom-vue", "tailwindcss", "*.vue"],
    message:
      "The editor is written with Effect UI (@effect/ui, @effect/ui-kit). Copy the shape of an existing component such as apps/web/src/Chat.ts.",
  },
};

export default defineConfig({
  test: {
    environment: "node",
    exclude: ["**/node_modules/**", "**/dist/**", "videos/**"],
    // Flaky tests are fixed, not retried.
    retry: 0,
    allowOnly: !process.env.CI,
  },
  staged: {
    // In order, so lint reads the formatted file.
    "*": ["vp fmt --no-error-on-unmatched-pattern", "vp lint --no-error-on-unmatched-pattern"],
  },
  fmt: {
    // A copy of the Open Factory Spec's schemas, kept byte for byte as upstream has them.
    ignorePatterns: [...IGNORED, "**/*.md", ".github/factory/open-factory-spec/**"],
    sortPackageJson: {},
  },
  lint: {
    ignorePatterns: IGNORED,
    plugins: ["eslint", "oxc", "unicorn", "typescript"],
    jsPlugins: ["./oxlint-plugin-sketchcast/index.ts"],
    categories: {
      correctness: "warn",
      suspicious: "warn",
      perf: "warn",
    },
    rules: {
      "oxc/no-accumulating-spread": "error",
      "typescript/no-extraneous-class": "error",
      "eslint/no-empty-pattern": "error",
      "eslint/no-new": "error",
      "eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
      "eslint/no-unsafe-optional-chaining": "error",
      "eslint/no-unneeded-ternary": "error",
      "unicorn/no-useless-spread": "error",
      "unicorn/no-useless-fallback-in-spread": "error",
      "unicorn/require-module-specifiers": "error",
      "eslint/no-control-regex": "off",
      "eslint/no-underscore-dangle": "off",
      "eslint/no-shadow": "off",
      "eslint/no-await-in-loop": "off",
      "unicorn/consistent-function-scoping": "off",
      "unicorn/no-array-sort": "off",
      "unicorn/no-array-reverse": "off",
      "oxc/no-map-spread": "off",
      "sketchcast/no-low-value-comments": "error",
      "sketchcast/require-suppression-reason": "error",
      // Test files only (each rule checks the filename).
      "sketchcast/no-polling-loop-in-tests": "error",
      "sketchcast/no-real-time-wait-in-tests": "error",
      "sketchcast/no-test-in-loop": "error",
      "sketchcast/no-test-timeout-or-unreasoned-skip": "error",
      "sketchcast/no-wall-clock-in-tests": "error",
      "sketchcast/no-manual-effect-runtime-in-tests": "error",
    },
    overrides: [
      {
        files: ["apps/**/src/**", "packages/**/src/**"],
        rules: {
          "sketchcast/no-dom-test-environment": "error",
          // The owner and the agent read this copy; the em dash reads as generated text.
          "sketchcast/no-em-dash-copy": "error",
        },
      },
      {
        // Code written in Effect: the server, the contracts and the lint plugin.
        files: ["apps/server/src/**", "packages/contracts/src/**", "oxlint-plugin-sketchcast/**"],
        rules: {
          "sketchcast/namespace-node-imports": "error",
          "sketchcast/no-global-process-runtime": "error",
          "sketchcast/no-inline-schema-compile": "error",
          "sketchcast/prefer-catch-tags": "error",
          "sketchcast/prefer-effect-fn": "error",
        },
      },
      {
        files: [TEST_FILES, "**/test/**"],
        rules: { "sketchcast/prefer-effect-fn": "off" },
      },
      {
        files: ["apps/web/**"],
        rules: {
          "eslint/no-restricted-imports": [
            "error",
            { patterns: [BOUNDARIES.serverFromWeb, BOUNDARIES.vueInWeb] },
          ],
        },
      },
      {
        files: ["apps/web/src/**"],
        excludeFiles: ["apps/web/src/services/**", TEST_FILES],
        rules: {
          "eslint/no-restricted-imports": [
            "error",
            {
              patterns: [
                BOUNDARIES.serverFromWeb,
                BOUNDARIES.vueInWeb,
                BOUNDARIES.rawRpcOutsideServices,
              ],
            },
          ],
        },
      },
      {
        files: ["apps/web/**/*.test.ts"],
        rules: { "sketchcast/require-disposable-render": "error" },
      },
      {
        files: ["apps/web/src/**/*.browser.test.ts"],
        rules: { "sketchcast/no-frame-waits-in-browser-tests": "error" },
      },
      {
        files: ["apps/server/src/**"],
        rules: {
          "eslint/no-restricted-imports": ["error", { patterns: [BOUNDARIES.webFromServer] }],
        },
      },
      {
        files: ["packages/**"],
        rules: {
          "eslint/no-restricted-imports": ["error", { patterns: [BOUNDARIES.appsFromPackages] }],
        },
      },
      {
        files: ["packages/contracts/src/**"],
        excludeFiles: [TEST_FILES],
        rules: {
          "eslint/no-restricted-imports": [
            "error",
            { patterns: [BOUNDARIES.appsFromPackages, BOUNDARIES.runtimeFromContracts] },
          ],
        },
      },
    ],
  },
});
