# New blank video

A user starts a new video from an idea without any AI. **Start blank** makes a folder in the library with a manual script (one empty part) and opens it in the editor.

## Sub-features

- `new-dialog` opens the new-video dialog with the idea field and its buttons.
- `new-blank` creates `<slug>/script.json` with `"manual": true` and one empty part, and opens `/v/<slug>`.
- `new-cancel` closes the dialog without creating anything.

## How to get to it (user POV)

- Click **+ New video** in the top bar.
- Type the idea in **The idea**, then click **Start blank** (or **Cancel**).

## Driving it with agent-browser

Preconditions:

- The baseline from `README.md`. The library holds only `verify-demo` (`ls "$LIBRARY"`).
- The tour is closed.

- **Open the dialog.** Run `ab find role button click --name "+ New video" --exact`. A textbox **The idea** appears with **Cancel**, **Draft right away**, **Start blank** and **Brainstorm first**. The last three are disabled while the idea is empty.
- **Cancel.** Run `ab find role button click --name Cancel --exact`. The dialog closes and `ls "$LIBRARY"` still shows only `verify-demo`.
- **Start blank.** Open the dialog again, run `ab find label "The idea" fill "Verify blank video"` and `ab find role button click --name "Start blank" --exact`. `ab get url` prints `http://localhost:4392/v/verify-blank-video`. The heading reads `Verify blank video` and the outline shows `Part 1`.
- **Side effect.** Run `cat "$LIBRARY/verify-blank-video/script.json"`. It holds `"title": "Verify blank video"`, `"manual": true` and one part `Part 1` with `"scenes": []`.
- **Proof.** Run `ab screenshot "$PWD/.verify/shots/new-blank.png"` and copy the new `script.json` to `.verify/script.after.json`.

## Gotchas

- **Draft right away**, **Brainstorm first** and **Find reference videos** start Claude. They are not verifiable in CI. Use **Start blank** only.
- The slug comes from the idea: lower case, spaces become dashes. Pick an idea that does not match an existing video.
- The tour may show again on the new video. Close it with **Skip** before the next action.
