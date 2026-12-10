Closes #19

## Needs your decision

The stations saw these and could not settle them. Read them before you merge.

- **"Notes panel" read as the notices panel** (Intake). The request says "notes panel". The code has no such panel. The only × button named "Close" on a per-item panel is in apps/web/src/Notices.ts (the notices panel), so the spec targets that one.

## Why
A screen reader called the × button on each notice just "Close", which does not say what it closes. The fix changes the button's accessible name to "Close note". It does not change how the button looks.

## What changed
- The × button on each notice now has the aria-label "Close note". The icon stays hidden from screen readers, so this label is still the only thing that names the button.
- The notices scene test now clicks the button by the name "Close note", so it checks that the notice still closes. It also checks that no button in the panel is named just "Close".

## Scope
This change covers only the close button of a notice in the notices panel. The spec puts every other button out of scope: "Any other button or label in the app, including the text "Close" button in the editor." So the editor's text "Close" button keeps its name.

## Blast Radius
Only the accessible name changed. The class, icon, size, place and click handler are the same, so the look and the closing behavior stay as they were. No other test, script or skill finds this button by the name "Close".

This was a two-line change, so I wrote it myself and did not hand it to a delegate. I followed TDD: I wrote the new test first, and it failed because a button named "Close" was still there. After the fix it passed, and `pnpm check` passed in full. The change adds no comments.

## Verification

- The verify station drove the change in the real editor and recorded it. Its report is below.
- `pnpm check` passed on the line.
- The review station tried to break the change. Every finding that a run proved was fixed.

## How it was made

Playbook: **bug-fix**

Size: **small** · It changes one accessible-name text on one existing button in one package, with no new control, type or saved field.

Lighter at this size: Review (one reviewer instead of two)

<details><summary>Spec: what done means</summary>

## Goal
The × button on each notice in the notices panel has the accessible name "Close note" instead of "Close".

## Acceptance criteria
1. When a notice is shown in the notices panel, its × button has the accessible name "Close note". A screen reader or a role query for a button named "Close note" finds it. One such button exists per notice.
2. No button in the notices panel is named only "Close" any more.
3. Clicking the × button still removes that notice, as before.
4. The button looks the same as before: same icon, size and place. No visible text is added.

## Out of scope
- Any other button or label in the app, including the text "Close" button in the editor.
- Any change to how the notices panel looks or behaves.

</details>

<details><summary>Reproduction: the bug in the real app</summary>

# Reproduction: notice × button is named "Close"

## Steps
1. `.claude/skills/verify-sketchcast/scripts/launch.sh`. Then `. .verify/run/instance.env; ab() { agent-browser --session "$SESSION" "$@"; }`
2. `ab find role button click --name Skip --exact` to close the welcome tour.
3. Make a notice appear. Start a job that fails on the CI machine: `ab find role button click --name "AI voice, 0 of 2 sentences have a voice, next step"`, then `ab wait 3000`. The voice model and `uv` are missing, so a failed notice "The AI voice failed / spawnSync uv ENOENT" appears in the region "Notifications (F8)".
4. `ab snapshot -i`. The region holds `button "Close"`.
5. `ab eval` over `[aria-label="Notifications (F8)"] button` gives `[{label:"Close", class:"close", text:""}]`. It is one button, for the one notice.
6. `ab find role button click --name Close --exact` removes the notice. After that, the region holds 0 notices (`role=alert`/`role=status`). Closing works today, so criterion 3 is a check that nothing breaks.
7. `.claude/skills/verify-sketchcast/scripts/cleanup.sh`.

Screenshot: `.verify/shots/01-notice-close-named-close.png` (page-check OK, 57 controls at 1600x1000).

## What happens
The × button of each notice has the accessible name "Close". It does not say what it closes. A role query for a button named "Close note" finds nothing.

## What should happen
The button's accessible name is "Close note", with one such button per notice. No button in the notices panel is named only "Close". The look does not change: same icon, no visible text. Clicking the button still removes its notice.

## Where it goes wrong
`apps/web/src/Notices.ts:263`: `.attrs({ type: "button", "aria-label": "Close" })` on the `.close` button. The icon is an `aria-hidden` SVG (lines 270-276), so the aria-label alone sets the name. Tests or cases may assert the old name. Search `apps/web/src` for `"Close"` near Notices tests (for example `Notices.cases.ts` and the Notices tests) when you change it.

## How to trigger a notice for the next station
The AI voice job fails at once on a machine without `uv`, and the failed notice stays until it is closed. That makes it a reliable way to show a notice. A done notice would leave after a while by itself.

</details>

<details><summary>Review: what the adversaries could and could not break</summary>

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

</details>

<details><summary>Verify report</summary>

# Verify: notice close button named "Close note" on dbe9be5 (+ change.patch)

Driven (one recording, `proof.webm`, 40.5 s), in the real editor at 1600 x 1000:
1. Skip the welcome tour.
2. Click **AI voice** in the header. The job fails at once (no `uv` on CI), and a notice "The AI voice failed / spawnSync uv ENOENT" shows in the region "Notifications (F8)".
3. Read the accessibility tree and the DOM of the region. Run a role query for a button named "Close".
4. Click the button named "Close note". The notice goes away.
5. Click **AI voice** twice more. Two notices show. Close them one at a time.
6. Nearby journey (edit-and-undo): rename part 1, Undo, Redo, and read `script.json` after each step.

## Acceptance criteria

| Check | Result | Observed |
| --- | --- | --- |
| 1. The × button of a notice is named "Close note", one per notice | PASS | `ab snapshot -i`: region "Notifications (F8)" holds `button "Close note"`. DOM: `[{label:"Close note", class:"close", text:""}]`. With 2 notices: 2 `role=alert` and 2 buttons named "Close note". `ab find role button --name "Close note" --exact` clicks it. |
| 2. No button in the notices panel is named only "Close" | PASS | `ab find role button --name Close --exact` fails: "none match name Close". The region's only buttons are "Close note". |
| 3. Clicking the × button still removes that notice | PASS | 1 notice → click → 0 alerts, 0 buttons. 2 notices → click the first → 1 alert, 1 button → click → 0. |
| 4. The button looks the same: same icon, size, place, no visible text | PASS | The diff changes only the `aria-label` string; no CSS selects on it (grep). In the browser the button is 20 x 20 at the right of the notice, with the × SVG icon and empty text (shots/02-notice-shown.png). |

## Repro steps (`.factory/repro.md`)

| Check | Result | Observed |
| --- | --- | --- |
| Repro step 4: the region held `button "Close"` | PASS (fixed) | It now holds `button "Close note"`. |
| Repro step 5: `[aria-label="Notifications (F8)"] button` | PASS | `[{label:"Close note", class:"close", text:""}]`, one button for one notice. |
| Repro step 6: closing removes the notice | PASS | 0 `role=alert`/`role=status` after the click. |

## Always true

| Check | Result | Observed |
| --- | --- | --- |
| A. Controls fit in 1600 x 1000, no sideways scroll | PASS | page-check OK on all 8 shots (56 to 58 controls). |
| B. No two fields in different areas share a name | PASS | page-check OK on all shots. Two "Close note" buttons are rows of one list. |
| C. The page throws no error | PASS | page-check found no page error on any shot. No errors in web.log. |
| D. What worked before still works | PASS | Edit-and-undo: `script.json` part 1 name went The problem → Renamed in the browser → The problem (Undo) → Renamed in the browser (Redo). `script.after.json` holds the redone name. `vitest run src/Notices.scene.test.ts`: 6 passed. |
| E. No text left in another language or style | PASS | The change adds no visible text. The name is English, like the rest of the editor. |

## Notes

- `.factory/notes.md` / plan: no "Verify must check:" lines (the plan is empty). The one note (notes panel read as notices panel) is a scope reading; the driven panel is the one in the spec.
- Not verified: the AI voice itself (needs `uv` and the voice model). It is used here only to make a notice appear.

Evidence: proof.webm (40.5 s), shots/01-before-notice.png, 02-notice-shown.png, 03-notice-closed.png, 04-two-notices.png, 05-one-closed.png, 06-renamed.png, 07-undone.png, 08-redone.png, script.after.json

</details>

Built, reviewed and verified by the factory line in `.github/factory/factory.yaml`. A person has not read this code yet.
