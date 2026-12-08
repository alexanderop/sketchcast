# Editor in German: a language switch with English and Deutsch

### What should happen?

The editor can be used in German. For now there are two languages: English and German (Deutsch).

- The header has a language switch with the two choices "English" and "Deutsch". English is the default.
- When I pick "Deutsch", the texts of the main screen are German: the buttons and labels of the header bar (for example "New video", "Undo", "Redo", "Review", "Record", "Render", "Export") and the names of the tabs on the right ("Inspector", "Transitions", "Media", "Ask Claude").
- The choice is remembered. After a reload the editor is still in the language I picked.
- The texts live in one place per language, so that more texts and more languages can be added later without touching the components again.

This first step does not translate every text. A text that has no German version yet stays English. The content of a video (script, scenes, voice) is not translated and not changed.

### How would you see that it works?

Open a video in the editor. The header shows English texts. Pick "Deutsch" in the language switch: the header buttons and the tab names on the right are German. Reload the page: they are still German. Pick "English": they are English again.

### Where is it?

Editor (web app)
