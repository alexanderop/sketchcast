---
name: verify-script-history
description: Model-check undo, redo, autosave and the chat agent's edits to one video's script.json against every order they can run in. Use before and after changing apps/server/src/history/ScriptHistory.ts, Editor.saveScript, AgentChat's turn (remember, follow, settle, history.revert on an unreadable script), VideoLibrary.save, or how the web app queues saves and undo/redo; when a bug looks like a lost save, a wrong undo, a crashed save or chat turn, or a change shown as the wrong author's; or when asked to "verify the history", "check the undo model", "run the TLA+ check".
---

# Verify script history

`script.json` has three writers: an editor save (`Editor.saveScript`), an undo or redo (`ScriptHistory.undo` / `redo`), and a chat turn (`AgentChat.converse`, whose agent writes the file through the MCP tools `edit_script` / `write_script` while `history.follow` watches it). A per-video lock in `ScriptHistory` (`alone`) makes every step of the history take turns, the agent's writes included. A TLA+ model of their steps checks every order those steps can interleave in, and tells each break as steps in the code's words.

## Does your change touch it?

Covered code (the model's labels name the step of each):

| File | What the model copies |
|---|---|
| `apps/server/src/history/ScriptHistory.ts` | the `alone` lock, `remember` (`take`), `settle` (`compare`, which tells a snapshot that is gone from the baseline), `change` (and its branch for the open turn's author: write, clear `.redo`, announce, no snapshot), `notice`, `follow` (`followers`), `rebase`, `push` (stamp from `Clock` and the last file name), `pop` (two renames), `restore`, `revert` (writes the turn's snapshot back from `turnStarts`), `putBack`, `announce`, `baselines`, the `.history` / `.redo` folders |
| `apps/server/src/editor/Editor.ts` | `saveScript`: `history.change(name, "you", library.save(...))`; `reviseScript`: `history.change(name, by, library.rewrite(...))` |
| `apps/server/src/mcp/EditorTools.ts` | `edit_script` and `write_script` call `editor.reviseScript(video, "claude", …)` |
| `apps/server/src/chat/agentBrief.logic.ts` | the brief sends script changes to those tools, and `--disallowedTools Edit(videos/*/script.json)` refuses the agent's own Edit and Write on it |
| `apps/server/src/chat/AgentChat.ts` | `converse` (remember, `forkScoped(follow)`), `end` (settle, `history.revert(name, snapshot, "claude")` on `ScriptUnreadable`, `NothingToRestore` taken as put back already) |
| `apps/server/src/video/VideoLibrary.ts` | `save` writes only a script without problems, `rewrite` only a text that decodes; both beside it and renamed over it |
| `apps/web/src/Editor.commands.ts` | `SaveScript` and `RunJob` are two separate `mode: "queue"` commands: one save at a time, one undo/redo at a time, but a save and an undo can run at once |

**Sync commit: `e7ccdbb`.** At this commit the model was confirmed to describe the code above. To see whether it still does:

```sh
git diff e7ccdbb -- apps/server/src/history/ScriptHistory.ts apps/server/src/editor/Editor.ts apps/server/src/chat/AgentChat.ts apps/server/src/video/VideoLibrary.ts apps/web/src/Editor.commands.ts
```

Anything in that diff that adds, removes or reorders a `yield*`, a file operation, a `baselines` update or a `PubSub.publish`, or that changes a queue's `mode`, changes the model. Comments, spans and renames do not.

## Run it

```sh
pnpm verify:history                      # 3 scenarios × 7 properties, about 25 s
pnpm verify:history --only NoMissingSnapshot --scenario "save + chat"
pnpm verify:history --deep               # adds save + undo + chat at once: minutes
pnpm verify:history --same-ms            # two requests may read the same millisecond
pnpm verify:history --keep               # prints the folder with TLC's raw output and traces
```

It needs Java (`brew install openjdk`; found through `JAVA_HOME`, Homebrew, or `PATH`) and downloads `tla2tools.jar` v1.7.4 to `~/.cache/sketchcast/tla/` on first run, checked by sha256. The model is PlusCal in `model/ScriptHistory.tla`; `scripts/check.mjs` translates a copy in a temp folder, so the file in git never holds the generated TLA+.

Each line says PASS or FAIL, the scenario that broke it, and whether that was expected. A FAIL prints the shortest order of steps that breaks the property. `check: as expected` and exit code 0 mean every property did what `PROPERTIES` in `scripts/check.mjs` says. Anything else exits 1.

Read every result with the pstack `/statechart` skill: on a FAIL it tells the shortest path to the violation in plain words, and on a PASS it draws how the system moves between states. Point it at the `.out` files in the folder that `--keep` prints.

## The properties

All of them are in `model/ScriptHistory.tla` under "The promises".

| Property | Promise | Now |
|---|---|---|
| `NoMissingSnapshot` | settle, pop and the chat turn's revert never touch a snapshot another request already removed. Each of those is `Effect.orDie`, so the request dies | holds |
| `UndoTakesTheLatestSnapshot` | the newest snapshot always sorts last, so undo restores the latest change | holds |
| `ChangesAnnouncedAsTheirAuthors` | an `edited` view command never shows one author's change as the other's | holds |
| `NoChangeGoesUnannounced` | no change by someone else is folded into a baseline without being announced | holds |
| `NoSnapshotOverwritten` | no snapshot file is copied over another | holds |
| `RevertLeavesReadableScript` | a chat turn that ends unreadable is put back to a readable script | holds |
| `RevertRestoresTheTurnsStart` | that revert restores the snapshot the turn itself took | holds |

No known breaks.

Fixed since `e7ccdbb` (the tear test `ScriptHistory.tear.ts` found the first three; `pnpm --filter @sketchcast/server test:tear`): a save's remember deleting `.redo` under an undo or redo, two remembers deleting `.redo` at once, an undo's copy and a save's write tearing `script.json`, an undo popping the snapshot a save settles against, two pushes picking stamps out of order, and a chat turn's revert dying when the owner had undone its snapshot. Then the two breaks that needed the agent to write `script.json` itself, outside the lock, during an undo; the agent now writes through `edit_script` / `write_script` under it, and the tear test's chat turn (follow running, two agent writes) asserts both:

1. **The agent writes during an undo.** The undo's push copied that write into `.redo` and its pop renamed the snapshot over it; the write was never announced, and a later redo brought it back as yours (tear: `agent-writes-announced`, `agent-writes-told-as-claudes`).
2. **The agent writes a good script, then a broken one, before anyone looks.** An undo moved the baseline past both, and the good one was never announced.

## A real bug or a modeling error?

When a property fails, read the steps against the code before you believe them:

- Every step must be something the code can do at that point. Look up the label's `yield*` in the covered file.
- A step that the code takes in one go (no `yield*` between) but the model splits into two labels makes a false break. Merge them in the model.
- A step that the code splits but the model merges hides real breaks. Split it.
- The bounds and the scenario must allow the order. The web app runs one save at a time and one undo/redo at a time.

If the steps are possible in the real code, the break is real. Report it with the steps and leave the property as it is. Do not weaken a property or the model until the check passes, and do not change product code unless you were asked to.

## When you change the covered code on purpose

1. Run the `git diff` above, and change the labels in `model/ScriptHistory.tla` that copy what changed. Keep one label per `yield*`, and keep each label's comment naming the code it copies.
2. Add a `STEPS` entry in `scripts/check.mjs` for every new label.
3. Run `pnpm verify:history`. If your change fixes a finding, the check fails with `now holds: update PROPERTIES`. Set that property to `"holds"` in `PROPERTIES`. If a property starts failing, the check says `NEW`: a real break is your bug to fix, and a modeling error is the model's to fix.
4. Prove that the property you touched can still fail: copy the model, break the step that guards it (as in "Proved able to fail" below), and run `pnpm verify:history --model <copy> --only <Property>`.
5. Move the sync commit above, in this file, to the commit at which you confirmed that the model describes the covered code. Do not move it for a commit you did not check.

## Bounds and what is not covered

- **Scenarios** (`SCENARIOS` in `scripts/check.mjs`). `save + undo`: 2 saves, 2 undo/redo. `undo + chat`: 2 undo/redo, 1 turn with 2 agent writes. `save + chat`: 2 saves, 1 turn with 1 write. `--deep`: 1 of each at once. Every order inside a scenario is checked. Larger counts and all three writers at once with more than one step each are not.
- **Clock.** By default every read of the clock is a new millisecond. `--same-ms` lets two requests read the same one, which can also overwrite a snapshot. That mode is not tracked in `PROPERTIES`.
- **Atomic writes.** A write to `script.json` and a `copyFile` land whole. The half-written file that `announce` skips is modeled only as a text that does not parse.
- **The watcher starts at the fork.** `follow` registers `fs.watch` a little later than the model assumes, so it can miss a first write that the model sees.
- **The agent's tools.** `library.rewrite` refuses a text that does not decode; the model lets the tool write one anyway, so the revert of a broken turn is still checked. A turn's tool writes take no snapshot of their own: the turn's one undo step covers them.
- **The agent around the tools.** The deny rule covers Edit and Write. A shell command that writes `script.json` (`sed -i`, `>`) still runs outside the lock; the brief forbids it and `follow` still notices it, but the model assumes the agent keeps to the tools.
- **Left out entirely.** Two editor tabs (two save queues), trimming to 50 snapshots (`KEPT`), interrupted requests, `undoTake` and voice files, the content of an edit (only which text and who wrote it), and every MCP tool that writes through `saveScript` (it behaves like an editor save).

## Proved able to fail

- With the agent's write taken out of the lock in a copy of the model (TurnWork without `await lock = "none"`, TurnAnnounce a `skip`), `ChangesAnnouncedAsTheirAuthors` and `NoChangeGoesUnannounced` fail again in "undo + chat". With the agent writing `script.json` directly in `ScriptHistory.tear.ts` instead of `history.change(…, library.rewrite(…))`, `test:tear` fails on both assertions within 150 runs.

- With the lock taken out of the model (every `await lock = "none"` made `await TRUE`), `NoMissingSnapshot` and `UndoTakesTheLatestSnapshot` fail again in "save + undo". With the lock taken out of `ScriptHistory.ts` (`alone` returning the effect unchanged), `test:tear` fails on its first trial.

- At `5ad42cc`, 6 of the 7 properties failed on the real model, each only in a scenario where two writers overlap. All 7 pass with a single writer: 3 saves alone, or 1 chat turn with 3 writes.
- `RevertRestoresTheTurnsStart` and `RevertLeavesReadableScript` failed at `5ad42cc`, where the revert was `history.undo` (pop the newest snapshot), and pass since `history.revert`. `Editor.test.ts` ("a broken chat gets the script from before it back, though the owner saved meanwhile") failed before that fix and passes after it.
- `NoSnapshotOverwritten` fails on a copy of the model where `push` stamps with `last + 1` and ignores the clock (`stamp := MaxStamp(dirs[dir]) + 1`). A save and a redo both list `.history`, pick the same stamp, and write `<n>-you.json` over each other.
- The same break, written into `ScriptHistory.ts` (`const stamp = Number.parseInt(taken.at(-1) ?? "0", 10) + 1;`) and carried into the model as step 1 above says, made `pnpm verify:history` exit 1 with `FAIL NoSnapshotOverwritten … (NEW)`.
