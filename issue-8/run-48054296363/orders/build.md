## Why
The editor should be usable in German. A switch in the header picks English or Deutsch. It translates every text of the header bar and the four tab names on the right, and the choice is remembered. All texts sit in one catalog per language, so more texts and languages can be added without touching the components.

## What changed
- New `i18n/` folder with one catalog per language (`en.ts`, `de.ts`). `textsOf(language)` is the only way to read them. A text with no German entry shows English.
- The header reads every text from the catalog: the buttons, their tooltips, the saved status, a running job's label, the step buttons (label, detail, tooltip and accessible name) and the language switch itself. Its accessible name is "Editor language" / "Editor-Sprache", so it no longer shares a name with the code scene's "Language" field. The tabs on the right read from the catalog too. The choice is stored in the browser and read back on load.
- The header wraps onto a second row when its content is wider than the window. Before, it squeezed and cut things off. The steps and the switch then move to the right of the second row, and no text is cut off. The video picker starts at 110 px and grows up to 210 px. The switch is as wide as its longest name.

## Scope
- In scope: the header bar and the tab names "Inspector", "Transitions", "Media" and "Ask Claude".
- Not translated, as the spec says: everything else in the editor. That includes the command palette. The palette builds its step labels from the English catalog, so it stays all English.
- Not changed: the video itself. Script, scenes and voice stay as they are, and `script.json` is never written by the switch.

## Where this leaves the plan
- The plan kept `Steps.ts` unchanged and accepted English leftovers in the German header: the saved status, the step status and the tooltips. The owner asked for the whole header in German. So `Steps` now takes a `language` prop for its own words ("done", "next step", the list name), and `stepsOf` reads the details, the spoken status and the tooltips from the catalog.
- The plan named the switch "Language" / "Sprache". It is now "Editor language" / "Editor-Sprache".

## Tradeoffs
- Rejected: shrinking the Undo/Redo words and the saved status with an ellipsis to keep one row. In German at 1600 px this hid "Rückgängig" and "Wiederholen" completely and cut "gespeichert" to "gespeich…". The owner asked that everything fits. A second row keeps every text whole.
- Rejected: shorter German words. Even then the German header is about 230 px too wide in the test browser.

## Blast Radius
The change touches the editor header, the Steps component and the tab names. English text is byte-identical to before. A new Chromium test mounts the real editor at 1600 x 1000 in both languages. It checks that nothing overflows or is cut off, that the Undo/Redo words show, and that the English header stays on one row in its normal states. The header's height now depends on its content, which is safe because the page grid gives the header row `auto` height.
