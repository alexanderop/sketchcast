import { defineRule, type ESTree } from "@oxlint/plugins";

const BROWSER_TEST_FILE = /\.browser\.test\.[cm]?[jt]sx?$/u;
const LIFECYCLE_HOOKS = new Set(["afterAll", "afterEach", "beforeAll", "beforeEach"]);
const TEST_RUNNERS = new Set(["@effect/vitest", "vite-plus/test", "vitest"]);
// `test/render` mounts an Effect UI component and unmounts it when the screen is disposed.
const RENDER_HELPER = /(?:^|\/)test\/render(?:\.ts)?$/u;
// Effect UI's own browser mount, which leaves the unmount to the test.
const EFFECT_UI_HTML = "@effect/ui/html";
const HELPER = "Render with `await using screen = await render(...)` from apps/web/test/render.ts";

const MESSAGES = {
  rawRenderer: `${HELPER}; it unmounts the component when the test ends, even when an assertion throws.`,
  notDisposed: `${HELPER}. A screen held any other way stays mounted after a failed assertion.`,
  lifecycleHook:
    "Browser tests acquire what they need with `using`/`await using` instead of lifecycle hooks, so nothing outlives the test that created it.",
};

const stringValue = (node: ESTree.Node | null | undefined) =>
  node?.type === "Literal" && typeof node.value === "string" ? node.value : undefined;

const importedName = (specifier: ESTree.ImportSpecifier) =>
  specifier.imported.type === "Identifier" ? specifier.imported.name : specifier.imported.value;

const isAwaitUsing = (node: ESTree.Node | null | undefined) =>
  node?.type === "AwaitExpression" &&
  node.parent?.type === "VariableDeclarator" &&
  node.parent.parent?.type === "VariableDeclaration" &&
  node.parent.parent.kind === "await using";

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Require component tests to render through the disposable test helper instead of mounting by hand or using lifecycle hooks.",
    },
  },
  create(context) {
    const isBrowserTest = BROWSER_TEST_FILE.test(context.filename);
    const renderNames = new Set<string>();
    const hookNames = new Set<string>();

    return {
      ImportDeclaration(node) {
        const source = stringValue(node.source);
        if (source === undefined) return;
        if (isBrowserTest && source === EFFECT_UI_HTML && node.importKind !== "type") {
          for (const specifier of node.specifiers) {
            if (
              specifier.type === "ImportSpecifier" &&
              specifier.importKind !== "type" &&
              importedName(specifier) === "BrowserHost"
            ) {
              context.report({ node: specifier, message: MESSAGES.rawRenderer });
            }
          }
        }
        for (const specifier of node.specifiers) {
          if (specifier.type !== "ImportSpecifier") continue;
          const name = importedName(specifier);
          if (RENDER_HELPER.test(source) && name === "render")
            renderNames.add(specifier.local.name);
          if (TEST_RUNNERS.has(source) && LIFECYCLE_HOOKS.has(name)) {
            hookNames.add(specifier.local.name);
          }
        }
      },
      CallExpression(node) {
        if (node.callee.type !== "Identifier") return;
        if (renderNames.has(node.callee.name) && !isAwaitUsing(node.parent)) {
          context.report({ node, message: MESSAGES.notDisposed });
        }
        if (isBrowserTest && hookNames.has(node.callee.name)) {
          context.report({ node, message: MESSAGES.lifecycleHook });
        }
      },
    };
  },
});
