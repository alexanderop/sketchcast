Closes #23

## Needs your decision

The stations saw these and could not settle them. Read them before you merge.

- **`pnpm check` failed once and passed on the second run** (Checks). A flaky test, not this change:

     × follows a drag, and remembers the size once it ends 15060ms
 FAIL   browser (chromium)  src/Resizer.browser.test.ts > Resizer > follows a drag, and remembers the size once it ends

The end of the output:
The component holds "/v/vapor" but the Router is at "/". Initialize the root with Router.props or Router.currentRoute.
stderr | src/Shortcuts.browser.test.ts > Shortcuts in Chromium > opens from the ? button, and Escape closes it and puts the focus back on the button
[Error: ResizeObserver loop completed with undelivered notifications.]
10:52:04 PM [vite] http proxy error: /media/showcase/file/shots/release.png
Error: connect ECONNREFUSED 127.0.0.1:4184
    at TCPConnectWrap.afterConnect [as oncomplete] (node:net:2083:16)
stderr | src/Shortcuts.browser.test.ts > Shortcuts in Chromium > sits in the top layer below the button, inside the window
[Error: ResizeObserver loop completed with undelivered notifications.]
stderr | src/Shortcuts.browser.test.ts > Shortcuts in Chromium > opens at its top with the focus in the filter, which narrows the list
[Error: ResizeObserver loop completed with undelivered notifications.]
stderr | src/Shortcuts.browser.test.ts > Shortcuts in Chromium > closes, then asks for the tour
[Error: ResizeObserver loop completed with undelivered notifications.]
stderr | src/VideoSettings.browser.test.ts > VideoSettings in Chromium > asks to open from the gear, asks to close on Escape, and puts the focus back on the gear
[Error: ResizeObserver loop completed with undelivered notifications.]

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL   browser (chromium)  src/Resizer.browser.test.ts > Resizer > follows a drag, and remembers the size once it ends
Error: expect(element).toHaveAttribute("aria-valuenow", "441") // element.getAttribute("aria-valuenow") === "441"

Expected the element to have attribute:
  aria-valuenow="441"
Received:
  aria-valuenow="300"
 ❯ src/Resizer.browser.test.ts:147:32
    145|     // The press lands 4px into the edge, which starts 5px before the …
    146|     const size = SCENE_LIST.initial + 101;
    147|     await expect.element(list).toHaveAttribute("aria-valuenow", String…
       |                                ^
    148|     expect(widthOf("Scene list")).toBe(size);
    149|     await expect.element(list).not.toHaveClass("dragging");

Caused by: Error: Matcher did not succeed in time.

Trace:
  step             locator                                                     start  duration  location
  dragAndDrop      getByRole('separator', { name: 'Resize the scene list' })   +10ms     213ms  src/Resizer.browser.test.ts:141:21
  toHaveAttribute  getByRole('separator', { name: 'Resize the scene list' })  +223ms   14679ms  src/Resizer.browser.test.ts:147:18

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯

## Why
The empty chat box showed the hint "Change the video…". It read like a command, not like a place to type. The hint now reads "Ask for a change to the video…".

## What changed
- The chat box's placeholder in the editor's chat panel has the new text.
- A scene test checks the hint on the empty box, types a letter, deletes it, and checks the hint again. It finds the box by its accessible name "Ask Claude", so it also shows that the name did not change.

## Scope
Only the hint text changes. The accessible name stays "Ask Claude". As the spec says, the server's agent brief, other chat text and other languages are out of scope.

Layout: in the real editor at 1600 x 1000, the hint is 207 px wide inside a 331 px box. It fits on one line, and the page check found no cut-off control and no sideways scroll.

## Blast Radius
One string in the chat panel. Nothing reads the placeholder, so no other code or saved file is affected.

## Verification

- The verify station drove the change in the real editor and recorded it. Its report is below.
- `pnpm check` passed on the line.
- The review station tried to break the change. Every finding that a run proved was fixed.

## How it was made

Playbook: **feature**

Size: **small** · Only one placeholder string in apps/web/src/Chat.ts changes, with no new type, field or control.

Not run at this size: Plan

Lighter at this size: Build (builds from the spec, with no plan) · Review (one reviewer instead of two)

<details><summary>Spec: what done means</summary>

## Goal
The empty chat box in the editor shows the hint "Ask for a change to the video…" instead of "Change the video…".

## Acceptance criteria
1. Open a video in the editor and open the chat. While the chat box is empty, its grey hint reads "Ask for a change to the video…".
2. Type a letter in the chat box: the hint is gone. Delete the letter: the hint is back.
3. The chat box's accessible name stays "Ask Claude".
4. The hint fits inside the chat box at 1600 x 1000 with no cut-off and no sideways scroll.

## Out of scope
- Any other text, control or behavior of the chat box or the chat.
- The text of the agent's brief on the server (`agentBrief.logic.ts`).
- Other languages: the hint is a single hard-coded string and the editor has no translation of it.

</details>

<details><summary>Review: what the adversaries could and could not break</summary>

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

</details>

<details><summary>Verify report</summary>

# Verify: chat box empty hint on fe1fdff (+ staged change)

Driven, at 1600 x 1000, recorded in proof.webm:
1. Open http://localhost:4392/v/verify-demo, skip the tour.
2. Click the tab "Ask Claude" in the right panel.
3. Click the chat box and press the key `a`.
4. Press Backspace.

| Check | Result | Observed |
| --- | --- | --- |
| AC1: empty chat box shows "Ask for a change to the video…" | PASS | shots/02-chat-empty.png shows the grey hint. The textarea's placeholder is "Ask for a change to the video…", its value is "" and `:placeholder-shown` is true. |
| AC2: type a letter, hint gone; delete it, hint back | PASS | After `a`: value "a", `:placeholder-shown` false (shots/03-typed-a.png). After Backspace: value "", `:placeholder-shown` true (shots/04-deleted.png). |
| AC3: accessible name stays "Ask Claude" | PASS | The accessibility tree shows `textbox "Ask Claude"`; aria-label is "Ask Claude". |
| AC4: hint fits, no cut-off, no sideways scroll | PASS | Box 331 px wide inside the window (left 1245, top 607); hint text measures 207 px in the box's font. Page scrollWidth 1600 = window width. page-check OK on all 4 shots. |
| Always 1: controls inside 1600 x 1000 | PASS | page-check OK on 01–04 (56–57 controls, nothing cut off). |
| Always 2: no two form fields share a name | PASS | page-check OK. The only other "Ask Claude" is the tab and the panel, not form fields, as before the change. |
| Always 3: no page errors | PASS | page-check found no errors on any shot. |
| Always 4: what worked still works | PASS | Typing and deleting in the chat box work. `vitest run src/Chat.scene.test.ts`: 5 of 5 tests pass. script.json is unchanged by the drive (cmp with the copy taken before). |
| Always 5: no leftover text | PASS | `grep -rn "Change the video…"` over apps and packages finds nothing. |
| Notes: Resizer test flaked once | PASS (not this change) | The change touches only Chat.ts and its test. Nothing to verify in the app. |

Not driven: sending a message to Claude. It needs a signed-in `claude` and is out of scope.

Evidence: proof.webm (6 s), shots/01-editor.png, shots/02-chat-empty.png, shots/03-typed-a.png, shots/04-deleted.png, script.before.json, script.after.json

</details>

Built, reviewed and verified by the factory line in `.github/factory/factory.yaml`. A person has not read this code yet.
