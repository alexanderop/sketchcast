## Why
In the blocks form, each block's move up, move down and remove buttons show only an icon. A mouse user had to guess what they do. Each button now shows a tooltip with the same words as its accessible name.

## What changed
- One small builder in the blocks form makes these icon buttons. It sets the accessible name and the native `title` tooltip from the same label, so the two cannot drift apart. Each button still adds its own disabled state and click.
- A scene test checks that "Move block up", "Move block down" and "Remove block" each have their name as their tooltip. The test fails when the tooltip is taken out.
- The blocks form file is 4 lines shorter, so its ceiling in `fitness/file-sizes.json` goes down from 1317 to 1313.

## Scope
The change covers the three buttons the spec names and nothing else. The spec puts "Any other button or icon in the app" out of scope. The buttons keep their class, icon, disabled rules and click messages.

## Tradeoffs
The editor has a styled `Tip` widget, but it needs a `tip` field in the component's model and open and close messages. The spec says "The same kind of tooltip other controls in the blocks form already use is enough", and those controls use the native `title`. So this change uses `title` too.

## Blast Radius
The change touches only the header row of each block card in the blocks form. The existing tests still click these buttons by their accessible names, and they pass. `pnpm check` passes, and the stills match.
