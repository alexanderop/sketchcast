## Goal
The empty chat box in the editor shows the hint "Ask for a change to the video…" instead of "Change the video…".

## Acceptance criteria
1. Open a video in the editor and open the chat. While the chat box is empty, its grey hint reads "Ask for a change to the video…".
2. Type a letter in the chat box: the hint is gone. Delete the letter: the hint is back.
3. The chat box's accessible name stays "Ask Claude".
4. The hint fits inside the chat box at 1600 x 1000 with no cut-off and no sideways scroll.

## Out of scope
- Any other text, control or behavior of the chat box or the chat.
- The text of the agent's brief on the server (`agentBrief.logic.ts`).
- Other languages: the hint is a single hard-coded string and the editor has no translation of it.
