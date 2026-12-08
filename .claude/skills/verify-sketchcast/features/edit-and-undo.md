# Edit and undo

A user changes the script in the editor and the change is written to `script.json` at once. **Undo** puts the old script back on screen and on disk, and **Redo** brings the change back.

## Sub-features

- `edit-save` saves a renamed part to `script.json` when the field loses focus.
- `edit-undo` restores the previous script with the **Undo** button.
- `edit-redo` brings the change back with the **Redo** button.
- `edit-redo-kept` keeps the redo steps after a save that leaves the script unchanged: a rejected edit thrown away with **Undo**, or a letter typed and deleted again. Only a save that really changes the script clears them.
- `edit-keys` does the same with `Control+z` and `Control+Shift+z` (`⌘Z` / `⇧⌘Z` on a Mac).

## How to get to it (user POV)

- Click the part name in the **Script** outline on the left, type, and leave the field.
- Click **Undo** or **Redo** in the top bar.
- Press `Control+z` or `Control+Shift+z` while focus is not in a text field.

## Driving it with agent-browser

Preconditions:

- The baseline from `README.md`: `verify-demo` with part 1 named `The problem`.
- The tour is closed (`ab find role button click --name Skip --exact`).

- **Start recording.** Run `ab record start "$PWD/.verify/proof.webm" --cursor` and `ab screenshot "$PWD/.verify/shots/01-before.png"`. **Undo** and **Redo** are disabled (`ab is enabled 'button[aria-label=Undo]'` prints `false`).
- **Rename the part.** Run `ab fill 'input[aria-label="Name of part 1"]' "Renamed in the browser"` and `ab press Tab`. Run `ab wait --fn '!document.querySelector("button[aria-label=Undo]").disabled'`. **Undo** becomes enabled, and `part` prints `"name":"Renamed in the browser"`. Take `02-renamed.png`.
- **Undo.** Run `ab click 'button[aria-label=Undo]'` and `ab wait --fn 'document.querySelector("input[aria-label=\"Name of part 1\"]").value === "The problem"'`. The outline shows `The problem` and `part` prints `"name":"The problem"`. **Redo** is enabled. Take `03-undone.png`.
- **Redo.** Run `ab click 'button[aria-label=Redo]'` and wait until the input value is `Renamed in the browser`. `part` prints `"name":"Renamed in the browser"`. Take `04-redone.png`.
- **Keyboard.** Run `ab click 'h1'` to move focus out of the fields, then `ab press Control+z`. The input value and `part` go back to `The problem`. Run `ab press Control+Shift+z`; both show `Renamed in the browser` again.
- **Redo survives an unsaved edit.** Make two saved changes first (for example the title via `ab click 'button[aria-label="Video settings"]'`, `ab find role textbox fill "T1" --name Title --exact`, `ab press Tab`, `ab press Escape`, `ab click h1`, then the same with `T2`), so Undo still has an older step. Click **Undo**: the title is `T1` and **Redo** is enabled. Fill `ab find role textbox fill "<40 words>" --name "What you say"` and `ab press Tab`: the header says `not saved: fix the marked fields` and `script.json` is unchanged. Click `h1`, then **Undo**: the text goes back and `.redo/` still has 1 file. Click **Redo**: the title is `T2` on screen and in `script.json`.
- **Redo survives an identical save.** After an Undo, run `ab find role textbox click --name Claim`, `ab press End`, `ab keyboard type x`, `ab press Backspace`, `ab press Tab`, wait 2.5 s. `script.json` is byte-identical, `.history/` and `.redo/` keep their counts, **Redo** stays enabled.
- **Proof.** Run `ab record stop`, then `cp "$LIBRARY/$VIDEO/script.json" .verify/script.after.json`. The video shows each step, the screenshots show each state, and `script.after.json` holds the redone name.

## Gotchas

- `fill` alone does not save. The editor saves on `change`, so press `Tab` (or click elsewhere) first.
- Read `script.json` only after **Undo** is enabled. Before that the server may not have written the file yet.
- The keyboard shortcut does nothing while a text field has focus: the field takes the key. Click a non-editable element such as the `h1` title first.
- Each change also writes a copy under `$LIBRARY/$VIDEO/.history/` and a redo step under `.redo/`. They live in the throwaway library and go away with cleanup.
