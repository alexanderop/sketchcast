# Video settings

The gear named **Video settings** next to the video title opens a panel with the settings of the whole video. Its **Video** section holds **Title**, **Made as** (the `format`), **Target length (seconds)** (the `targetSeconds`), **Manual narration** and **Sound effects when things move**. A change is saved to `script.json` as the user types. The target length changes the length tip in **N tips for the whole video** above the outline.

## Sub-features

- `settings-made-as` picks `format` ("Video and Shorts" = no key, "Full video only" = `"full"`, "Short only" = `"short"`).
- `settings-target-save` saves a typed number of seconds as a top-level `"targetSeconds"` (right after `"format"`, or after `"title"`). Empty, 0, a negative or a non-number removes the key.
- `settings-target-tip` swaps the style's fixed-length tip for one tip measured against the target: `This runs about N seconds, M seconds over the T-second target. Cut a side point, or raise the target.` At or under the target there is no length tip.

## How to get to it (user POV)

- Click the gear **Video settings** at the top of the left column. Close the panel with `Escape`.
- The whole-video tips are the `details` summary **N tips for the whole video** above the outline. Click it to open the list.

## Driving it with agent-browser

Preconditions:

- The baseline from `README.md`. The tour is closed.
- `verify-demo` is far too short to reach a length tip. For the tip, add a longer fixture to `$LIBRARY` before you drive (a precondition, not a step): statement scenes of 24 spoken words each (each counts about 9.9 s; at most 26 words a say, 5 scenes a part). 13 scenes give about 129 s, 20 scenes about 198 s (over the 190 s of the default style). Open it with `ab select 'select[aria-label="Video"]' <name>`.
- Helpers: `tips() { ab eval 'JSON.stringify([...document.querySelectorAll("details.advice li")].map(l=>l.textContent))'; }` and `grep targetSeconds "$LIBRARY/<name>/script.json"`.

- **Open the panel.** Run `ab find role button click --name "Video settings" --exact`. The snapshot shows `spinbutton "Target length (seconds)"`, empty for a video without a target.
- **Set a target.** Run `ab find label "Target length (seconds)" click`, `ab keyboard type 90`, `ab press Tab`. The file has `"targetSeconds": 90`.
- **Read the tip.** Run `ab press Escape`, then `ab find text "tips for the whole video" click`. `tips` holds the target tip and no style length tip. `SKETCHCAST_VIDEOS="$LIBRARY" pnpm -s video <name> check` prints the same line under "Advice from the critic".
- **Persisted.** `ab reload`, open the panel again: the field shows `90`. Switching to another video and back shows it too.
- **Clear.** Click the field, `ab press Control+a`, `ab press Backspace`. The key is gone from the file, and the field is empty after a reload.
- **Made as.** `ab select 'select[aria-label="Made as"]'` does not match: take the ref from `ab snapshot -i | grep 'combobox "Made as"'` and run `ab select @<ref> "Short only"`.

## Gotchas

- The field saves on each keystroke, not only on blur. Read the file after a short wait.
- The `details.advice` list may be closed after a change; open it before you read it.
- A hand-edited invalid `targetSeconds` is reported by `pnpm video <name> check`. The editor does not list video-level rule problems (the same is true for `speed`), so check it with the CLI.
