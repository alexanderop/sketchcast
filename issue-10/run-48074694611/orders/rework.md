# Rework after round 1

Review sent these problems back. Fix every one.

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
