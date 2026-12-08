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
