# Verify: chat box empty hint on fe1fdff (+ staged change)

I drove these steps in a 1600 x 1000 window. All of them are in proof.webm:
1. Open http://localhost:4392/v/verify-demo and skip the tour.
2. Click the "Ask Claude" tab in the right panel.
3. Click the chat box and press the `a` key.
4. Press Backspace.

| Check | Result | Observed |
| --- | --- | --- |
| AC1: the empty chat box shows "Ask for a change to the video…" | PASS | shots/02-chat-empty.png shows the grey hint. The textarea's placeholder is "Ask for a change to the video…". Its value is "" and `:placeholder-shown` is true. |
| AC2: type a letter and the hint goes away; delete it and the hint comes back | PASS | After `a`: the value is "a" and `:placeholder-shown` is false (shots/03-typed-a.png). After Backspace: the value is "" and `:placeholder-shown` is true (shots/04-deleted.png). |
| AC3: the accessible name stays "Ask Claude" | PASS | The accessibility tree shows `textbox "Ask Claude"`. The aria-label is "Ask Claude". |
| AC4: the hint fits, nothing is cut off, no sideways scroll | PASS | The box is 331 px wide and inside the window (left 1245, top 607). In the box's font the hint is 207 px wide. The page scrollWidth is 1600, the same as the window width. page-check is OK on all 4 shots. |
| Always 1: controls are inside 1600 x 1000 | PASS | page-check is OK on shots 01–04 (56–57 controls, nothing cut off). |
| Always 2: no two form fields share a name | PASS | page-check is OK. The tab and the panel also carry the name "Ask Claude". They are not form fields, and they had that name before the change. |
| Always 3: no page errors | PASS | page-check found no errors on any shot. |
| Always 4: what worked before still works | PASS | Typing and deleting in the chat box work. `vitest run src/Chat.scene.test.ts`: all 5 tests pass. The drive did not change script.json (I compared it with `cmp` to a copy taken before). |
| Always 5: no leftover text | PASS | `grep -rn "Change the video…"` over apps and packages finds nothing. |
| Notes: the Resizer test failed once | PASS (not this change) | The change touches only Chat.ts and its test. There is nothing to check in the app. |

Not driven: sending a message to Claude. It needs a signed-in `claude`, and it is out of scope.

Skill update: I added features/chat-prompt.md (how to open the chat and check the hint) and listed it in features/README.md.

Evidence: proof.webm (6 s), shots/01-editor.png, shots/02-chat-empty.png, shots/03-typed-a.png, shots/04-deleted.png, script.before.json, script.after.json. check-evidence.sh: EVIDENCE OK. page-check gate: PAGES OK.
