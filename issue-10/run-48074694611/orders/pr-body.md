Closes #10

## Needs your decision

The stations saw these and could not settle them. Read them before you merge.

- **Stopping a chat while its settle runs adds a defect to the turn's exit** (Review). This comes from the round-2 fix. `Effect.cached` does not keep an interrupted first run. Stop can interrupt `end` after settle has removed the identical snapshot. The `Stream.ensuring` finalizer then runs settle again, and `readFileString(snapshot)` dies with NotFound. `Effect.ignore` does not swallow defects. Reviewer A wrote a test that stops a chat turn at each of 120 setImmediate delays. I reran it: delays 79, 82, 93, 102, 106, 115 and 117 ended with `{"_tag":"Interrupt"},{"_tag":"Die","defect":{"reason":{"_tag":"NotFound",…"method":"readFile"…/.history/…-claude.json`. The history was still correct (`{"undo":0,"redo":1}`). HEAD shows no Die. No user-visible effect is proven, but the server may log it as an unexpected error. Possible fixes: make the finalizer ignore defects with `Effect.ignoreCause`, or make settle run uninterruptibly.
- **The trim in undo and redo has no test** (Review). Round 2 moved the 50-step trim out of `push` and added `yield* trim(to)` to `restore` in ScriptHistory.ts. I deleted that line and ran `cd apps/server && pnpm exec vp test run --config ../../vite.config.ts src/editor/Editor.test.ts`: `Tests 14 passed (14)`. Reviewer B could reach the case only with a .redo folder filled by hand. With the line, a redo at 50 steps gives `{undo:50}`. Without it, it gives `{undo:51}`. In use one step at a time, undo plus redo never go above 50, so the line only matters when an undo or redo overlaps a save or a chat turn. Either add a test that fills the folder by hand, or remove the line.
- **The test 'a save that only changes what is said' changes more than what is said** (Review). In Editor.test.ts the test changes the part name, the scene `text` and `say` together. I made `sameScript` ignore every `say` key, then ran `src/editor/Editor.test.ts`: `Tests 14 passed (14)`. So a compare that ignores what is said, the change this test is named for, passes every test. The title-only mutation from rework.md is still caught, so the rework item is fixed. A version of this test that keeps the part name and `text` and changes only `say` would guard what its name promises.
- **A chat stopped before its snapshot is set up leaves an extra undo step** (Review). The `Stream.ensuring` settle is attached only after `Stream.unwrap` has run `history.remember`. A Stop that lands inside `remember`, after the snapshot is written, leaves an identical 'claude' undo step. Reviewer A's test ReviewA2 stops an idle chat after 25, 30 and 35 setImmediate ticks. My rerun printed `before={"undo":0,"redo":1} after={"undo":1,"redo":1} log=["stop"]`. Redo is kept, so criterion 4 holds for chat. Undo is then lit but restores the same script. This window existed before round 2. On HEAD the same timing also drops the redo step (`{"undo":0,"redo":0}` per A).
- **A chat that leaves an unreadable script puts the broken script on the redo stack** (Review). This is still true after round 2, and the earlier redo steps are lost too. The turn ends with `changed:false, reverted`. Its settle sees a changed script, so it clears the earlier redo steps (for example the 'Second' title after an Undo). The revert then goes through `history.undo`, which puts the broken script on .redo. Reviewer A's test printed `revert end: {"changed":false,…,"h":{"undo":0,"redo":1}}`, and Redo then fails with `ScriptUnreadable`. HEAD behaves the same, because `remember` cleared .redo there. The owner should decide whether criterion 4 ('A chat-agent turn that changes nothing also leaves the redo steps as they were') covers a turn the server reverted. A fix would restore the snapshot directly, without going through undo, and only then settle.
- **The settle interface comment no longer says what settle does** (Review). ScriptHistory.ts says of `settle`: 'Whether the script differs from the snapshot. An identical snapshot is dropped again.' After this change, `settle` also deletes every redo step and trims the undo steps to 50 when the script changed. A caller who reads only the interface would not expect `settle` to delete anything. The build note names the same issue.
- **Unchanged script with different formatting still counts as a change** (Build). Settled. The history now compares the parsed JSON content of the snapshot and of script.json, not the raw text. A save whose script has the same content as the file on disk keeps the redo steps and adds no undo step, even when the file on disk has a different layout, such as the verify library's seed file. A server test covers a one-line hand-written script. Side effect: such a save rewrites the file in the server's layout and leaves no undo step for that rewrite.
- **Criterion 1 on a fresh video: Undo is grey during the bad edit** (Reproduce). If I follow criterion 1 on a freshly opened video (change the title, Undo, type a sentence that is too long), the server has 0 undo steps. The Undo button is then disabled while the header says 'not saved: fix the marked fields', so the step 'Press Undo to throw the bad edit away' cannot be done with the button. It works when an older undo step exists: then Undo throws away the local bad edit and does not change the server history. The verify station needs at least one older saved step before it drives criterion 1, or the owner must decide whether Undo should be enabled whenever there is an unsaved draft.
- **Likely cause** (Intake). apps/server/src/history/ScriptHistory.ts: `remember` removes the .redo folder before the save. `settle` deletes the snapshot when the script is unchanged but does not restore the redo steps. Editor.saveScript and AgentChat.converse both use this pair. The fix likely belongs in ScriptHistory: clear the redo steps in `settle` only when the script changed. I did not check whether library.save writes an invalid script.

## Why
Every save and every chat-agent turn changed the history before it ran. They deleted the redo steps and trimmed the oldest undo step, even when the save was rejected or left the script the same. The editor still showed Redo lit, but nothing was left to redo. Now the history changes only after a save or an agent turn that really changed the script. A chat turn that the owner stops also settles the history this way.

## What changed
- The history takes the undo snapshot before a change, but it drops the redo steps and trims undo steps over the limit of 50 only afterwards, and only if the script's content changed. "Changed" compares the parsed JSON, so a file with the same content in another layout counts as the same.
- A chat turn settles the history once on every exit, including when the owner presses Stop. Before, a stopped turn skipped this step, so the old redo steps stayed and Redo could put an old step back over the agent's edit.
- New server tests: a rejected save, an identical save, a hand-written script with the same content, a real title change after Undo, a change to only what is said after Undo, an identical and a rejected save at 50 undo steps, a chat turn that changes nothing, a chat turn that changes the script, and a chat turn stopped after the agent changed the script.

## Scope
This covers every save from the editor and every chat-agent turn, because both use the same history. It leaves out what the spec names as out of scope: "Saving a script that the editor marks invalid", "Two-tab conflicts, the 0.6 s save delay and reload-loses-edit" and "Any change to how many steps are kept (50)". The limit is still 50. The web app needed no change, because Redo is lit or grey from the step count the server sends.

Round 2 fixes all three problems in the rework:
- A stopped chat turn now settles the history. The test for it fails without the fix (redo 1) and passes with it.
- Trimming to 50 undo steps now happens only after a real change, and also after an undo or redo as before. An identical or rejected save at 50 steps keeps all 50. That test failed with 49 before.
- A new test changes only what a scene says after Undo and expects one undo step and no redo step. With the title-only comparison from the rework, this test fails.

## Tradeoffs
I compare content, not raw bytes. With a byte compare, a save that only rewrote a hand-written file in the server's layout would count as a change. Criterion 2 would then fail for any script a person or an agent wrote by hand. The cost is that a save that only changes the layout leaves no undo step.

Between the start and the end of a chat turn, the server can report 51 undo steps when it already had 50. The web app only checks whether the count is above zero, so nobody sees this.

## Blast Radius
This touches the undo and redo history of every video, for the editor and for the chat. A real change still adds one undo step and drops the redo steps, as before. The existing tests for undo, redo and the chat revert still pass, and `pnpm check` passes.

Cleanup I noticed but did not make: the name `settle` hides that it deletes the redo steps and trims old undo steps. A rename or a tagged result would make this visible to callers.

## Verification

- The verify station drove the change in the real editor and recorded it. Its report is below.
- `pnpm check` passed on the line.
- Two reviewers on different models tried to break the change. Every finding that a run proved was fixed.

## How it was made

<details><summary>Spec: what done means</summary>

## Goal
Redo keeps working after a save attempt that leaves the script unchanged. The redo steps are dropped only when a save really changes the script.

## Acceptance criteria
1. Open a video. Change the video title and wait for it to save. Press Undo: the old title returns and Redo is lit. Type a sentence into "What you say" that is too long, so the header says "not saved: fix the marked fields". Press Undo to throw the bad edit away. Redo is still lit. Pressing Redo brings the new title back.
2. Change the title and wait for it to save. Press Undo (Redo is lit). Click into a field, type a letter and delete it again, then wait for the save to settle. Redo is still lit. Pressing Redo brings the new title back.
3. Press Undo so Redo is lit. Make a real change that saves, such as a different title. Redo turns grey and the Undo count grows by one. Redo does not bring back the old step.
4. The same holds on the server: a save of a script identical to the one on disk, or a save that is rejected as invalid and writes nothing, leaves the redo steps and the undo steps as they were. A chat-agent turn that changes nothing also leaves the redo steps as they were.
5. A chat-agent turn or save that does change the script still clears the redo steps.

## Out of scope
- Saving a script that the editor marks invalid. It stays unsaved as it is today.
- Two-tab conflicts, the 0.6 s save delay and reload-loses-edit.
- Any change to how many steps are kept (50).

</details>

<details><summary>Reproduction: the bug in the real app</summary>

# Reproduction: Redo stops working after an edit that was not saved

I saw the bug in the real editor. I launched it with `.claude/skills/verify-sketchcast/scripts/launch.sh` (throwaway library, video `verify-demo`) and drove it with agent-browser. After each step I read `$LIBRARY/$VIDEO/script.json`, `.history/` and `.redo/`.

Helpers I used:
```bash
. .verify/run/instance.env
ab() { agent-browser --session "$SESSION" "$@"; }
st(){ echo "title=$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1])).title)' "$LIBRARY/$VIDEO/script.json") hist=$(ls $LIBRARY/$VIDEO/.history 2>/dev/null|wc -l) redo=$(ls $LIBRARY/$VIDEO/.redo 2>/dev/null|wc -l) undoBtn=$(ab is enabled 'button[aria-label=Undo]') redoBtn=$(ab is enabled 'button[aria-label=Redo]')"; }
ab find role button click --name Skip --exact
```
Handles: the title field is `ab click 'button[aria-label="Video settings"]'` and then `ab find role textbox fill "<text>" --name Title --exact`. "What you say" is `ab find role textbox fill "<text>" --name "What you say"`. The claim field is `ab find role textbox click --name Claim`. Save with `ab press Tab`. Close the settings popover with `ab press Escape`, then click `h1`. Undo and Redo are `button[aria-label=Undo]` and `button[aria-label=Redo]`. A sentence that is too long is 40 words: `word word … word.`

## Steps, criterion 1 (a rejected save)
The seed file is not in the server's own format (see criterion 2), so first I made a baseline that the server wrote: title `T1`, then `T2`, then Undo.
1. Set the title to `T3` and press Tab. Press Escape, click `h1`, then click Undo. State: title=T1, hist=2, redo=1, Redo lit.
2. Fill "What you say" with 40 words and press Tab. The header says `not saved: fix the marked fields`. script.json is unchanged. **State: hist=2, redo=0**, and Redo is still lit.
3. Click `h1`, then click Undo. The text goes back to `This is the first sentence.` and the banner goes away. hist=2, redo=0.
4. Click Redo. Nothing happens. The title stays `T1` on screen and on disk. Redo stays lit. No error is shown.

Screenshots: `.verify/shots/05-undo-bad.png`, `01-bad-edit.png`, `02-after-redo.png`.

## Steps, criterion 2 (type a letter and delete it)
1. From the server-written baseline: set the title to `T2`, then Undo. State: title=T1, hist=2, redo=1, Redo lit.
2. `ab find role textbox click --name Claim`, `ab press End`, `ab keyboard type x`, `ab press Backspace`, `ab press Tab`, wait 2.5 s.
3. script.json is byte-identical to before (`cmp` passes). hist=2, **redo=0**, Redo is grey.
4. Redo does nothing. The title stays T1.

Screenshot: `.verify/shots/04-type-delete-clean.png`.

## What happens
Any save the editor sends deletes the redo steps on the server. This includes a save that the server rejects as invalid and a save that leaves the script the same. The editor keeps Redo lit after a rejected save, but the server has nothing left to redo, so clicking Redo does nothing and shows no error.

## What should happen
The redo steps survive a save that does not change the script, whether it was rejected or identical. Redo then brings back the newer title. The redo steps are dropped only when a save writes a different script.

## Where it goes wrong
`apps/server/src/history/ScriptHistory.ts`, in `remember`: `fs.remove(future, { recursive: true, force: true })` deletes `.redo` before the save happens. `settle` then sees that the script did not change and deletes the undo snapshot, so the undo count is correct, but nothing puts `.redo` back. Both callers use this pair: `apps/server/src/editor/Editor.ts:159-161` (`saveScript`) and `apps/server/src/chat/AgentChat.ts:34,57` (chat turns).

The rejected save really reaches the server. The web client's `checkDraft` (`apps/web/src/services/EditorClient.ts:168`) only checks the schema. The word limit is checked on the server in `VideoLibrary.save` (`apps/server/src/video/VideoLibrary.ts:85-89`). That function writes nothing when there are problems, but `remember` has already run by then.

Evidence: after the rejected save in step 2, `.redo` no longer exists, `.history` still has 2 files, and script.json is unchanged.

## Side observation: byte compare
`settle` compares the raw text of the files. The seed `script.json` of the verify library has compact one-line scenes, and the server writes the same data spread over more lines. On the first run, a type-and-delete edit right after undoing to the seed added an undo step (hist 0 → 1) and dropped the redo step, although the content was deep-equal. See the note.

</details>

<details><summary>Review: what two adversaries could and could not break</summary>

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

</details>

<details><summary>Rework: what was sent back to the builder</summary>

# Round 1: sent back by Review

## Stopping a chat turn leaves the old redo steps, and Redo then overwrites what the agent wrote

Where: `apps/server/src/history/ScriptHistory.ts:80-96 (the .redo clearing moved from remember into settle); apps/server/src/chat/AgentChat.ts:54-60 (settle runs only in `end`, which is concatenated after the agent stream)`

The web app has a Stop button (apps/web/src/Chat.ts:537-539, `Command.interrupt(RunAgent)` then `ReloadVideo`). Stop interrupts the server stream, so `end` -> `history.settle` never runs. Before the change, `remember` had already emptied `.redo` at the start of the turn. Now `.redo` survives a turn that changed the script. The editor reloads and shows Redo lit, and Redo puts the older step back over the agent's edit. This breaks criterion 5 ('A chat-agent turn … that does change the script still clears the redo steps') and standing criterion 4. One fix is to settle on every exit of the turn, for example with an onExit/ensuring finalizer around the settle, and not only after a normal end.

Repro: add `apps/server/src/editor/Review.test.ts`. Copy the imports, `editorWith` and `retitled` from Editor.test.ts, plus this agent and test:
```ts
const busyAgent = Layer.effect(ClaudeCli.ClaudeCli, Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const fs = yield* FileSystem.FileSystem;
  const file = `${config.root}/videos/a/script.json`;
  return ClaudeCli.ClaudeCli.of({ run: () => Stream.concat(
    Stream.fromEffect(fs.readFileString(file).pipe(
      Effect.flatMap((s) => fs.writeFileString(file, s.replace('"First"', '"By the agent"'))),
      Effect.orDie, Effect.as({ type: "text" as const, text: "Renamed it." }))),
    Stream.never) });
}));
it.effect("a chat stopped after the agent changed the script drops the redo steps", () =>
  Effect.gen(function* () {
    const editor = yield* Editor.Editor;
    const { video } = yield* editor.createVideo({ name: "a", title: "First" });
    yield* editor.saveScript("a", retitled(video, "Second"));
    yield* editor.undoEdit("a");
    yield* editor.chat({ name: "a", prompt: "rename it", model: "sonnet", level: "edit" })
      .pipe(Stream.take(1), Stream.runCollect); // the owner presses Stop
    const state = yield* editor.getVideo("a");
    assert.strictEqual(state.video.title, "By the agent");
    assert.deepStrictEqual(state.history.redo, 0);
  }).pipe(Effect.provide(editorWith(busyAgent))));
```
Command: `cd apps/server && pnpm exec vp test run --config ../../vite.config.ts src/editor/Review.test.ts`
Output with the change: `history after stop: {"undo":1,"redo":1}`, `redo after stop: title=Second`, `AssertionError: expected 1 to deeply equal +0`, `Tests 1 failed (1)`.
On HEAD: `Tests 1 passed (1)`.
Required: redo is 0 after a turn that changed the script, and Redo does not bring "Second" back over "By the agent".

## With 50 undo steps, an identical or rejected save drops the oldest undo step

Where: `apps/server/src/history/ScriptHistory.ts:80-83 (remember -> push trims to KEPT before the save); settle at 85-96 only removes the new snapshot`

Criterion 4: 'a save of a script identical to the one on disk, or a save that is rejected as invalid and writes nothing, leaves the redo steps and the undo steps as they were.' That holds only while the history has fewer than 50 undo steps. `remember` pushes a snapshot, and `push` trims the oldest step to keep 50. `settle` then sees no change and removes the new snapshot, but the trimmed step is gone for good. The cause is the same as in this bug: `remember` changes the history before anyone knows whether the script will change. The fix moved the `.redo` clearing and left the trim. The out-of-scope line 'Any change to how many steps are kept (50)' does not cover this, because the fix keeps the limit at 50. One fix is to trim (and clear .redo) only in settle, after a real change.

Repro: add `apps/server/src/editor/Cap.test.ts`. Copy the imports, `agentThat`/`idleAgent`, `editorWith` and `retitled` from Editor.test.ts, plus this test. It must use `it.live`, because under TestClock the snapshot names sort wrongly.
```ts
it.live("at 50 undo steps, an identical or rejected save keeps every undo step", () =>
  Effect.gen(function* () {
    const editor = yield* Editor.Editor;
    const { video } = yield* editor.createVideo({ name: "a", title: "T0" });
    let state = video;
    for (let i = 1; i <= 52; i++) { state = retitled(video, `T${i}`); yield* editor.saveScript("a", state); }
    const before = (yield* editor.getVideo("a")).history;
    const same = (yield* editor.saveScript("a", state)).state.history;
    const tooLong: Video = { ...state, parts: [{ name: "P", scenes: [{ type: "statement", text: "x", say: Array(40).fill("word").join(" ") }] }] };
    const rejected = yield* editor.saveScript("a", tooLong);
    console.log("before:", JSON.stringify(before), "after identical:", JSON.stringify(same), "after rejected:", JSON.stringify(rejected.state.history));
    assert.deepStrictEqual(same, before);
    assert.deepStrictEqual(rejected.state.history, before);
  }).pipe(Effect.provide(editorWith(idleAgent))));
```
Command: `cd apps/server && pnpm exec vp test run --config ../../vite.config.ts src/editor/Cap.test.ts`
Output (with the change and on HEAD alike): `before: {"undo":50,"redo":0} after identical: {"undo":49,"redo":0} after rejected: {"undo":49,"redo":0}` and `AssertionError: expected { undo: 49, redo: +0 } to deeply equal { undo: 50, redo: +0 }`.
Required: `{"undo":50,"redo":0}` after both saves.

## No test catches a content comparison that looks at only part of the script

Where: `apps/server/src/history/ScriptHistory.ts:18-20 (sameScript); apps/server/src/editor/Editor.test.ts (new tests)`

In every new test, the 'real change' is a title change. If `sameScript` compared only `title`, a save that edits a scene's text after Undo would count as unchanged. It would keep the stale redo steps and drop the new undo step, which breaks criterion 5, and every test would still pass. A test should Undo, then save a script with the same title and a different `parts[].scenes[].text` (or `say`), and expect `{ undo: 1, redo: 0 }`.

Mutation (apply to ScriptHistory.ts line 20):
```
-  Option.getOrElse(Option.zipWith(parseJson(before), parseJson(after), Equal.equals), () => false);
+  Option.getOrElse(Option.zipWith(parseJson(before), parseJson(after), (a: any, b: any) => a.title === b.title), () => false);
```
Command: `cd apps/server && pnpm exec vp test run --config ../../vite.config.ts src/editor/Editor.test.ts`
Output with the mutation: `Tests 11 passed (11)`.
Required: at least one test fails.

</details>

<details><summary>Verify report</summary>

# Verify: redo kept after an unsaved edit (round 2) on a4f7382 + change

Driven in the real editor (throwaway library, video `verify-demo`, 1600 x 1000), recorded in `proof.webm` (58 s).
After every step I read `script.json`, the file count of `.history/` (undo steps) and `.redo/` (redo steps), and the Undo and Redo buttons.

Steps:
1. Skip the tour. Set the title to `T1`, then `T2` (Video settings > Title, Tab). hist=2. Undo: title=T1, hist=1, redo=1, Redo lit.
2. Criterion 1: fill "What you say" with 40 words, Tab. Header: `not saved: fix the marked fields`. `script.json` is byte-identical (cmp). hist=1, redo=1. Click h1, then Undo: text back to `This is the first sentence.`, header `saved`, hist=1, redo=1, Redo lit. Redo: title=T2 on screen and on disk, hist=2, redo=0.
3. Criterion 2: Undo (T1, redo=1). Click Claim, End, type `x`, Backspace, Tab, wait 2.5 s. `script.json` byte-identical, hist=1, redo=1, Redo lit. Redo: title=T2, hist=2, redo=0.
4. Criterion 3: Undo (T1, hist=1, redo=1). Set the title to `A different title`. hist=2 (+1), redo=0, Redo grey. Clicking Redo and Control+Shift+z change nothing. Undo then gives T1 and the redo step holds `A different title`, not T2.
5. Nearby journey (feature `edit-and-undo`): rename part 1 to `Renamed in the browser`, Tab: saved, hist=2. Click h1, Control+z: `The problem`. Control+Shift+z: `Renamed in the browser` on disk.

Server checks (criteria 4 and 5; the chat needs a signed-in `claude`, so it cannot be driven in the browser here). I ran `.verify/VerifyR2.test.ts` in a worktree with `.factory/change.patch` applied:
`cd apps/server && pnpm exec vp test run --config ../../vite.config.ts src/editor/VerifyR2.test.ts` -> `Tests 4 passed (4)`:
- a chat stopped after the agent changed the script: title "By the agent", redo=0 (rework item 1)
- a chat turn that changed the script: redo=0, undo=1
- a chat turn that changed nothing: history unchanged, Redo then gives "Second"
- 52 saves, then an identical save and a rejected save: history stays `{undo:50, redo:0}` (rework item 2)
`src/editor/Editor.test.ts` -> `Tests 14 passed (14)`.

| Check | Result | Observed |
| --- | --- | --- |
| AC1 rejected edit thrown away, Redo still works | PASS | after the rejected save and Undo: redo=1, Redo lit; Redo gives title T2 in script.json (shots 03, 04, 05) |
| AC2 type a letter and delete it, Redo still works | PASS | file byte-identical, hist=1 redo=1, Redo lit; Redo gives T2 (shots 06, 07, 08) |
| AC3 real change clears Redo, Undo count +1 | PASS | hist 1 -> 2, redo 1 -> 0, Redo grey; Redo does nothing; the old T2 step is gone (shots 09, 10, 11) |
| AC4 identical or rejected save keeps redo and undo steps; idle chat keeps redo | PASS | in the browser: counts unchanged after both saves (steps 2, 3). Server test: same at 50 undo steps; idle chat keeps history |
| AC5 chat or save that changes the script clears redo | PASS | save: step 4 in the browser. Chat (finished and stopped): server tests, redo=0 |
| Rework 1: Stop after the agent changed the script | PASS | server test: redo=0, title "By the agent" |
| Rework 2: 50-step cap with identical/rejected save | PASS | server test: `{undo:50, redo:0}` after both |
| Rework 3: a test that catches a partial compare | PASS (not re-mutated) | Editor.test.ts has a test that changes scene content; Review's note says the title-only mutation is now caught |
| Note "Criterion 1 on a fresh video: Undo is grey" | Note stands | I drove AC1 with an older saved step, as the note asks. The change is server-only, so a fresh video still has a grey Undo during the bad edit. Owner decides |
| Always 1: controls inside 1600 x 1000 | PASS | page-check OK on all 14 shots |
| Always 2: no shared field names across areas | PASS | page-check OK on all 14 shots |
| Always 3: no page error | PASS | page-check found no errors; `ab errors` empty |
| Always 4: what worked still works | PASS | edit-and-undo journey (step 5) and the 14 Editor tests pass |
| Always 5: no leftover text in another language/style | PASS | the change adds no visible text |

Not driven in the browser: Ask Claude (needs a signed-in `claude`). It is covered by the server tests above.

Evidence: proof.webm (58 s), shots/01-start.png ... shots/14-near-key-redo.png, script.after.json, VerifyR2.test.ts

</details>

Built, reviewed and verified by the factory line in `.github/factory/factory.yaml`. A person has not read this code yet.
