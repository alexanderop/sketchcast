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
