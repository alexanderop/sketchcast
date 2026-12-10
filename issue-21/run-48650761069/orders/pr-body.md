Closes #21

## Needs your decision

The stations saw these and could not settle them. Read them before you merge.

- **The new tooltip test checks only one block's buttons** (Review). BlocksForm.scene.test.ts:83-93 checks `title` on up #1, down #0 and remove #1 of a 2-block scene, all of them enabled. It never checks the disabled buttons (up #0, down #1). With the mutation `.attr("title", at === 0 ? "Move block down" : "Move block up")` on the up button, `cd apps/web && npx vp test run --project unit src/BlocksForm.scene.test.ts` still prints `Tests 26 passed (26)`. Removing the title, or giving a button the wrong label, does fail the test. The helper sets aria-label and title from one label, so the risk is low. Adding `nth(button("Move block up"), 0)` and `nth(button("Move block down"), 1)` to the test would close the gap.
- **Other icon buttons in the blocks form have no tooltip and do not use iconButton** (Review). "Remove bar" (BlocksForm.ts:377), "Remove move" (:624) and "Remove item" still show only an icon with an aria-label and no title. The spec puts them out of scope ("Any other button or icon in the app"). Send backward / Bring forward (:1109-1124) repeat the same aria-label + title + Icon chain inline instead of calling the new iconButton helper. A follow-up could give all of them the helper.

## Why
In the blocks form, each block's move up, move down and remove buttons show only an icon. A mouse user had to guess what they do. Each button now shows a tooltip with the same words as its accessible name.

## What changed
- One small builder in the blocks form makes these icon buttons. It sets the accessible name and the native `title` tooltip from the same label, so the two cannot drift apart. Each button still adds its own disabled state and click.
- A scene test checks that "Move block up", "Move block down" and "Remove block" each have their name as their tooltip. The test fails when the tooltip is taken out.
- The blocks form file is 4 lines shorter, so its ceiling in `fitness/file-sizes.json` goes down from 1317 to 1313.

## Scope
The change covers the three buttons the spec names and nothing else. The spec puts "Any other button or icon in the app" out of scope. The buttons keep their class, icon, disabled rules and click messages.

## Tradeoffs
The editor has a styled `Tip` widget, but it needs a `tip` field in the component's model and open and close messages. The spec says "The same kind of tooltip other controls in the blocks form already use is enough", and those controls use the native `title`. So this change uses `title` too.

## Blast Radius
The change touches only the header row of each block card in the blocks form. The existing tests still click these buttons by their accessible names, and they pass. `pnpm check` passes, and the stills match.

## Verification

- The verify station drove the change in the real editor and recorded it. Its report is below.
- `pnpm check` passed on the line.
- The review station tried to break the change. Every finding that a run proved was fixed.

## How it was made

Playbook: **feature**

Size: **small** · Three existing buttons in one file (apps/web/src/BlocksForm.ts) need a tooltip. It adds no type, no field and no control, and the design is obvious.

Not run at this size: Plan

Lighter at this size: Build (builds from the spec, with no plan) · Review (one reviewer instead of two)

<details><summary>Spec: what done means</summary>

## Goal
Each block's move up, move down and remove icon buttons in the blocks form show a tooltip with the same text as their accessible name.

## Acceptance criteria
1. In the blocks form, resting the pointer on a block's "Move block up" button shows the tooltip "Move block up".
2. Resting the pointer on a block's "Move block down" button shows the tooltip "Move block down".
3. Resting the pointer on a block's "Remove block" button shows the tooltip "Remove block".
4. The accessible names of the three buttons stay "Move block up", "Move block down" and "Remove block". Their look, their disabled states and what a click does are unchanged.

## Out of scope
- Any other button or icon in the app. Other tooltips stay as they are.
- A custom tooltip design. The same kind of tooltip other controls in the blocks form already use is enough.
- Any change to how the buttons look or work.

</details>

<details><summary>Review: what the adversaries could and could not break</summary>

# Review, round 1

Scope: `git diff HEAD`. It changes `apps/web/src/BlocksForm.ts`, `apps/web/src/BlocksForm.scene.test.ts` and `fitness/file-sizes.json`. There are no new files. Intent: `.factory/spec.md`. This is a small change, so one reviewer ran (Reviewer A, opus, high). It worked in its own worktree with the change applied.

## Acceptance criteria
1. "Move block up" shows the tooltip "Move block up": **met**. Every block (first, middle, last, single, disabled or not) has `title` equal to `aria-label`. Reviewer A checked this with a DOM dump for 1, 2 and 3 blocks, and in real Chromium.
2. "Move block down" shows the tooltip "Move block down": **met**. Same check.
3. "Remove block" shows the tooltip "Remove block": **met**. Same check.
4. Names, look, disabled states and clicks are unchanged: **met**. Reviewer A compared the node trees of HEAD and the change. Without the new `title`, they are equal. Every click gives the same block order before and after. Disabled states are the same. `aria-label` still sets the name.

## Standing criteria
1. The control fits in 1600 x 1000: **met**. No control was added or moved. In Chromium the page does not scroll sideways.
2. No shared accessible names across areas: **met**. `title` does not change the name when `aria-label` is set. These three names appear only in the block card headers, which are rows of one list.
3. No page error: **met**. The Chromium run reported `errors: []`.
4. What worked still works: **met**. `BlocksForm.scene.test.ts` passes 26/26, and I reran it. `fitness/file-sizes.test.ts` passes.
5. No leftover text in another language or style: **met**. The app does not translate its UI. `LANGS` lists code languages. The form's other tooltips also use the native `title` (Send backward / Bring forward), which matches what the spec allows.

## Kept findings
None.

## Notes
- **The new test checks only one block's buttons** (Reviewer A). The test checks `title` on up #1, down #0 and remove #1, all of them enabled. I reran this mutation: `iconButton(h, "Move block up", "up").attr("title", at === 0 ? "Move block down" : "Move block up")`. With it, `cd apps/web && npx vp test run --project unit src/BlocksForm.scene.test.ts` still prints `Tests 26 passed (26)`. Removing the title, or giving a button the wrong label, does fail the test. I kept this as a note and not a problem. To get past the test, the mutation has to add per-block logic that the helper does not have. Each button's single `label` sets both `aria-label` and `title`, so the plain edits fail the test. I would not refuse to merge for this.
- **Other icon buttons in the blocks form still have no tooltip** (Reviewer A). "Remove bar" (`BlocksForm.ts:377`), "Remove move" (`:624`) and "Remove item" have only an `aria-label`. The spec puts them out of scope: "Any other button or icon in the app." Send backward / Bring forward (`:1109-1124`) repeat the aria-label + title + Icon chain inline instead of calling the new `iconButton`.

## Dropped findings
- Reviewer A: 0 dropped. Its two findings became the two notes above.

</details>

<details><summary>Verify report</summary>

# Verify: blocks-tooltip on 7d310bd + change.patch

Driven in the real editor (1600 x 1000), recorded to proof.webm:
1. Closed the tour. Clicked **+ Scene**, then **Before and after**. Scene 3 is a blocks scene with blocks `old, bad, new, good`.
2. Hovered with the pointer: Move block up, Move block down and Remove block of card 2, then the disabled Move block up of card 1 and the disabled Move block down of card 4.
3. Clicked Move block down on card 2, Move block up on card 3, Remove block on card 2, then Undo.
4. Clicked Remove block on the first card three times until one block was left.
After each click I read `$LIBRARY/verify-demo/script.json`.

| Check | Result | Observed |
| --- | --- | --- |
| AC1: hovering "Move block up" shows the tooltip "Move block up" | PASS | Element under the pointer: `aria-label=Move block up title=Move block up`. The same on the disabled button of card 1. The tooltip is the native `title` tooltip, the same kind as the `+ code` chips use. Headless Chrome does not paint native tooltips, so the shots cannot show it. |
| AC2: hovering "Move block down" shows "Move block down" | PASS | Under the pointer: `aria-label=Move block down title=Move block down`. The same on the disabled button of card 4. Shot 02-hover-move-down. |
| AC3: hovering "Remove block" shows "Remove block" | PASS | Under the pointer: `aria-label=Remove block title=Remove block`. Also on the last block, where it is disabled. |
| AC4: names, look, disabled states and clicks unchanged | PASS | Accessibility tree names: "Move block up", "Move block down", "Remove block". Disabled: up on the first card, down on the last card, all three when one block is left. script.json: down on `bad` → `old, new, bad, good`; up → `old, bad, new, good`; remove → `old, new, good`; Undo → `old, bad, new, good`. The diff only adds `title`. Class `icon` and icons are the same. |
| Always 1: controls inside 1600 x 1000, no sideways scroll | PASS | page-check OK on all 5 shots. The buttons sit at x 1484–1586. |
| Always 2: no duplicate field names across areas | PASS | page-check OK on all 5 shots. |
| Always 3: no page errors | PASS | page-check found no page errors in any shot. |
| Always 4: what worked before still works | PASS | Moving, removing and Undo write script.json as before. The rest of the editor drove normally. |
| Always 5: no leftover text in another language or style | PASS | The tooltip text is the same English as the accessible name. The change adds no other text. |
| Review note: the test covers only one block's buttons | PASS (closed in the app) | In the app the disabled buttons (up #0, down #last) also have the right `title`. |

Not verified: the painted look of the native tooltip, because headless Chrome does not draw it.

CLI: not touched by this change.

Evidence: proof.webm (65 s), shots/01-blocks-form.png, 02-hover-move-down.png, 03-moved-down.png, 04-removed.png, 05-last-block.png, script.after.json

</details>

Built, reviewed and verified by the factory line in `.github/factory/factory.yaml`. A person has not read this code yet.
