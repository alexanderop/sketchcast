## Goal
Add a language switch (English / Deutsch) to the editor header that translates the header buttons and the right-hand tab names, and remembers the choice.

## Acceptance criteria
1. The editor header has a language switch with exactly two choices: "English" and "Deutsch". On first load (nothing stored), "English" is selected and all texts are English as today.
2. Pick "Deutsch". The header bar buttons and labels turn German: "New video", "Undo", "Redo", "Review", "Record", "Render" and "Export" each show a German text.
3. After picking "Deutsch", the tab names on the right ("Inspector", "Transitions", "Media", "Ask Claude") show German texts.
4. Reload the page. The editor is still in German and the switch shows "Deutsch".
5. Pick "English". The header buttons and tab names are English again, and after a reload they stay English.
6. Texts are kept in one catalog per language (one place for English, one for German). Adding a text or a language means editing the catalogs, not the components. A text with no German entry shows its English text.
7. The content of a video (script, scenes, voice) is not translated or changed by the switch. The script.json files are not changed.
8. `pnpm check` passes.

## Out of scope
- Translating any text other than the header bar and the four right-hand tab names.
- More than two languages.
- Translating the CLI, the rendered video, scripts, scenes or voice.
- Detecting the browser language.
