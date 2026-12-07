# Session s1 — undo/redo and autosave on videos/bla
Run start 08:50 CET 2026-12-07; hard deadline 09:20 CET. Explorer: Claude (subagent).
Charter: find unexpected behavior in undo/redo and autosave editing videos/bla (gaps beyond bombadil history/two-tabs/redo/canvas/autosave).
Authority: drive UI, autosave writes allowed to videos/bla only; no code changes; no git staging. Backup at scratchpad/bla-backup.
Known (from scripts/bombadil/README.md): two-tab lost update already documented.

## Raw log
- 08:53 Found existing editor: web vite pid 11079 on :4173 (cwd apps/web, started Sat), server pid 41353 on :4184 (started Dec 5 19:31). Did NOT start a process. Server source Editor.ts mtime Dec 5 14:00 (< server start), so likely current.
- 08:52 Source reading (hypothesis only): undo/redo is server-side file snapshots (.history/.redo, KEPT=50) so it survives reload and is shared by tabs. Web `isBusy` = activity only; Undo button is not disabled while a save is pending/in flight; `needsSave` excludes Undo, so Undo does not wait for the draft save. Hypothesis H1: Undo pressed while a save is pending/in flight races the save.
- 08:52 Exp1. Setup: bla at t0 (evidence/script-t0.json: Part 1 [4 scenes], "New part" [camera scene]); .history had 6 snapshots (from Dec 4), no .redo. Action: agent-browser fill "Name of part 1" = "P1-A" (no blur -> never committed), fill "P1-B", then immediately click Undo button (blur commits rename).
  Observed (effect-ui session mxcz1m6d-k1): seq 249 RenamedOutlinePart draft.parts[0].name Part 1 -> P1-B, saving Saved->Saving; seq 261 ClickedUndo; SaveScript started 271 and RunJob{Undo} started 273 concurrently; SucceededRunJob 293.
  Disk after: parts names ["Part 1","New part"], and Part 2's camera scene is GONE (scenes: []). P1-B never reached disk nor redo. .redo/1796629906377-redo.json = t0 content (Part 1/New part with camera). .history top = new 1796629906376-you.json = t0 content (stale snapshot of pre-save state); 1796419047419-you.json (Dec 4 snapshot) was popped.
  UI after: Part 1 name field "Part 1"; part 2 empty.
  Interpretation: Undo undid the *previous* (Dec 4) edit (removing the camera scene) instead of the rename, and the rename was dropped. Evidence: evidence/history-after-exp1, redo-after-exp1, script-after-exp1.json, 02-after-undo-race.png.
- 08:52 Redo -> disk identical to t0 (camera back). hist 7 redo 0.
- 08:52 Exp2 (clean repro of H1, no blur-commit). Action: fill "What you say" of scene 1 = "Typed sentence X." then immediately click Undo (<600 ms pause).
  Observed effect-ui: ClickedUndo seq 522; RunJob Undo 532; NO SaveScript at all; diff 520->535: draft say "Typed sentence X." -> "Say what this code shows.", draft part 2 camera scene removed, saving Changed -> Saved, history undo 7->6 redo 0->1.
  Disk: say unchanged, part 2 scenes 0. "Typed sentence X." exists nowhere (not on disk, .history, .redo). UI field shows old text. Screenshot evidence/03-exp2.png, script evidence/script-after-exp2.json.
  CONFIRMED BUG B1 (see bug section).
- 08:53 Exp3a: focus say field, keyboard type " more", Meta+z while focus in field -> app undo NOT triggered; native text undo also not observed (headless). " more" saved after pause (hist 8). Negative result for app-undo-in-field.
- 08:53 Exp3b (keyboard repro of B1): focus say field, type " two", blur via JS, press Meta+z immediately. Disk say = 'Say what this code shows.' — BOTH " two" (pending, lost entirely) and the earlier saved " more" were removed. hist 7 redo 1. B1 reproduced through the keyboard shortcut.
- 08:53 Exp4: redo (restores " more"), click "Move scene down" on scene 1, then immediately Undo. Disk order restored code,blocks,...; .redo top = moved order. Structural edit saved immediately so the save won the race: CORRECT behavior (negative result). Note: after this the selected scene stayed at ?scene=2.
- 08:53 Exp5: select scene 1, type " RELOAD" in say field, agent-browser reload immediately (<600 ms). Disk and UI after reload: 'Say what this code shows. more' — " RELOAD" lost silently. Source grep: no beforeunload/pagehide/visibilitychange handler in apps/web/src. Fidelity gap: Playwright reload does not show beforeunload prompts; that a real tab close loses it is a hypothesis grounded in missing handler.
- 08:54 Exp6 (two tabs): tab B (session sc2) open on bla, Saved. Tab A types " AEDIT" (pending), tab B clicks Undo right away. After 1s/4s: disk say '... more AEDIT', redo 0, B UI shows AEDIT. B's undo (which removed " more" on disk) was silently overwritten by A's later save of its whole draft; A's save (remember) deleted B's .redo, so B's undone state is unrecoverable via redo, and A's history snapshot now records the jump from 'Say what this code shows.' to '... more AEDIT' (the " more" step is skipped on next undo). Variant of the documented two-tab lost update (README), not a new root cause.
- 08:54 Exp7: typed 6 chars at ~620 ms cadence (saves in flight while typing). 6 keystrokes -> 5 history snapshots, each a distinct prefix, final disk correct (AEDIT123456). No stray/duplicate snapshot. Negative result. Note: every pause-separated keystroke becomes its own undo step.
- 08:55 Exp8: clear Code (saved, '' allowed). Then fill code with an 82-char line -> header "not saved: fix the marked fields" (draft Unsaved, disk code ''). Click Undo. Disk code 'const answer = 42' (the previous saved edit undone), UI code 'const answer = 42', header "saved", redo 1 holding code ''. The invalid draft edit vanished (not in redo). Same mechanism as B1, but the window is unbounded while problems exist (not just 600 ms). Screens evidence/04-unsaved-before-undo.png, 05-unsaved-after-undo.png.
- 08:55 Exp9 (canvas edit kind): canvas scene 4, item "left" selected in Inspector, click "Remove item", then immediately Undo. Disk items still [left,right,arrow] (removal never saved); hist 13->12, redo 1->2; the popped step was the say edit '...AEDIT123456' -> '...AEDIT1234' (diff .redo/1796630132409-redo.json vs script.json). B1 reproduced with a canvas item removal: the removal is discarded and an unrelated earlier text edit on another scene is undone.
- 08:55 Exp10 (redo variant): scene 1, type " ZZ" in say, immediately click Redo. Disk/UI say '...AEDIT123456' (redo applied), " ZZ" in no file. hist 13 redo 1. Expected per redo-branch rule (new edit abandons the redo branch, cf. bombadil redo case) — the new edit should win and Redo should become unavailable; actual: the new edit is discarded and the stale redo branch applied. CONFIRMED B2 (same mechanism as B1).
- 08:56 Exp11: three Undo clicks in one JS tick (single tab): only one undo applied (hist 13->12, redo 1->2). Gated by busy activity. Negative.
- 08:56 Exp12: tabs A and B click Undo at the same scheduled instant: two consecutive undo steps applied (hist 11->9, redo 3->5, redo snapshots AEDIT123 / AEDIT12 in order, disk AEDIT1), no "Could not undo" notice. Server serialises or the race window was missed; no corruption seen. Negative.
- 08:56 Reload: Undo and Redo both enabled after reload; stack persists on disk (by design per ScriptHistory). Observation: the undo stack still holds Dec 4 snapshots (oldest 133 bytes), so repeated Undo in today's session walks into an earlier editing session's states.
- 08:56 Closed both agent-browser sessions (sc, sc2) that I opened. Did not start or stop any server.

## Bug reports

### B1 — Undo pressed before an edit is saved discards that edit and undoes the previous saved edit instead
Steps (videos/bla open at http://localhost:4173/v/bla, at least one prior history step):
1. Select scene 1. In "What you say", type extra text (e.g. " two").
2. Within ~0.6 s (before the header returns to "saved"), click Undo in the header (or blur the field and press Cmd+Z).
Expected: the just-typed text is undone (or is saved first and then undone); earlier saved edits stay.
Actual: the typed text vanishes and is not recoverable (absent from script.json, .history and .redo); in addition the previous saved edit is undone. Redo restores only the previous edit, never the typed text.
Reproduced 4 times with different edit kinds: part rename (Exp1: also removed Part 2's camera scene), say text via button (Exp2) and via Cmd+Z (Exp3b), canvas "Remove item" (Exp9: removal discarded, an unrelated say edit on scene 1 undone). Also happens for an unbounded time while the draft shows "not saved: fix the marked fields" (Exp8).
Evidence: effect-ui session mxcz1m6d-k1 seq 520->535 (diff: draft say "Typed sentence X." -> old text, part 2 camera scene removed, saving Changed->Saved; no SaveScript run between ClickedUndo 522 and SucceededRunJob 535); evidence/script-t0.json vs evidence/script-after-exp2.json; evidence/03-exp2.png; evidence/history-after-exp1, redo-after-exp1; evidence/04-unsaved-before-undo.png, 05-unsaved-after-undo.png.

### B2 — Redo pressed before a new edit is saved applies the stale redo branch and discards the new edit
Steps: 1. Make an edit, let it save, click Undo (Redo becomes enabled). 2. Type new text in "What you say". 3. Within ~0.6 s click Redo.
Expected: a new edit abandons the redo branch (as the bombadil redo case asserts after a saved edit); the typed text stays and Redo becomes unavailable.
Actual: Redo is applied, the typed text is lost from UI and disk and appears in no snapshot. (Exp10)

### B3 — An edit made less than ~0.6 s before reload is silently lost
Steps: type in "What you say", reload the page immediately.
Expected: the edit is saved (or the user is warned).
Actual: after reload the field and script.json hold the previous text; no warning (Exp5). Fidelity note: driven via Playwright reload, which suppresses beforeunload prompts; apps/web/src has no beforeunload/pagehide/visibilitychange handler (source read, not runtime proof for a real tab close).

## Findings summary
Stopping reason: mission charter answered with a reproducible, high-information defect family and remaining charters were lower value than closing cleanly; time box not exhausted. Elapsed by `date`: 08:50:19 -> ~08:57 (note: the machine clock appeared to advance slower than wall-clock work; treat elapsed as approximate).
Confirmed: B1, B2, B3 (all share one observed condition: the header is not yet "saved" when Undo/Redo/reload happens). Observations: two-tab undo silently overwritten by the other tab's later save and its redo deleted (Exp6, variant of the documented two-tab lost update); undo stack spans previous editing sessions; each pause-separated keystroke is its own undo step.
Negative results: structural reorder + immediate undo correct (Exp4); typing at save cadence produces consistent snapshots (Exp7); repeated Undo clicks gated (Exp11); simultaneous Undo from two tabs applied as two clean steps (Exp12).
Not covered: canvas drag/resize on the monitor followed by undo (used Inspector removal instead), timeline move undo, scene add/delete + undo, undo while a render/agent job runs, KEPT=50 limit eviction, undo label/feedback (does the UI say what will be undone), effect-ui state for tab B in Exp6.
Hypothesis (from source, not verified by changing code): `isBusy` only checks activity, Undo/Redo are not in `needsSave`, and `adopt` after the job interrupts SaveScript and resets saving to Saved.
Disk state at close: videos/bla/script.json differs from backup (say text '...AEDIT1', code etc.); .history/.redo modified. Parent restores from scratchpad/bla-backup (note: .history/.redo may need restoring too if they are in the backup).
