# Language switch

The editor header has a language switch named "Editor language" ("Editor-Sprache" in German) with "English" and "Deutsch". English is the default. Picking "Deutsch" turns every text of the header bar German: the buttons (All videos, Go to, + New video, Undo, Redo, Review, AI voice, Record, Render, Export), their tooltips, the saved status ("gespeichert"), a running job's label, the steps' details and accessible names ("Rendern, noch nicht gerendert"), and the four right-hand tab names. The command palette stays English. The choice is stored in the browser under `sketchcast-language` and survives a reload. It never touches `script.json`.

## Sub-features

- `lang-default`: with nothing stored, the switch shows English.
- `lang-de`: picking Deutsch translates the header and the tabs.
- `lang-fits`: at a 1600 px window the German header fits and the switch is fully visible.
- `lang-remember`: a reload keeps the picked language.
- `lang-fallback`: a text with no German entry shows English (the video picker's label stays "Video").

## How to get to it (user POV)

- The `<select>` at the right end of the header, after the Export step.

## Driving it with agent-browser

Preconditions: baseline from `README.md`, welcome tour skipped.

- Find the switch with `LS='header select:has(option[value="de"])'`. Its accessible name changes with the language ("Editor language" / "Editor-Sprache"); a code scene's inspector has a combobox named "Language", a different field.
- Pick German: `ab click "$LS"; ab select "$LS" Deutsch`. Result: `ab eval 'localStorage.getItem("sketchcast-language")'` is `"de"`, Undo reads "Rückgängig", the tabs read "Inspektor", "Übergänge", "Medien", "Claude fragen".
- Read the texts: `ab eval '[...document.querySelectorAll("header button")].map(b=>b.textContent.trim())'` and `ab eval '[...document.querySelectorAll(".tabs .tab")].map(b=>b.textContent.trim())'`. The saved status: `ab eval 'document.querySelector("header .saved").textContent'` reads "gespeichert".
- Fit at 1600 px (`launch.sh` sets the 1600 x 1000 viewport): `ab eval 'const h=document.querySelector("header");[h.scrollWidth,h.clientWidth,h.querySelector("select.language").getBoundingClientRect().right,document.documentElement.scrollWidth]'`. Expect the first two equal and the last two at most 1600.
- Reload: `ab reload; ab wait --text "The problem"`. The switch value is still `de`.
- Pick English: `ab select "$LS" English`. The texts are English again, the store holds `"en"`.
- Side effect: `sha256sum` of `$LIBRARY/$VIDEO/script.json` is the same before and after.

## Gotchas

- The tabs are uppercased by CSS. `find role button --name "Übergänge"` does not match; use `.tabs .tab` and `textContent`.
- When the header is short of room, it wraps: the steps and the switch move to a second row on the right. No text is cut off. At 1600 px the German header takes two rows (94 px tall) and the English one row (52 px), in the real app with Nunito as in the test browser. `Editor.header.browser.test.ts` measures this in Chromium.
- `ab select` leaves the native dropdown drawn open in the next screenshot when you clicked it first.
- After a hover, `ab mouse move` does not close a header tooltip (the same in English). It stays open in the next screenshot and can cover the steps and the switch. Take the screenshot before you hover, or reload.
