# Plan: English/Deutsch language switch in the editor header

All the work is in one package, `apps/web`. The plan reuses the `editor-web` primitive: `services/Preferences.ts` stays the only browser storage, and `Editor.def.ts` holds the root Model and messages. That primitive has no ADRs. No new dependency.

## How this plan was made
- `how`, simple path: one explainer traced the header, the tabs, the Steps row and the preference flow.
- `architect`, phases A and B. Two Opus runners each sketched a different shape:
  - A: typed keys (`t.undo`), threaded as a value.
  - B: the English text is the key, looked up with `say(language, "Undo")`.
- A Sonnet cross-judge scored A higher on single source of truth and type safety, and B higher on diff size.
- Synthesis:
  - Base: A's typed flat catalog.
  - From B: parse the raw `<select>` value in the update; leave German `video` out on purpose, so the fallback is exercised by real data.
  - My own simplification: keep `Step.label`. `stepsOf` gets the texts as a second argument, so `Steps.ts`, `domain/Steps.ts` and the Steps cases and tests do not change.
- Phase C (checkpoint) was skipped: nobody can answer. Phase D (implement) belongs to the builder.

## Data shape

New folder `apps/web/src/i18n/`.

**Flat catalogs, one per language.** English defines the shape.

```ts
// i18n/en.ts
// English: the default, and the text for anything another language leaves out.
export const en = {
  name: "English",            // how the switch names this language
  language: "Language",       // the switch's aria-label
  allVideos: "All videos",
  video: "Video",
  goTo: "Go to",
  goToTip: "Go to a scene, or run a command",
  newVideo: "New video",
  newVideoTip: "Start a new video from an idea",
  undo: "Undo",
  redo: "Redo",
  review: "Review",
  reviewTip: "Claude looks at every scene and fixes what looks wrong",
  aiVoice: "AI voice",
  record: "Record",
  render: "Render",
  export: "Export",
  inspector: "Inspector",
  transitions: "Transitions",
  media: "Media",
  askClaude: "Ask Claude",
};
// Every text the editor translates, as English has it.
export type Texts = typeof en;
// Another language: its own name, and any of the texts. A text left out shows in English.
export type Catalog = Pick<Texts, "name"> & Partial<Texts>;
```

Do not add `as const`. The values must type as `string`.

```ts
// i18n/de.ts
import type { Catalog } from "./en.ts";
export const de: Catalog = {
  name: "Deutsch", language: "Sprache", allVideos: "Alle Videos",
  goTo: "Gehe zu", goToTip: "Zu einer Szene springen oder einen Befehl ausführen",
  newVideo: "Neues Video", newVideoTip: "Ein neues Video aus einer Idee beginnen",
  undo: "Rückgängig", redo: "Wiederholen",
  review: "Prüfen", reviewTip: "Claude sieht sich jede Szene an und korrigiert, was falsch aussieht",
  aiVoice: "KI-Stimme", record: "Aufnehmen", render: "Rendern", export: "Exportieren",
  inspector: "Inspektor", transitions: "Übergänge", media: "Medien", askClaude: "Claude fragen",
  // `video` is left out: it is the same word in German, and it shows the English fallback.
};
```

The `: Catalog` annotation makes a misspelled or stale key fail to compile, through the excess-property check.

**One registry. Everything else derives from it.**

```ts
// i18n/texts.ts: the only module the editor imports for texts.
import * as Schema from "effect/Schema";
import { de } from "./de.ts";
import { en, type Texts } from "./en.ts";
export type { Texts } from "./en.ts";

// Every language, in the switch's order.
const CATALOGS = { en, de };
export const LANGUAGES = Object.keys(CATALOGS) as ReadonlyArray<keyof typeof CATALOGS>;
export const Language = Schema.Literals(LANGUAGES);
export type Language = typeof Language.Type; // "en" | "de"

// Built once: each language with English filling the gaps.
const TEXTS = Object.fromEntries(
  LANGUAGES.map((language) => [language, { ...en, ...CATALOGS[language] }]),
) as Readonly<Record<Language, Texts>>;
export const textsOf = (language: Language): Texts => TEXTS[language];
```

`Schema.Literals` in effect 4.1.5 takes `const L extends ReadonlyArray<LiteralValue>`, so a readonly array works. `effect/Record`'s `map` is an equal choice for `TEXTS`.

To add a language later, add a catalog file and one entry in `CATALOGS`. To add a text, add a key to `en.ts` and, if you want, to the other catalogs. Components do not change.

**State.**
- `EditorModel.language: Language` in `Editor.def.ts`. The Model is the single owner after mount.
- It is seeded from `InitialPreferences.language`.
- Only one update writes it: `ChangedLanguageSelect`.

## Approach

Store the language like the tab:
- `Preference.language = oneOf("sketchcast-language", Language, "en")`.
- Read it once in `readInitialPreferences`.
- Copy it into the Model in `initialModel`.
- Write it back with `writePreference` when it changes.

A missing or unknown stored value reads as `"en"`.

Rendering:
- The `header` fragment and the `inspector` fragment each call `const t = textsOf(model.language)` and use `t.*` in place of the English literals. Their signatures do not change.
- English output stays byte-identical. For example, `` `+ ${t.newVideo}` `` gives "+ New video" and `` ` ${t.undo}` `` gives " Undo" for the `.word` span. Existing tests, e2e scenarios and bombadil runs that find "Undo", "Inspector", "Media" and `/^Record,/` keep working.
- `stepsOf(progress, texts)` in `App.logic.ts` takes the texts and uses `texts.aiVoice`, `texts.record`, `texts.render` and `texts.export` as the labels. `stepsOfModel` passes `textsOf(model.language)`. The English step names then live only in `en.ts`.
- `detail`, `says` and `action` stay English, as the spec's scope says. The palette reads only `action`, so it does not change.

The switch is a `<select>` added as the last item of the header, after the steps box:
- `aria-label` is `t.language`.
- `.value(model.language)`.
- One option per entry of `LANGUAGES`, with text `textsOf(language).name`, so the options read "English" and "Deutsch".
- `.on("change", ({ value }) => EditorMessage.ChangedLanguageSelect({ value }))`. This mirrors the existing `ChangedVideoSelect`.
- The existing `:scope > header select` rule in `Editor.css` styles it, so no CSS changes.

The update parses the raw string with a module-level `Schema.is(Language)`. The `no-inline-schema-compile` lint rule requires it at module level. The update does nothing for an unknown value or for the current language, the same way `withTab` does nothing for the current tab.

The switch never touches the draft, the state or any Command except `WritePreference`. Video content is not affected.

**Rejected designs:**
- **The English text as the key (`say(language, "Undo")`).** English then lives at every call site and again in the catalog's key list. A typo in a non-literal string compiles and quietly shows English. A renamed English label quietly loses its German.
- **Removing `Step.label` and giving `Steps.ts` a `labels` prop.** It meets the criteria too. But it touches `domain/Steps.ts`, `Steps.ts`, `Steps.cases.ts`, `Steps.scene.test.ts` and `Steps.browser.test.ts` for no gain over the second argument to `stepsOf`.
- **Overwriting labels in `stepsOfModel`.** It would keep a second English copy in `App.logic.ts`, which breaks "one place per language".
- **An Effect UI `shares`/`reads` provider or a service.** Only a headless component can share, the fragments already have `model`, and a provider would keep a second copy of the language.
- **A hand-written `Literals(["en", "de"])`.** It is a second list to keep in step with the catalogs.

## Files

New:
- `apps/web/src/i18n/en.ts`: `en`, `type Texts`, `type Catalog`, as above.
- `apps/web/src/i18n/de.ts`: `de: Catalog`, as above. No em dash in any string: the `no-em-dash-copy` lint rule.
- `apps/web/src/i18n/texts.ts`: `LANGUAGES`, `Language` (schema and type), `textsOf`, and a re-export of `type Texts`.
- `apps/web/src/i18n/texts.test.ts`: the unit test; see Tests.

Changed:
- `apps/web/src/services/Preferences.ts`:
  - Import `Language` from `../i18n/texts.ts`.
  - Add `language: oneOf("sketchcast-language", Language, "en")` to `Preference`.
  - Add `language: Language` to `InitialPreferences`.
  - Add `language: yield* readPreference(Preference.language)` in `readInitialPreferences`.
  - Mention "the language" in the file's top comment.
- `apps/web/src/Editor.def.ts`:
  - Add `language: Language` to `EditorModel`, next to `tab`.
  - Add `ChangedLanguageSelect: { value: Schema.String }` under `// The header.` in `EditorMessage`.
- `apps/web/src/Editor.ts`: in `initialModel`, add `language: remembered.language`.
- `apps/web/src/Editor.overlays.ts`: add a module-level `const isLanguage = Schema.is(Language)` and the update below. Add "the language" to the file's top comment.

  ```ts
  ChangedLanguageSelect: EditorDef.update("ChangedLanguageSelect", ($, { value }) =>
    !isLanguage(value) || value === $.model.language
      ? $
      : $.evolve({ language: value }).run(writePreference(Preference.language, value)),
  ),
  ```

  Return unchanged the way the neighbouring updates do. `withTab` returns `s`; `ReadyForTour` returns `$.model`. Use whichever form compiles.
- `apps/web/src/Editor.view.ts`, `header` fragment:
  - Add `const t = textsOf(model.language)`.
  - Replace these literals:
    - "All videos" with `t.allVideos` (aria-label).
    - "Video" with `t.video` (select aria-label).
    - The palette button's tip and aria-label with `t.goToTip`, and its visible "Go to" with `t.goTo`.
    - The New video tip with `t.newVideoTip`, and the button text with `` `+ ${t.newVideo}` ``.
    - Undo and Redo, each in its tip text, aria-label and `.word` span: `t.undo`, `t.redo`.
    - The Review tip with `t.reviewTip`, and the button with `t.review`.
  - Add the language `<select>` as the last child of the header, as described in Approach.
  - Leave the `nothing` fragment and `renderedSheet` alone. They are out of scope.
- `apps/web/src/Editor.inspector.ts`, `inspector` fragment: add `const t = textsOf(model.language)`. The four tab buttons use `t.inspector`, `t.transitions`, `t.media` and `t.askClaude`. The live dot stays after `t.askClaude`.
- `apps/web/src/App.logic.ts`: `stepsOf` becomes `({ ... }: Progress, texts: Texts): Step[]`. The four `step(...)` calls take `texts.aiVoice`, `texts.record`, `texts.render` and `texts.export` in place of the English literals. Import `type Texts` from `./i18n/texts.ts`.
- `apps/web/src/Editor.logic.ts`: `stepsOfModel` passes `textsOf(model.language)` as the second argument to `stepsOf`.
- `apps/web/src/Editor.fixtures.ts`: add `language: "en"` to `props.initialPreferences`. `closed` and `opened` get it through `initialModel`.
- `apps/web/src/App.logic.test.ts` and `apps/web/src/actions.logic.test.ts`: pass `textsOf("en")` to every `stepsOf(...)` call. The type checker lists them: the `nextOf` and `doneOf` helpers and four direct calls in `App.logic.test.ts`, and two calls in `actions.logic.test.ts`.
- `docs/primitives.yaml`, `editor-web` summary: add one clause, "i18n/ holds one text catalog per language, and `textsOf` is the only way to read them".

## Tests

1. **AC1: a switch with two choices, English by default.**
   - `i18n/texts.test.ts`:
     - `LANGUAGES` deep-equals `["en", "de"]`.
     - `LANGUAGES.map((l) => textsOf(l).name)` is `["English", "Deutsch"]`.
     - `textsOf("en")` deep-equals `en`.
   - `services/Preferences.test.ts`, new `it.effect`:
     - An empty `Preferences.layerMemory()` gives `initial.language === "en"`.
     - A seeded `"sketchcast-language": "fr"` gives `"en"`.
   - `Editor.play.test.ts`, new test in the "against a fake server" block, using `open`:
     - `play.expect(HtmlLocator.role("combobox", { name: "Language" })).toHaveValue("en")`.
     - The "Undo" and "Inspector" buttons exist.
2. **AC2: header in German.**
   - The same play test runs `play.change(HtmlLocator.role("combobox", { name: "Language" }), "de")`.
   - Then it expects these buttons to exist: "Rückgängig", "Wiederholen", "Prüfen", and "Neues Video" (by its text, `Locator.text("+ Neues Video")`, because that button has no aria-label).
   - It also expects the step buttons, by their accessible names: `/^Aufnehmen,/`, `/^Rendern,/`, `/^Exportieren,/`.
   - `App.logic.test.ts`: `stepsOf(progress({}), textsOf("de")).map((s) => s.label)` is `["KI-Stimme", "Aufnehmen", "Rendern", "Exportieren"]`. With `textsOf("en")` it is `["AI voice", "Record", "Render", "Export"]`.
3. **AC3: tabs in German.**
   - The same play test, after the change, expects the buttons "Inspektor", "Übergänge", "Medien" and "Claude fragen".
   - `i18n/texts.test.ts` checks that each of `newVideo`, `undo`, `redo`, `review`, `record`, `render`, `export`, `inspector`, `transitions`, `media` and `askClaude` differs between `textsOf("de")` and `textsOf("en")`.
4. **AC4: the choice survives a reload.**
   - The same play test reads `(yield* Preferences).read(Preference.language.key)` and expects `Option.some("de")`.
   - `yield* readInitialPreferences` then gives `language: "de"`.
   - `Preferences.test.ts` seeds `"sketchcast-language": "de"` and expects `"de"`.
   - A second play test mounts `HtmlPlay.make(EditorTest, { ...remembered, initialPreferences: { ...remembered.initialPreferences, language: "de" } })`. This is the reload. It expects `combobox "Sprache"` with value `"de"` and a "Rückgängig" button.
5. **AC5: back to English.**
   - The second play test continues with `play.change(combobox "Sprache", "en")`.
   - It expects "Undo" and "Inspector" again, and the store to hold `Option.some("en")`.
6. **AC6: one catalog per language, with the English fallback.**
   - `i18n/texts.test.ts` checks `textsOf("de").video === "Video"`. German leaves that key out, so English shows.
   - The compile-time half: `de: Catalog` rejects unknown keys. `Texts` is `typeof en`, so components cannot use a text that English lacks.
7. **AC7: the video is not touched.** In `Editor.selection.story.test.ts`, using `start()`:
   - Send `EditorMessage.ChangedLanguageSelect({ value: "de" })`.
   - `s.model.language === "de"`.
   - `s.expectExact(writePreference(Preference.language, "de"))`: no `SaveScript` and no `RunJob`.
   - `s.model.draft` and `s.model.state` are deep-equal to their values before the send.
   - Resolve the write with `wrote(s)`. Then send `"de"` again, and separately `"fr"`: `s.expectNone()` and the language stays `"de"`.
8. **AC8:** `pnpm check` passes.

## Risks

- **A missed caller of `stepsOf`.** `tsc` (`vp run -r typecheck`) lists every call without the new argument. The other `stepsOf` functions in `ItemBars.logic.ts`, `Place.logic.ts` and `Layers.logic.ts` are a different function of the same name. Do not touch them.
- **English output changes by accident.** For example, a lost leading space in `" Undo"` or the "+ " prefix. `Editor.play.test.ts` (Undo/Redo by name), `Steps.scene.test.ts` and the e2e scenarios (`scripts/scenarios/manual-video.e2e.ts` finds "Media", "Inspector" and `/^Record,/`; `edit-saves-and-undo-restores.e2e.ts` finds "Undo") catch it. Compare the English DOM text before and after.
- **Two comboboxes in the header now.** Video and Language. Locators must name them. Every existing one already does.
- **The switch's aria-label changes with the language** ("Language" becomes "Sprache"). Tests and the verify station find it by the current language's name. This is deliberate: the whole header is in one language.
- **knip.** Every new export has a consumer:
  - `en` and `de`: `texts.ts`.
  - `LANGUAGES`: `Editor.view.ts`.
  - `Language`: `Preferences.ts`, `Editor.def.ts` and `Editor.overlays.ts`.
  - `textsOf`: the fragments and `Editor.logic.ts`.

  Type exports are exempt. If knip still flags something, drop that export, do not add an ignore.
- **Circular import.** Keep `Texts` and `Catalog` in `en.ts`, so `de.ts` never imports `texts.ts`. `Preferences.ts` imports from `i18n/texts.ts`, which imports nothing from the editor.
- **Header width.** German words are longer, so the header may wrap or crowd the Steps row on narrow windows. The verify station should look at the header in German at the default window size. The existing `.word` rule in `Editor.css` already hides the Undo and Redo words when the window is narrow.
- **Mixed language, accepted by scope.** In German, these stay English: the saved and busy status, step tooltips, the step `says` text in accessible names ("Aufnehmen, 0 of 4 sentences recorded"), the palette, the library page and `index.html`'s `lang="en"`. This is not a bug. The spec leaves them out of scope.
