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
