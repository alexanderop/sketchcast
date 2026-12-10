---
name: principle-prove-it-in-the-editor
description: "Apply before you say a change to the editor or the CLI works. Run the real flow in the running app and look at it. Passing tests are not proof."
disable-model-invocation: true
enforced_by: .claude/skills/verify-sketchcast/scripts/page-check.mjs
---

# Prove It in the Editor

Unit and browser tests run in a test page with other fonts, another window size and fakes for the server. A control can pass every test and still be cut off, overlap the header or save nothing. The proof is the real editor, driven the way a user drives it.

**How:** use the `verify-sketchcast` skill: it launches a private copy of the editor and server with a throwaway video library. Click, type and press keys. Check the side effect in the file the server wrote, not only on screen. Take a `page-check.mjs shot` in every state the change adds, such as each language or theme.

**Seen here:** `b0957b8` added `page-check.mjs` because proof screens could look fine while a control was cut off or the page scrolled sideways. Each screenshot is now measured: cut-off controls, sideways scrolling, two fields with one name, and errors the page threw.

**Enforced by:** `page-check.mjs gate` in the factory's Verify station, which fails unless every screenshot passed. In an interactive session it is judgment: run the skill before you say "done".
