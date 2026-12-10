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
