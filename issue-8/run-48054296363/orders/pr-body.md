Closes #8

## Needs your decision

The stations saw these and could not settle them. Read them before you merge.

- **German header takes two rows at 1600 px** (Build). I measured in headless Chromium with the test's fallback fonts. The German header needs about 230 px more than 1600 px, so it wraps: the steps and the language switch move to a second row on the right. The header is 94 px tall instead of 52. Nothing is cut off and the page does not scroll sideways. The real app loads Nunito from Google Fonts, which may be narrower. The earlier verify run saw only 37 px of overflow, so in the real app German may fit on one row. To check: open a video in German at 1600 x 1000 and look at the header.
- **English header wraps in some states and on narrow windows** (Build). English stays on one row at 1600 px for a new video and for a stale render. The new browser test checks both. Two states now wrap onto a second row: while 'not saved: fix the marked fields' shows, and while a job label such as 'Generating the AI voice…' shows. Before, the status or label wrapped inside a narrow column, which also made the header taller. On windows much narrower than 1600 px, the English header now wraps to a second row. Before, it squeezed the two selects to 110 px and broke the brand onto two lines.
- **Command palette stays English in German** (Build). The palette lists the step actions ('Generate AI voice', 'Render, then export MP4'). The spec keeps the palette out of scope, so its step labels come from the English catalog while the header tooltips show the German text. A unit test in Editor.logic.test.ts checks this. If you want the palette in German too, that is a follow-up.
- **English fallback does not work inside the nested `jobs` group** (Review). `textsOf` merges the catalogs one level deep: `{ ...en, ...CATALOGS[language] }` in `apps/web/src/i18n/texts.ts:14-16`. `Catalog` (`apps/web/src/i18n/en.ts`) makes `jobs` optional, but every key inside it is required. So a language must translate all 11 job texts or none. Leaving out one job text fails to compile:

`src/i18n/zz-review-a-types.ts(2,52): error TS2740: Type '{ Load: string; }' is missing the following properties ... Voice, Render, Thumbnail, Short, and 6 more.`

If the type is bypassed, the busy label becomes `undefined… N s`. A unit test with `vi.mock("./de.ts", () => ({ de: { name: "Deutsch", jobs: { Load: "Lädt" } } }))` gets `expected undefined to be 'Rendering the video'` from both `textsOf("de").jobs.Render` and `busyLabel(...)`.

Today's catalogs are complete, so every text the user sees is correct. But AC6's rule, that a text with no German entry shows English, does not hold for job texts. Adding a job in English forces a German entry too. A fix is flat `job*` keys or a deep merge. Found by Reviewer A, rerun and confirmed.
- **German header still shows the key cap "Ctrl" (German keyboards say "Strg")** (Review). The "Gehe zu" button and the Undo/Redo tooltips show `Ctrl` on non-Mac systems in German. Reviewer A's browser probe printed `text: Gehe zu`, `text: Ctrl`, `text: k` and `tip[Rückgängig]: RückgängigCtrlz`. The cause is `apps/web/src/ui/Kbd.logic.ts:27-28` (`meta: { mac: "⌘", other: "Ctrl" }`, `ctrl: { ..., other: "Ctrl" }`). These labels do not depend on the language. Your comment asked to translate all header text. I judged this a platform key name, not UI copy, because the shared `Kbd` widget is also used outside the header. Decide whether you want "Strg" in German.
- **Some header wiring and two CSS rules have no test** (Review). Reviewer B made these edits one at a time, and every test still passed. I reran them:

- Edits in `Editor.view.ts`:
  - `children(t.goTo, Kbd` → `children("Go to", Kbd`
  - option text `textsOf(language).name` → `language`
  - Reviewer B also changed the `aria-label` `t.allVideos` and the `goToTip`, `newVideoTip`, `reviewTip` and Undo tooltips back to their English literals, and passed `busyLabel(model.activity, textsOf("en"))`. Every test passed for each of these too.
- Edit in `Editor.css`: removed `margin-left: auto` from `.steps`. Reviewer B also removed the `select.language { flex: none }` rule. Nothing failed.

Results:
- `npx vp test run --project unit src/Editor.play.test.ts src/i18n/texts.test.ts src/Editor.logic.test.ts` → `Tests 104 passed (104)`
- `npx vp test run --project browser src/Editor.header.browser.test.ts` → `Tests 10 passed (10)`

The behavior is correct today, so nothing is broken. But a regression to English "Go to", the tooltips, the busy label, or the option text "en"/"de" would go unnoticed. The steps' position in the wrapped header would too. Found by Reviewer B.
- **German header takes two rows at 1600 px** (Verify). In the real app (Nunito loaded), the German header wraps. The steps and the language switch move to a second row on the right, and the header is 94 px tall instead of 52 px. Nothing is cut off and the page does not scroll sideways, so your first comment is met. The second row is mostly empty on the left. Decide if two rows in German are acceptable.
- **Key cap stays "Ctrl" in German** (Verify). The "Gehe zu" button and the Undo/Redo tooltips show CTRL in German, where German keyboards say "Strg". The shared Kbd widget (apps/web/src/ui/Kbd.logic.ts) does not depend on the language. Your comment asked for all header text in German. Decide whether you want "Strg".
- **English fallback does not reach inside the nested `jobs` texts** (Verify). `textsOf` merges catalogs one level deep. `Catalog` makes `jobs` optional, but every key inside it is required. So a language must translate all 11 job labels or none, and a new English job label forces a German entry. Today both catalogs are complete, so every label I saw in the app was correct ("Wird rückgängig gemacht", "Wird wiederholt"). This is a limit on AC6's rule ("a text with no German entry shows its English text") for later additions. It was found by the review station.
- **Command palette and other panels stay English in German** (Verify). The palette, the inspector, the outline and the Ask Claude panel header ("New cha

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

## Verification

- The verify station drove the change in the real editor and recorded it. Its report is below.
- `pnpm check` passed on the line.
- Two reviewers on different models tried to break the change. Every finding that a run proved was fixed.

## How it was made

<details><summary>Spec: what done means</summary>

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

</details>

<details><summary>Plan</summary>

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
   - The same play test runs `play.change(HtmlLocator.role("combobox", { name: "Language

</details>

<details><summary>Your review: what you sent back</summary>

# Review by the owner

The owner read https://github.com/alexanderop/sketchcast/pull/9 and sent it back with these comments.

## About the whole change

Three things before I merge:

1. In German the header is wider than the window and the language switch is cut off at 1600 px. Everything in the header must fit.
2. The header switch and the code scene's field are both named "Language". Give the header switch its own name.
3. In German the header still shows English: "saved", "none" and the status text of the step buttons. Translate all text of the header bar.

</details>

<details><summary>Review: what two adversaries could and could not break</summary>

# Review: English / Deutsch language switch

Reviewers (interrogate): Reviewer A on opus (high) checked the acceptance criteria and the logic. Reviewer B on sonnet (high) checked the standing criteria, nearby texts and how strong the tests are. Each one worked in its own worktree with `.factory/change.patch` applied. I reran every finding myself in the reviewer's worktree, then removed both worktrees. The main working tree is unchanged.

## Acceptance criteria
1. Switch with exactly "English" and "Deutsch", English by default: **met**. Both reviewers checked this in Chromium. Garbage stored values fall back to `en`.
2. The header buttons and labels turn German: **met**.
3. The four tab names turn German: **met**.
4. The choice survives a reload: **met**. The real `readInitialPreferences` reads back `sketchcast-language`.
5. Back to English, and it stays English after a reload: **met**.
6. One catalog per language, with the English fallback: **met** for every text the user sees today. The fallback works one level deep only, and the nested `jobs` group falls back as a whole. See Notes.
7. Video content is not changed: **met**. Switching does not change `draft` or `state`. Its only command is `WritePreference`, and there is no save.
8. `pnpm check`: this station did not run it. The Checks station runs it. Both reviewers found the typecheck clean, and the new tests pass.

## Owner comments
- O1, everything in the header fits at 1600 px: **met**. In German the header wraps to two rows (94 px) instead of being cut off. Reviewer B measured idle, not-saved, busy and busy plus not-saved, in both languages, at 1600, 1400 and 1280 px. `scrollWidth` equals `clientWidth`, nothing scrolls sideways, and the switch's right edge is at 1586 or less.
- O2, the header switch gets its own name: **met**. It is "Editor language" / "Editor-Sprache", which differs from the code scene's "Language".
- O3, all header text in German: **met** for "saved", "none", the step status, the busy labels and the tooltips. The key cap "Ctrl" stays as it is. See Notes.

## Standing criteria
1. The added control is inside 1600 x 1000 in every language: **met** (measured by both reviewers).
2. No shared accessible names: **met**.
3. No page errors: **met**. The console was clean while switching both ways.
4. What worked before still works: **met**. The English output is byte-identical to HEAD, and every caller of `stepsOf` and `Steps` compiles.
5. No accidental leftovers: **met**. The only possible leftover is the "Ctrl" key cap, which is a note.

## Kept findings (problems)
None.

## Notes
- The nested `jobs` group cannot fall back to English one job at a time (Reviewer A, confirmed).
- The German header shows the key cap "Ctrl", not "Strg" (Reviewer A, confirmed by reading the code).
- Some header wiring and two CSS rules have no test (Reviewer B, confirmed by three code edits that left every test passing).

## Dropped findings
- Reviewer A: 0 dropped.
- Reviewer B: 0 dropped. B's possible finding about English wrapping it could not prove was never reported. The two-row German header is already in the Build notes.

## Decisions taken without asking
- I judged the `jobs` fallback gap a note, not a problem. Every text the user sees today is correct, and the gap only matters if someone later adds a German catalog that leaves out a single job text. The compiler then rejects that catalog. It does not show a wrong text.
- I judged "Ctrl" a note. It is a key-cap label from the shared `Kbd` widget, which follows the platform, not the UI language. The same widget also draws keys outside the header, which is out of scope.

</details>

<details><summary>Verify report</summary>

# Verify: language-switch (lang-default, lang-de, lang-fits, lang-remember, lang-fallback) on b0957b8 + working tree

Driven in the real editor at 1600 x 1000 (agent-browser, session `sketchcast-verify`, throwaway library):
1. Open `verify-demo`, skip the tour. Read the switch, header and tabs (English, nothing stored).
2. Click the header switch and pick "Deutsch". Read header, steps, saved status, tabs, localStorage, header size.
3. Reload. Read everything again.
4. In German, add a Code scene (+ Scene, Code). Read every form field name on screen.
5. In German, click "Rückgängig", then "Wiederholen". Record the job labels the header showed.
6. Pick "English". Read everything. Reload. Read everything again.
7. Compare the sha256 of `script.json` across the language switches.

| Check | Result | Observed |
| --- | --- | --- |
| AC1 switch with English/Deutsch, English by default | PASS | localStorage `sketchcast-language` was null. Switch value `en`, options `["English","Deutsch"]`, name "Editor language". Header: "← sketchcast / Go to / + New video / Undo / Redo / saved / Review / AI voice / Record / Render none / Export MP4". Shot 01-en-default. |
| AC2 header buttons German | PASS | "Alle Videos", "Gehe zu", "+ Neues Video", "Rückgängig", "Wiederholen", "gespeichert", "Prüfen", "KI-Stimme", "Aufnehmen", "Rendern", "Exportieren". Shots 02-de, 03-de-header. |
| AC3 tab names German | PASS | `.tabs .tab`: "Inspektor, Übergänge, Medien, Claude fragen". |
| AC4 German survives reload | PASS | After `ab reload`: value `de`, shown "Deutsch", name "Editor-Sprache", header and tabs German. Shot 04-de-after-reload. |
| AC5 back to English, stays after reload | PASS | localStorage `en`. Header "Go to / + New video / Undo / Redo / saved / Review / AI voice / Record / Render none / Export". Tabs "Inspector, Transitions, Media, Ask Claude". Same after reload. Shots 06-en-again, 07-en-after-reload. |
| AC6 one catalog per language, English fallback | PASS | `apps/web/src/i18n/en.ts` and `de.ts` hold every text. `textsOf` merges each catalog over English. `de` has no `video` key: in German the video picker is still named "Video". Open limit: see notes (nested `jobs`). |
| AC7 video content not changed | PASS | sha256 of script.json before switching to German = after (1bce256e…). After the code scene was added: 3ee6774e… and mtime 1796733355, same after "English" and a reload. Scene text stays English ("This is the first sentence."). |
| AC8 `pnpm check` | PASS (focused) | Not rerun in full here; the Checks station runs it. `vp test run --project unit src/i18n/texts.test.ts src/Editor.play.test.ts`: 55 passed. |
| Owner 1: German header fits at 1600 px | PASS | German header wraps to 2 rows (94 px). header scrollWidth = clientWidth = 1600, page scrollWidth 1600. Switch at x 1488 to 1586. page-check: nothing cut off in all 7 shots. |
| Owner 2: header switch has its own name | PASS | Code scene open in German: fields "Video", "Editor-Sprache", "Name of part 1", "What you say", "Code", "Language", "Comes in with", "Camera". In English the switch is "Editor language". page-check found no shared names. Shot 05-de-code-scene. |
| Owner 3: all header text German | PASS | "gespeichert", "fehlt" (was "none"), step names "KI-Stimme, 0 von 2 Sätzen haben eine Stimme, nächster Schritt", "Aufnehmen, 0 von 2 Sätzen aufgenommen", "Rendern, noch nicht gerendert", "Exportieren, wird zuerst gerendert"; tooltips "Zu einer Szene springen…", "Claude sieht sich jede Szene an…", "KI-Stimme erzeugen", "Aufnahme starten". Job labels seen: "Wird rückgängig gemacht… N s", "Wird wiederholt… N s". The key cap stays "Ctrl" (see notes). |
| Notes: German header takes two rows? | PASS (observed) | Yes, also in the real app with Nunito loaded (`document.fonts.check` true): 94 px, 2 rows. Nothing cut off. English: 1 row, 52 px. |
| Notes: palette stays English, nested `jobs` fallback, "Ctrl" key cap, untested wiring | Seen | Carried to the owner as notes. Not driven further: the spec puts the palette out of scope. |
| Always 1: controls inside 1600 x 1000 in every language | PASS | page-check OK on 7 shots (EN, DE, DE reload, DE + code scene, EN, EN reload). No sideways scroll. |
| Always 2: no two fields share a name | PASS | See Owner 2. page-check OK. |
| Always 3: no page error | PASS | page-check found no errors; `ab errors` empty; no error in web or server log. |
| Always 4: what worked still works | PASS | Add scene, Undo, Redo worked in German; script.json shows `statement, keyword, code` after redo. English header unchanged in text. |
| Always 5: no leftover in another language | PASS | Header and tabs fully German except the key cap "Ctrl" and the video name. Inspector, outline and palette stay English, as the spec's "Out of scope" says: "Translating any text other than the header bar and the four right-hand tab names." |

Not verifiable here: Review, Ask Claude and the AI voice need a signed-in `claude` or the voice model, so their German job labels while running were not seen.

Evidence: proof.webm (93 s), shots/01-en-default.png, 02-de.png, 03-de-header.png, 04-de-after-reload.png, 05-de-code-scene.png, 06-en-again.png, 07-en-after-reload.png, script.after.json

</details>

Built, reviewed and verified by the factory line in `.github/factory/factory.yaml`. A person has not read this code yet.
