# Chat box

The right panel has a tab **Ask Claude**. It shows a short intro, example prompts, a model picker, a mode picker and a chat box at the bottom. While the chat box is empty, it shows the grey hint "Ask for a change to the video…". Sending needs a signed-in `claude`, so a drive stops before Send.

## Sub-features

- `chat-open`: open the chat from the tab.
- `chat-hint`: the empty box shows the hint; typing hides it, deleting brings it back.

## How to get to it (user POV)

- Click the tab **Ask Claude** in the right panel (next to Inspector, Transitions, Media).

## Driving it with agent-browser

Preconditions: baseline, welcome tour skipped.

| User action | Command | Result |
| --- | --- | --- |
| Open the chat | `ab find role tab click --name "Ask Claude" --exact` | The tab is selected; `textbox "Ask Claude"` is in the snapshot |
| Read the hint | `ab eval "document.querySelector('textarea[aria-label=\"Ask Claude\"]').placeholder"` | `Ask for a change to the video…` |
| Type a letter | `ab click 'textarea[aria-label="Ask Claude"]'` then `ab press a` | value `a`, `:placeholder-shown` is false |
| Delete it | `ab press Backspace` | value empty, `:placeholder-shown` is true |

## Gotchas

- The tab, the panel and the textarea all carry the name "Ask Claude". Use the `textarea[...]` selector or role `textbox` for the box, role `tab` for the tab.
- Send and the answers need a signed-in `claude`. Not verifiable in CI.
