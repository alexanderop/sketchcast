# Review, round 2

Reviewers: A on opus (high), working on the acceptance criteria and the logic. B on sonnet (high), working on the standing criteria and test strength. Each one worked in its own worktree with `.factory/change.patch` applied. I reran every finding I kept myself.

## The rework.md problems
- **A stopped chat turn left the old redo steps:** fixed. I ran the exact repro from rework.md. It printed `history after stop: {"undo":1,"redo":0}`, and Redo then fails with NothingToRestore. A also built a stricter case: Stop while the claude process is still exiting, with the reload sent at the same time. With the real `ClaudeCli` and a fake `claude` that takes 300 ms to exit after SIGTERM, the reload finished at 5 ms and showed `{"undo":1,"redo":0}`. The interrupt finished at 308 ms. So settle runs before the wait for the process exit.
- **At 50 undo steps, an identical or rejected save lost a step:** fixed. The exact repro printed `before: {"undo":50,"redo":0} after identical: {"undo":50,"redo":0} after rejected: {"undo":50,"redo":0}`.
- **No test caught a compare that looks only at the title:** fixed. With the `a.title === b.title` mutation, the test "a save that only changes what is said drops the step that could be redone" fails (1 failed, 13 passed).

## Acceptance criteria
1. Rejected save, then Undo, then Redo brings the title back: met. The server test "a save that changes nothing keeps the step that can be redone" covers it. The web lights Redo from the step count the server sends.
2. Type a letter and delete it, then Redo: met. An identical save keeps `{undo:1, redo:1}`. A hand-written file with the same content but another layout also counts as the same.
3. A real change after Undo drops redo and adds one undo step: met. Covered by "a save that changes the script drops the step…" and the say-change test.
4. On the server, an identical or rejected save keeps the undo and redo steps, and a chat turn that changes nothing keeps redo: met. This now also holds at 50 steps.
5. A chat turn or save that changes the script clears redo: met. This includes a turn the owner stops.

## Standing criteria
1. Controls inside 1600 x 1000: met. The change has no UI change.
2. No shared accessible names: met. No UI change.
3. No page error: met. The defect in note 1 stays on the server and is not shown to the page.
4. What worked before still works: met. The undo, redo and unreadable-script revert tests pass. The only callers are Editor.saveScript, undoEdit, redoEdit and AgentChat. No MCP tool calls remember or settle.
5. No leftover text in another language or style: met. The change adds no visible text.

## Bug-fix checks
- Root cause: the history used to drop the redo steps and trim to 50 in `remember`, before anyone knew whether the script would change. Both now happen only in `settle` after a real change, so the cause is fixed and not only the symptom.
- B moved the `.redo` removal back into `remember`. Three tests then fail. B put the trim back into `push`. The 50-step test then fails.
- The diff touches only ScriptHistory, AgentChat and the editor tests.

## Kept findings
None.

## Notes
1. A Stop while settle is running adds a Die defect to the turn's exit. This comes from the round-2 fix. Found by A, confirmed by me. The history stays correct.
2. The trim in undo/redo has no test. This is new round-2 code. Found by B, confirmed by me.
3. The "only changes what is said" test changes more than `say`. Found by B, confirmed by me.
4. A Stop during `remember` leaves an extra identical undo step. Found by A, confirmed by me. The window existed before round 2, and HEAD loses the redo steps in the same window.
5. The unreadable-script revert also loses the earlier redo steps. Found by A, confirmed by me. HEAD does the same. This updates the existing note with the same title.
6. The `settle` interface comment no longer describes what `settle` does. Found by B.

## Dropped findings
- Reviewer A, 1 finding: "Rework 1 is not fixed in the real Stop flow (the reload sees redo 1 while the process exits)". A's fake agent put the delay in a `Stream.ensuring` inside the agent stream. I reran with the real `ClaudeCli` and a fake `claude` binary that waits 0, 20, 50, 200 and 300 ms after SIGTERM. Each run showed `{"undo":1,"redo":0}` on the reload. My run does not show the finding.
- Reviewer B, 1 finding: `sameScript` should live in a `*.logic.ts` file, per primitives.yaml. Dropped as placement and taste.
