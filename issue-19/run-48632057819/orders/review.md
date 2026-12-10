# Review, round 1

Scope: `git diff HEAD` (the same as `.factory/change.patch`). Two files: `apps/web/src/Notices.ts:263` (aria-label "Close" → "Close note") and `apps/web/src/Notices.scene.test.ts` (the test now checks that no "Close" button exists, then clicks "Close note" and expects `Dismissed`).
Reviewer: one reviewer on opus (high), because the change is small. It worked in its own worktree with the patch applied. I removed the worktree afterwards.

## Acceptance criteria
1. The × button has the name "Close note", one per notice. **Met.** The reviewer ran a scratch scene test with three notices: `role("button",{name:"Close note"})` had count 3. With no notices there was no such button.
2. No button in the notices panel is named only "Close". **Met.** `{name:"Close"}` and `{name:/^Close$/i}` were absent with three notices. `HtmlLocator.role` matches names exactly after it collapses whitespace, so `toBeAbsent()` is a real exact check.
3. Clicking the × still removes the notice. **Met.** The click emits `Dismissed({id})`. `Editor.view.ts:305` maps it to `DismissedNotice`, and `Editor.work.ts:109` removes the notice. `src/Editor.work.story` passed 55 tests.
4. The look is the same. **Met** (by reading). Only the aria-label string changed. The SVG stays `aria-hidden`, no text child was added, and no CSS selects on this aria-label.

## Standing criteria
1. Inside 1600 x 1000: **met**. No control was added or moved.
2. No shared accessible name across areas: **met**. "Close note" appears only at `Notices.ts:263`. The repeats are rows of one list. The editor's text "Close" button is a different name.
3. No page error: **met**. The Notices tests passed (4 files, 20 tests). Only a string changed.
4. What worked still works: **met**. No test, script, skill or doc found this button by "Close".
5. No leftover text in another language or style: **met**. The app has no i18n. The other notice text is plain English.

## Bug-fix checks
- Root cause: the label is fixed where `.factory/repro.md` puts the cause (`Notices.ts:263`), not hidden somewhere else.
- A test fails without the fix: confirmed by my own run. With the aria-label set back to "Close", `pnpm exec vp test run --project unit src/Notices` gave `FAIL src/Notices.scene.test.ts > Notices > closes a note from its button`, `Tests 1 failed | 19 passed (20)`. With the change it gave `20 passed`.
- The diff changes no more than the bug needs.

## Kept findings
None.

## Notes
None new.

## Dropped findings
Reviewer A (opus): 0 findings. It reported one observation: the committed test uses a single notice, so it does not show "one per notice" on its own. I did not keep it. The label is a constant on each row, the reviewer's three-notice run shows the behaviour holds, and no mutation of the new code got past the tests. Its mutation runs: "Close", "Close notes", "close note" and "Dismiss" each failed the test. Only whitespace variants passed, and browsers normalise those to the same accessible name.
