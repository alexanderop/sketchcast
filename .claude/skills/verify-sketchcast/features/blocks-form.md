# Blocks form

A blocks scene (for example **Before and after**) shows one card per block in the **Inspector**. Each card has a name field, a side picker and three icon buttons: **Move block up**, **Move block down** and **Remove block**. Each icon button has a native tooltip (`title`) with the same text as its accessible name.

## Sub-features

- `blocks-move` moves a block up or down in `blocks`.
- `blocks-remove` removes a block. The last block cannot be removed.
- `blocks-tooltip` shows the button's name as a tooltip on hover.

## How to get to it (user POV)

- Click **+ Scene** in the Script outline, then **Before and after**. The new scene 3 has four blocks: `old`, `bad`, `new`, `good`. The Inspector shows their cards.

## Driving it with agent-browser

Preconditions:

- The baseline from `README.md`. The tour is closed.
- Helpers:
  - `blk() { node -e 'const s=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).parts[0].scenes[2]; console.log(s.blocks.map(b=>b.id).join(", "))' "$LIBRARY/$VIDEO/script.json"; }`
  - `ref() { ab snapshot -i | grep "button \"$1\"" | sed -n "$2p" | grep -o 'ref=e[0-9]*' | cut -d= -f2; }` gives the ref of the Nth button with that name.

- **Add the scene.** Run `ab find role button click --name "+ Scene" --exact`, then `ab find role button click --name "Before and after Two pieces of code, side by side"`. `blk` prints `old, bad, new, good`. The first card's up button and the last card's down button are disabled.
- **Tooltip.** Run `ab hover @$(ref "Move block down" 2)`. The hovered button has `title="Move block down"`: check it with `ab eval '[...document.querySelectorAll(":hover")].pop().closest("button").title'`.
- **Move down.** Run `ab click @$(ref "Move block down" 2)`. `blk` prints `old, new, bad, good`.
- **Move up.** Run `ab click @$(ref "Move block up" 3)`. `blk` prints `old, bad, new, good`.
- **Remove.** Run `ab click @$(ref "Remove block" 2)`. `blk` prints `old, new, good`. **Undo** brings `bad` back.
- **Last block.** Remove blocks until one is left. All three of its icon buttons are disabled.

## Gotchas

- Headless Chrome does not paint native `title` tooltips, so a screenshot never shows them. Prove the tooltip from the `title` of the hovered element.
- Refs change after each click. Take a fresh `ref` before every click.
- `ab find role button click --name "Remove block"` clicks the first card's button.
