## Why
The empty chat box showed the hint "Change the video…". It read like a command, not like a place to type. The hint now reads "Ask for a change to the video…".

## What changed
- The chat box's placeholder in the editor's chat panel has the new text.
- A scene test checks the hint on the empty box, types a letter, deletes it, and checks the hint again. It finds the box by its accessible name "Ask Claude", so it also shows that the name did not change.

## Scope
Only the hint text changes. The accessible name stays "Ask Claude". As the spec says, the server's agent brief, other chat text and other languages are out of scope.

Layout: in the real editor at 1600 x 1000, the hint is 207 px wide inside a 331 px box. It fits on one line, and the page check found no cut-off control and no sideways scroll.

## Blast Radius
One string in the chat panel. Nothing reads the placeholder, so no other code or saved file is affected.
