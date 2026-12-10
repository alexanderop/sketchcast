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

check-evidence.sh: EVIDENCE OK. page-check.mjs gate: PAGES OK. Added features/blocks-form.md and linked it from features/README.md.
