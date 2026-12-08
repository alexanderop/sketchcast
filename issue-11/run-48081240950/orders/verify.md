# Verify: shared sentence helpers (refactoring), round 2, on c3049c6 + staged change

This is a refactoring. Nothing a user sees should change. I drove the journeys that run through the changed code: the scene form's word counter and say field (`inspector-fields`, `outline-scenes`), the timeline lengths, the teleprompter, and `pnpm video … check` (`cli-check-and-stills`). To check "same as before", I ran the unchanged code (HEAD, in a separate git worktree on ports 4491/4492) against the same throwaway library and compared the results.

Driven (recorded in proof.webm, 98 s, two recordings joined; see the note at the end):
1. Open `verify-demo`. Click scene 1's sentence text to select it.
2. Type `  Signals   track who reads them ` into **What you say** and press Tab.
3. Type an 11-word claim into **Claim** and press Tab. Then type `Fixed claim.` and press Tab.
4. **+ Scene** → **Diagram Hand-drawn, built in steps**.
5. Open `showcase` from the address bar and look at the timeline.
6. Reopen the browser with a fake microphone. Open `showcase`, click **Record** on part 1, press Space, and watch it count in and follow.

## Acceptance criteria (the journeys)

| Check | Result | Observed |
| --- | --- | --- |
| Scene form word counter is the same as before (plan: "Verify must check" 1) | PASS | Label reads `What you say 5 / 26 words` for `  Signals   track who reads them `. HEAD uses the same rule (trim, split, drop empty), so it also gives 5. `script.json` scene 0 has `"say":"  Signals   track who reads them "`. Shot 02. |
| Claim limit still counts words | PASS | Shows `11 / 8 words`, `The statement has 11 words. Use at most 8.` and `not saved: fix the marked fields`. The file kept `One claim.`. After the fix the file has `"text":"Fixed claim."`. Shot 03. |
| A diagram/sketch scene shows per-step says and no scene-level say (plan: "Verify must check" 1) | PASS | The new scene's type in the file is `sketch`, with `steps[0].say`. The inspector has `Step 1 says` and no `What you say` textbox. Shot 04. |
| Timeline shows the same scene lengths as `main` for showcase (plan: "Verify must check" 2) | PASS | Scene columns, sentence clips and the total `00:45:10` are byte-identical between this change and HEAD at 1600x1000 (`compare/tl-base.json` = `tl-new.json` = `tl-drive.json`). Also identical for `effect-ui` (06:09:26, a mix of code, shot, clip, sketch and statement scenes) and for `webmcp` (01:38:17). Shot 05. |
| Teleprompter opens and counts in with no page error (plan: "Verify must check" 2) | PASS | **Record** on part 1 opens it and the mic level moves. Space shows a big `3`, then `REC 6.6 s / about 9 s` with the first sentence lit. 9 = round((7+6+6)/2.7 + 3×0.5), the same as HEAD. The page's error and unhandledrejection log stayed `[]`. Shots 06–11. |
| `pnpm video <name> check` prints the same messages and advice as before | PASS | Output and exit code are identical to HEAD for `showcase`, `effect-ui`, `webmcp` and `bla` (real `videos/`, read only), and for `verify-demo` and `verify-broken` in the throwaway library. `verify-broken` prints `Scene 1 (statement): the statement has 11 words. Use at most 8.` and exits 1. `showcase` prints `Script ok: 5 parts, 8 scenes, 13 sentences.` and 7 advice lines. Files in `compare/`. |
| `pnpm video schema` | PASS | Exit 0. `schema.txt` was written. |
| Round-2 rework: the teleprompter floor is pinned by a test | PASS | In a separate worktree with the change applied, `Teleprompter.story.test.ts` gives 39 passed. With `draftSeconds` put back to `line.say.split(/\s+/).length / 2.7`, it gives `1 failed \| 38 passed` and `AssertionError: expected 0.37037037037037035 to equal 1.2`. |

## Source checks (not driven)

- Criterion 1: the non-test `split(/\s+/)` calls left in `apps/` and `packages/` are the shared one in `sentence.ts`, plus uses that make a title, folder name or search query, wrap or normalize text, or cut to N words (Editor.logic, Layers.logic, VideoSettings, App.logic, thumbnail, reference `queryOf`, align `normalize`, diagrams `wrap`, shift `wordsOf`). None of them counts the words of a spoken sentence.
- Criterion 2: `2.7` and `1.2`, as the pace and the floor, appear once each, in `packages/core/src/sentence.ts`.
- Criterion 3: core (`rules`, `advice`, `speech`) and the web scene form read the shared list. Five web places still decide by the draft's `steps` field (`scenes.ts sentencesOf`, `Palette.logic`, `Editor.inspector`, `Editor.audition`, `Place.logic`). This is already an owner note from the Plan station.
- Criterion 5: `sentence.test.ts` covers empty text, extra spaces, normal text, the floor, the 2.7 pace and the stepped list.

## Always true

| Check | Result | Observed |
| --- | --- | --- |
| 1. Controls inside 1600x1000, no sideways scroll | PASS | page-check was OK on all 11 shots. The change adds or moves no control. |
| 2. No two fields in different areas share a name | PASS | page-check was OK on all shots. |
| 3. The page throws no error | PASS | page-check found none. The error listener in the teleprompter drive stayed `[]`. web.log has 0 lines with "error". |
| 4. What worked before still works | PASS | Edit saves, the limit refusal, add scene, the timeline, the teleprompter and CLI check all behave as the feature map says and as HEAD does. |
| 5. No text left in another language or style | PASS | The change shows no new text. |

Not verified, as the skill says: AI voice, Whisper, Claude actions, Render and Export.

Evidence: proof.webm (98 s), shots/01-start … 11-closed, script.after.json, schema.txt, and compare/ (HEAD vs change: CLI outputs and timeline dumps). check-evidence.sh: EVIDENCE OK. page-check gate: PAGES OK.

How the recording was made: the first part (steps 1–5, 68 s) ran in the normal session. Headless Chrome has no microphone, so the teleprompter only said "The browser could not open a microphone". I stopped that recording and reopened the same session with `--args "--use-fake-ui-for-media-stream,--use-fake-device-for-media-stream"`. Then I recorded step 6 (30 s) and joined the two parts with ffmpeg.

Skill updates: I added `features/teleprompter.md` (how to drive it with a fake microphone) and listed it in the README. In `inspector-fields.md`, scene 1 is now selected by clicking its sentence text: a substring match on the card's name can land on the nested **Copy scene** button. I also noted there that the video menu lists only videos that existed when the server started.
