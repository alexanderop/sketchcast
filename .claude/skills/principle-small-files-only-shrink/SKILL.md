---
name: principle-small-files-only-shrink
description: "Apply when a change makes a source file longer, and above all a file in fitness/file-sizes.json. New files stay under 500 lines. A file that is already larger may only get smaller."
disable-model-invocation: true
enforced_by: fitness/file-sizes.test.ts
---

# Small Files Only Shrink

A file you cannot read in one sitting hides the bug you are looking for. New code goes into a file with one job. A file that is already too long is never the place for the next feature: split off the part you change first.

**How:** when a change would push a file past its limit, move one cohesive part out first, the way the editor splits a component into `X.ts`, `X.logic.ts`, `X.def.ts` and `X.css`. Then make the change in the smaller file.

**Seen here:** `fitness/file-sizes.json` holds the files that were past the limit when the check came in, such as `apps/web/src/Monitor.ts` at 2267 lines. Each number is a ceiling that only goes down.

**Enforced by:** `fitness/file-sizes.test.ts` fails when a file grows past 500 lines or past its number in `fitness/file-sizes.json`, and when a file shrank and its number was not lowered with it.
