## Why
The editor can only be used in English. This change adds a language switch with "English" and "Deutsch" to the header. Each language has one text catalog. The header, the step buttons and the right-hand tabs read their texts from it, so adding a text or a language later means editing a catalog, not the components.

## What changed
- New `apps/web/src/i18n/` folder:
  - `en.ts` is the English catalog. It defines every text.
  - `de.ts` is the German catalog. A text it leaves out shows in English.
  - `texts.ts` holds the list of languages, the `Language` schema and `textsOf`, the one way to read a text.
- The header gets a language `<select>` at its end. Picking a language sets `language` in the editor model and saves it under `sketchcast-language`, the same way the tab is saved. A missing or unknown stored value reads as English.
- These texts now come from the catalog:
  - the header buttons and labels: All videos, Go to, New video, Undo, Redo, Review, and their tooltips and accessible names;
  - the four step names: AI voice, Record, Render, Export;
  - the four tab names: Inspector, Transitions, Media, Ask Claude.

  `stepsOf` takes the texts as a second argument. The English output is the same, character for character.

## Scope
- Only the header, the step names and the four tab names are translated.
- These stay English on purpose, as the spec says: the step tooltips and the "x of y sentences" status, the busy and saved status, the palette, the library page and the rest of the editor.
- The switch never changes the draft, the video state or any script file. It runs no command except the preference write. A story test checks this.
- German leaves out `video` ("Video" is the same word), so the English fallback is used by real data.
- No browser language detection, and no new dependency.

## Tradeoffs
- Rejected: the English text as the lookup key (`say(language, "Undo")`). A typo compiles and quietly shows English, and renaming an English text quietly loses its German. Typed keys (`t.undo`) make the compiler catch both, and the `Catalog` type rejects unknown German keys.
- Where the build left the plan: the plan said to add "the language" to the top-of-file comments in three files. The comment review judged those comments to be only lists of what each file covers, and it deleted the whole file headers. Deleting the older headers would go beyond this change, so I restored them as they were. Those three comments are therefore unchanged and do not mention the language.

## Blast Radius
Only the editor web app changes. The new required `language` field in the initial preferences is filled by `readInitialPreferences` and the test fixtures, so every mount path has it. In German, the longer words may crowd the header on a narrow window. The verify station should look at the header in German at the default window size.
