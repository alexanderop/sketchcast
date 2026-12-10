## Goal
Each block's move up, move down and remove icon buttons in the blocks form show a tooltip with the same text as their accessible name.

## Acceptance criteria
1. In the blocks form, resting the pointer on a block's "Move block up" button shows the tooltip "Move block up".
2. Resting the pointer on a block's "Move block down" button shows the tooltip "Move block down".
3. Resting the pointer on a block's "Remove block" button shows the tooltip "Remove block".
4. The accessible names of the three buttons stay "Move block up", "Move block down" and "Remove block". Their look, their disabled states and what a click does are unchanged.

## Out of scope
- Any other button or icon in the app. Other tooltips stay as they are.
- A custom tooltip design. The same kind of tooltip other controls in the blocks form already use is enough.
- Any change to how the buttons look or work.
