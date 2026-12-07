# Theme switch

The editor is dark by default. A switch named **Light theme** in the header (a sun icon, between **Redo** and **Review**) turns the whole editor light and back. The browser remembers the choice under the `localStorage` key `sketchcast-theme`, so a reload keeps it. The picture in the Program monitor and the scene thumbnails keep their own dark look in both themes.

## Sub-features

- `theme-default` shows the dark editor when nothing is stored.
- `theme-toggle` turns the editor light or dark with a click, or with `Enter` when the switch has focus.
- `theme-remember` keeps the chosen theme after a reload.
- `theme-picture` leaves the monitor picture and the thumbnails the same in both themes.

## How to get to it (user POV)

- Click the sun switch in the header.
- Or press `Shift+Tab` from the page title until the switch has focus, then press `Enter`.

## Driving it with agent-browser

Preconditions:

- The baseline from `README.md`, tour closed.
- No stored theme. In a reused browser, run `ab eval 'localStorage.removeItem("sketchcast-theme")'` and `ab reload` first. This is setup, not a check.

Read the state with:

```bash
ab eval 'document.querySelector(".app").dataset.theme + " checked=" + document.querySelector("[role=switch][aria-label=\"Light theme\"]").getAttribute("aria-checked") + " stored=" + localStorage.getItem("sketchcast-theme")'
```

- **Default.** The state prints `dark checked=false stored=null`.
- **Keyboard.** Run `ab click h1`, then `ab press Shift+Tab` until `document.activeElement.getAttribute("aria-label")` is `Light theme` (6 presses on the seed). `ab press Enter` turns it light, `Enter` again turns it dark.
- **Click.** Run `ab find role switch click --name "Light theme" --exact`. The state prints `light checked=true stored=light`. The header, outline, inspector and timeline backgrounds are light.
- **No panel stays dark.** Scan visible elements outside a nested `[data-theme="dark"]` (the monitor `.screen` and `SceneCard` are pinned dark on purpose; the `.app` root itself also carries `data-theme`, so skip only pins that are not the root) for a background with luminance under 0.1. In light the scan is empty, also on the **TRANSITIONS** and **MEDIA** tabs and in **Video settings**. The only hit in the command palette is the modal backdrop, which is meant to be dark.
- **Reload.** `ab reload`, then `ab wait --text "The problem"`. The state is still `light`. Click again, reload: still `dark`.
- **Picture.** Wait 3 s with the mouse off the picture, then `ab screenshot 'iframe[title^="Program monitor"]' <file>` in each theme. Take both shots in the same page session (toggle, do not reload in between). The files are byte-identical. Do not compare right after a page load or a scene change: the entry animation is still running.
- **Tile letters.** On **TRANSITIONS**, read `getComputedStyle` colour and background of every visible `i.tile`. `.tile.b` is `rgb(16,19,26)` on paper `rgb(244,241,234)` (16.47) in both themes; `.tile.a` is at least 5.9 in light.

## Gotchas

- `Space` does not toggle the switch. Space is the editor's Play shortcut and is caught before any header button. Use `Enter`.
- `.card.statement` thumbnails differ only in the rounded corner pixels, where the panel behind shows through.
- The Transitions cards' letter tiles (`.tile.b`) sit on the constant `--paper`. Round 1 had a white letter on paper (contrast 1.13); round 2 fixed it with `color: var(--on-hue)`. Keep checking it.
- Monitor shots taken across a reload can differ by one colour level in about 90 pixels of the picture's top-left corner. That is page-session noise, not the theme: within one session, dark, light and dark again are byte-identical.
- When parsing computed colours, some come back as `color(srgb 0.91 0.92 0.94 / 0.85)` with 0-1 channels, not `rgb()`. Treat them as 0-1, or they look like false dark hits.
- Recording at 1600x900 while `pnpm check` runs made the encoder fall behind and left an empty `proof.webm`. Record at 1280x800 with nothing heavy running.
