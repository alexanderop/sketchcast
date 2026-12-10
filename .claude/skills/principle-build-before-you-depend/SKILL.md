---
name: principle-build-before-you-depend
description: "Apply before you add a package to any package.json. A small version in the repo beats a dependency, unless the dependency does real work the repo should not own."
disable-model-invocation: true
enforced_by: fitness/dependencies.test.ts
---

# Build Before You Depend

A dependency is code nobody here reviewed, updates that break on their own schedule, and install scripts that run on every machine. Write the small thing yourself. Take a dependency for real work: a renderer, a runtime, a test runner.

**How:** before `pnpm add`, write the reason in one sentence. If the reason is "it saves 30 lines", write the 30 lines. If the package stays, its reason goes in `fitness/dependencies.json`.

**Seen here:** every entry of `fitness/dependencies.json` names its job, for example `"shiki": "Highlights code cards."`. The factory's guard job also stops a change that adds an install script or takes a package from outside the npm registry.

**Enforced by:** `fitness/dependencies.test.ts` fails when a package in any `package.json` has no reason in `fitness/dependencies.json`, and when the list names a package that is gone.
