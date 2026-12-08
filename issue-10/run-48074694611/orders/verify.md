# Verify: redo kept after an unsaved edit (round 2) on a4f7382 + change

Driven in the real editor (throwaway library, video `verify-demo`, 1600 x 1000), recorded in `proof.webm` (58 s).
After every step I read `script.json`, the file count of `.history/` (undo steps) and `.redo/` (redo steps), and the Undo and Redo buttons.

Steps:
1. Skip the tour. Set the title to `T1`, then `T2` (Video settings > Title, Tab). hist=2. Undo: title=T1, hist=1, redo=1, Redo lit.
2. Criterion 1: fill "What you say" with 40 words, Tab. Header: `not saved: fix the marked fields`. `script.json` is byte-identical (cmp). hist=1, redo=1. Click h1, then Undo: text back to `This is the first sentence.`, header `saved`, hist=1, redo=1, Redo lit. Redo: title=T2 on screen and on disk, hist=2, redo=0.
3. Criterion 2: Undo (T1, redo=1). Click Claim, End, type `x`, Backspace, Tab, wait 2.5 s. `script.json` byte-identical, hist=1, redo=1, Redo lit. Redo: title=T2, hist=2, redo=0.
4. Criterion 3: Undo (T1, hist=1, redo=1). Set the title to `A different title`. hist=2 (+1), redo=0, Redo grey. Clicking Redo and Control+Shift+z change nothing. Undo then gives T1, and the redo step holds `A different title`, not T2.
5. Nearby journey (feature `edit-and-undo`): rename part 1 to `Renamed in the browser`, Tab: saved, hist=2. Click h1, Control+z: `The problem`. Control+Shift+z: `Renamed in the browser` on disk.

Server checks (criteria 4 and 5). The chat needs a signed-in `claude`, so it cannot be driven in the browser here. I ran `.verify/VerifyR2.test.ts` in a worktree with `.factory/change.patch` applied:
`cd apps/server && pnpm exec vp test run --config ../../vite.config.ts src/editor/VerifyR2.test.ts` -> `Tests 4 passed (4)`:
- a chat stopped after the agent changed the script: title "By the agent", redo=0 (rework item 1)
- a chat turn that changed the script: redo=0, undo=1
- a chat turn that changed nothing: history unchanged, and Redo then gives "Second"
- 52 saves, then an identical save and a rejected save: history stays `{undo:50, redo:0}` (rework item 2)
`src/editor/Editor.test.ts` -> `Tests 14 passed (14)`.

| Check | Result | Observed |
| --- | --- | --- |
| AC1 rejected edit thrown away, Redo still works | PASS | after the rejected save and Undo: redo=1, Redo lit; Redo gives title T2 in script.json (shots 03, 04, 05) |
| AC2 type a letter and delete it, Redo still works | PASS | file byte-identical, hist=1 redo=1, Redo lit; Redo gives T2 (shots 06, 07, 08) |
| AC3 real change clears Redo, Undo count +1 | PASS | hist 1 -> 2, redo 1 -> 0, Redo grey; Redo does nothing; the old T2 step is gone (shots 09, 10, 11) |
| AC4 identical or rejected save keeps redo and undo steps; idle chat keeps redo | PASS | in the browser: counts unchanged after both saves (steps 2, 3). Server test: same at 50 undo steps; an idle chat keeps the history |
| AC5 chat or save that changes the script clears redo | PASS | save: step 4 in the browser. Chat (finished and stopped): server tests, redo=0 |
| Rework 1: Stop after the agent changed the script | PASS | server test: redo=0, title "By the agent" |
| Rework 2: 50-step cap with identical/rejected save | PASS | server test: `{undo:50, redo:0}` after both |
| Rework 3: a test that catches a partial compare | PASS (not re-mutated) | Editor.test.ts has a test that changes scene content; Review's note says the title-only mutation is now caught |
| Note "Criterion 1 on a fresh video: Undo is grey" | Note stands | I drove AC1 with an older saved step, as the note asks. The change is server-only, so a fresh video still has a grey Undo during the bad edit. The owner decides |
| Always 1: controls inside 1600 x 1000 | PASS | page-check OK on all 14 shots |
| Always 2: no shared field names across areas | PASS | page-check OK on all 14 shots |
| Always 3: no page error | PASS | page-check found no errors; `ab errors` is empty |
| Always 4: what worked still works | PASS | edit-and-undo journey (step 5) and the 14 Editor tests pass |
| Always 5: no leftover text in another language/style | PASS | the change adds no visible text |

Not driven in the browser: Ask Claude (needs a signed-in `claude`). The server tests above cover it.

Evidence: proof.webm (58 s), shots/01-start.png ... shots/14-near-key-redo.png, script.after.json, VerifyR2.test.ts. check-evidence: EVIDENCE OK. page-check gate: PAGES OK.

Feature map: features/edit-and-undo.md now has the sub-feature `edit-redo-kept` and the steps to drive it.
