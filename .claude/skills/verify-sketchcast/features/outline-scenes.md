# Outline scenes

The **Script** outline on the left lists every part and its scenes. A user adds a scene of a chosen type, moves a scene up or down, copies it and deletes it. Each change is written to `script.json` in the new order.

## Sub-features

- `scene-add` adds a scene of a chosen type at the end of the part.
- `scene-move` moves the selected scene up or down.
- `scene-copy` puts a copy of the selected scene right after it.
- `scene-delete` removes the selected scene.

## How to get to it (user POV)

- Click **+ Scene** under a part, then a type card such as **Code** or **Keyword**.
- Select a scene card. Its row shows **Move scene up**, **Move scene down**, **Copy scene** and **Delete scene**.
- `⌘D` duplicates the selected scene (the tooltip on **Copy scene** says so).

## Driving it with agent-browser

Preconditions:

- The baseline from `README.md`: `verify-demo` with scenes `statement`, `keyword`.
- The tour is closed.
- A helper to print the scene types: `types() { node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).parts[0].scenes.map(s=>s.type).join(", "))' "$LIBRARY/$VIDEO/script.json"; }`

- **Open the type picker.** Run `ab find role button click --name "+ Scene" --exact`. Four groups appear: **Real material**, **Code**, **Diagrams**, **Text and numbers**, and a **Cancel** button.
- **Add a code scene.** Run `ab find role button click --name "Code A few lines"`. The new card `3 · Code` (`const answer = 42`) is selected. `types` prints `statement, keyword, code`.
- **Move it up.** Run `ab find role button click --name "Move scene up" --exact`. The card becomes `2 · Code`. `types` prints `statement, code, keyword`.
- **Copy it.** Run `ab find role button click --name "Copy scene" --exact`. `types` prints `statement, code, code, keyword`.
- **Delete the copy.** Run `ab find role button click --name "Delete scene" --exact`. `types` prints `statement, code, keyword`. Deleting needs no confirmation.
- **Proof.** Run `ab screenshot "$PWD/.verify/shots/outline.png"` and `cp "$LIBRARY/$VIDEO/script.json" .verify/script.after.json`. The outline and the file show the same three scenes in the same order.

## Gotchas

- The move, copy and delete buttons exist only on the selected scene's card. Select the card first, or `--exact` finds nothing.
- **Move scene up** is disabled on the first scene and **Move scene down** on the last one. Only one scene in a part means **Delete scene** is disabled too.
- A scene added from the picker gets placeholder text (`Say what this code shows.`). That is expected and passes the script rules.
- This recipe changes the seed. Relaunch before another recipe that expects the baseline.
