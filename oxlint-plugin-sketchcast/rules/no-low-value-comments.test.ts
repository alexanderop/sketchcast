import { describe } from "@effect/vitest";

import { createOxlintRuleHarness } from "../test/utils.ts";

const rule = createOxlintRuleHarness("sketchcast/no-low-value-comments");

describe("sketchcast/no-low-value-comments", () => {
  rule.valid(
    "allows a comment that says why",
    `
      // The server may start after the page, so a request waits for the socket.
      const retries = 3;
    `,
  );

  rule.valid("allows lint directives", `// oxlint-disable-next-line no-console\nconsole.log(1);`);

  rule.valid(
    "allows a task marker that links its issue",
    `// TODO(#12): split this file\nconst a = 1;`,
  );

  rule.invalid("reports a section divider", `// ---------- helpers ----------\nconst a = 1;`);

  rule.invalid("reports a test step label", `// Arrange\nconst a = 1;`);

  rule.invalid("reports a task marker without a link", `// TODO split this\nconst a = 1;`);

  rule.invalid(
    "reports a JSDoc type",
    `/** @param {string} name the name */\nexport function f(name: string) { return name; }`,
  );

  rule.invalid("reports commented-out code", `// const old = compute();\nconst a = 1;`);

  rule.invalid(
    "reports a comment that repeats the name below it",
    `// Retry count\nconst retryCount = 3;`,
  );

  rule.invalid(
    "reports a comment longer than four lines",
    `
      // One.
      // Two.
      // Three.
      // Four.
      // Five.
      const a = 1;
    `,
  );
});
