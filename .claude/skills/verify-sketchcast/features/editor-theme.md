# Editor theme

The editor is dark by default. A switch in the header changes the editor between light and dark. The browser remembers the choice in localStorage (`sketchcast-theme`), so it survives a reload. Only the editor's own colours change. The monitor's picture, the scene thumbnails and the teleprompter keep the dark look of the videos.

## Sub-features

- `theme-default-dark`: a fresh browser opens dark.
- `theme-toggle`: the header switch toggles light and dark.
- `theme-remembered`: the choice survives a reload.

## How to get to it (user POV)

- The header of an open video: the button with the moon (☾, dark) or sun (☀, light) icon, between **Review** and **AI voice**.

## Driving it with agent-browser

Preconditions: the baseline, with the welcome tour skipped.

| Action | Command | Result |
| --- | --- | --- |
| Read the state | `ab eval 'document.querySelector("[data-c=Editor]").dataset.theme'` | `dark` in a fresh browser |
| Toggle | `ab find role switch click --name "Light theme" --exact` | `data-theme="light"`, the switch has `aria-checked="true"`, the editor background is rgb(233,236,240) |
| Remembered | `ab reload`, then `ab wait --text "The problem"` | Still `light`. `localStorage.getItem("sketchcast-theme")` is `"light"` |
| Back to dark | Click the switch again | `data-theme="dark"`, `aria-checked="false"`, the stored value is `"dark"` |

## Gotchas

- The switch's accessible name is always "Light theme". Its state is in `aria-checked`, not in the name.
- The picture in the monitor is dark in both themes. That is correct, not a missed style.
- localStorage belongs to the browser session. A new `launch.sh` opens a fresh session, which starts dark again.
