# Review, round 1

Scope: `git diff HEAD` (2 files: `apps/web/src/Chat.ts`, `apps/web/src/Chat.scene.test.ts`). There are no new untracked files. The intent comes from `.factory/spec.md`. The change is small, so one reviewer ran: Reviewer A, opus (high). It worked in its own worktree with the patch applied. I reran its key commands myself.

## Acceptance criteria
1. The empty chat box shows "Ask for a change to the video…": **met**. `Chat.ts:893` is the only placeholder of the box. The busy, idle, running, error and undo states all draw the same textarea. The new scene test passes. When the old text is put back in `Chat.ts`, it fails with `its "placeholder" attribute is "Change the video…"` (I reran this).
2. The hint goes when a letter is typed and comes back when it is deleted: **met**. The browser hides and shows a native placeholder by itself. The test types "a" and then clears the box. Making the input handler ignore an empty value makes the test fail, so the clear step is real.
3. The accessible name stays "Ask Claude": **met**. The test finds the box by role and the name "Ask Claude". The reviewer renamed the label and the test failed with "0 elements match".
4. The hint fits at 1600 x 1000: **met**. The inspector can be 340 to 600 px wide (`Resizer.logic.ts:13`). The reviewer drew the real Chat with its CSS in Chromium. At 340 px, busy and not busy: the hint is 236 px wide in a 292 px box, on one line (scrollHeight 24 = clientHeight 24), and the page is 1600 px wide in a 1600 px window.

## Always true
1. The control is inside 1600 x 1000 with nothing cut off: **met** (see criterion 4).
2. No accessible name is shared across areas: **met**. The name did not change.
3. The page throws no error: **met**. The Chromium run and the scene tests showed no error.
4. What worked before still works: **met**. `vp test run --project unit src/Chat.scene.test.ts src/Chat.play.test.ts` gives 2 files and 7 tests passed (I reran this).
5. No leftover text: **met**. Outside node_modules, the old "Change the video" appears only in `apps/server/src/chat/agentBrief.logic.ts:46`. The spec puts that file out of scope: "The text of the agent's brief on the server (`agentBrief.logic.ts`)."

## Kept findings
None.

## Notes
None new.

## Dropped findings
- Reviewer A: 0 findings. It saw that the test cannot check whether the hint is visible, only the value and the attribute. It did not report this as a finding: the browser hides a native placeholder by itself, and the test does prove the clear step. I agree.
