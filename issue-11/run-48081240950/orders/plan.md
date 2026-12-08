# Plan: one shared place for a sentence's words, its estimated length, and the stepped scene types

Playbook: refactoring. I ran `how` on its simple path: I read the code myself, then one read-only explainer cross-checked it and found two copies I had missed (`SceneForm.ts:154` and `Editor.audition.ts:27`). I ran no `architect` phase B and spawned no design runners. The case: a refactoring with one public surface (one new core module). There is no saved shape and there are no two competing designs.

Rejected design: putting the helpers in `packages/core/src/pace.ts` or `types.ts`. pace.ts is about how long a move takes, and types.ts holds types. The spec asks for "one shared place" for a body of knowledge about spoken sentences, so it gets its own small module. `speech.ts` cannot hold it, because it imports `node:crypto` and the web app imports this module.

## Data shape

New module `packages/core/src/sentence.ts`. It imports only types from `./types.ts`, so the browser can load it. It has no new saved shape.

```ts
import type { Scene, Spoken } from "./types.ts";

export const WORDS_PER_SECOND = 2.7;          // the speaking pace, written once
const SHORTEST = 1.2;                          // the floor, written once (not exported)

export const wordsIn = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;
export const estimateSeconds = (say: string) => Math.max(SHORTEST, wordsIn(say) / WORDS_PER_SECOND);

const STEPPED = ["sketch", "diagram", "blocks", "canvas"] as const satisfies ReadonlyArray<Scene["type"]>;
type SteppedScene = Extract<Scene, { readonly type: (typeof STEPPED)[number] }>;
export const hasSteps = (type: string) => (STEPPED as ReadonlyArray<string>).includes(type);
const isStepped = (scene: Scene): scene is SteppedScene => hasSteps(scene.type);
/** The sentences a scene speaks: each of its steps, or the scene itself. */
export const spokenOf = (scene: Scene): ReadonlyArray<Spoken> => (isStepped(scene) ? scene.steps : [scene]);
```

The list is the single source. `Extract<Scene, ...>` makes the compiler reject a type in the list whose scene has no `steps`. `hasSteps` serves callers that hold only a type string (the web form). `spokenOf` serves the core callers that hold a typed `Scene`. It replaces the same four-way ternary in four places.

## Approach

Delete each copy, then point its callers at `sentence.ts`. Most copies give the same output for every input, so they are replaced outright:

- `rules.ts:18`, `advice.ts:6` and web `scenes.ts:335` are the exact rule.
- `reference.ts:150` (`split + filter(Boolean)`, with no trim) gives the same count, because `filter(Boolean)` drops the empty pieces that trim would remove.
- The estimates in the server (`videoState.logic.ts:7`), `program.ts:45` and `voice.ts:124` use `trim().split(/\s+/).length` with no filter. That count differs from `wordsIn` only for an empty or blank string: 1 instead of 0. Both give 1/2.7 or 0, which is under the 1.2 floor, so the result is 1.2 either way. The output is identical for every input.
- `advice.ts:182` `words(say) / 2.7 + 1` is a different formula (a pause per sentence, no floor). It stays a formula of its own. It only reads `WORDS_PER_SECOND` in place of the written-out 2.7, so the output is the same. The report pace `3.3` and `+ 0.3` stay as they are.
- The four core stepped decisions (`speech.ts:47`, `advice.ts:22`, `advice.ts:96`, `rules.ts:335`) and the web form's say-field check (`SceneForm.ts:154`, a type check on a string) are type checks on the same four names. They read the list and give the same output.

Two places are not straight swaps.

1. **The teleprompter fallback** (`Teleprompter.ts:139`, `line.seconds || line.say.split(/\s+/).length / 2.7`) has no trim and no floor. Spec criterion 2 names it and says to use the shared estimate. It keeps its current behavior "when the line has a recorded length". I follow the spec: `line.seconds || estimateSeconds(line.say)`. The `||` gate stays, so any line with a non-zero length is unchanged.
   - The output changes only when `line.seconds` is 0 or NaN **and** the sentence has three words or fewer, or has spaces at either end. `line.seconds` is 0 or NaN only for a voice clip that ffprobe measures as under 0.05 s or as `N/A`. A line with no voice always gets the server estimate, which is at least 1.2.
   - The refactoring rule says a copy that floors differently stays as it is. The spec overrides it here by name. This is raised as a note for the owner.
2. **The web checks that look at whether `steps` is present** stay as they are, and they do not read the list:
   - `scenes.ts:338` `sentencesOf`
   - `Palette.logic.ts:59`
   - `Editor.inspector.ts:135`
   - `Editor.audition.ts:27`
   - `Place.logic.ts:1054-1055`

   They read the loose draft data (`Draft.ts:21`: `type: string`, `steps` optional). For a draft whose `steps` disagrees with its `type`, they give a different output from a type check. The refactoring rule allows a shared function to replace only copies with the same output for every input. These checks ask "does this draft carry steps", not "does this type have steps". This is raised as a note for the owner.

`catalog.ts:353` (the schema prose, "sketch", "diagram", "blocks" and "canvas" scenes have "steps"...) is text that `pnpm video schema` prints, not a decision. It stays written out, so `pnpm video schema` prints the same text.

## Behavior that must not change

What a user or a caller can see today, and what pins it:

| Behavior | Pinned by today |
|---|---|
| `estimateSeconds("Hi") === 1.2`, 27 words → 10 | `apps/server/src/video/videoState.logic.test.ts` "gives a short sentence a floor and a long one about 2.7 words a second" (imports from `./videoState.logic.ts`, so that path must keep exporting it) |
| Form word counter (`wordsIn`) | `apps/web/src/VideoSettings.scene.test.ts` "starts the thumbnail from its words…" (`0 / 5`, `3 / 5`) |
| Teleprompter draft lengths `[2, 6/2.7]` | `apps/web/src/Teleprompter.story.test.ts` "counting in" |
| Reference words per minute | `packages/core/src/reference.test.ts` "turns a length, the words and the cuts into the numbers of a reference" |
| Advice length formula (`/2.7 + 1`) | `packages/core/src/rules.test.ts` "a video made only as a Short is held to under a minute", and the article-recap length test |
| Web presence checks (unchanged code) | `Palette.logic.test.ts` "joins the sentences of every step…", `Place.logic.test.ts` "puts each chip at the second its move happens…" |

No test pins the following today. Step 1 adds tests for them **before any code moves**. Each test must pass on the current code.

- `speech.ts` `linesOf` giving one line per step of a stepped scene.
- `rules.ts` checking the word limit on each step's say.
- `advice.ts` judging each step sentence.
- The scene form hiding the scene-level say field for stepped types.

`program.ts` `estimate` and `voice.ts` `draftVoice` need `fs` and are not unit-tested. Their formula is character for character the server's `estimateSeconds`, which is pinned. The new `sentence.test.ts` pins the shared function they move to.

## Target shape

**Deleted:**
- `const words = …` in `packages/core/src/rules.ts:18` and in `packages/core/src/advice.ts:6`.
- `const estimate = …` in `packages/core/src/program.ts:45`.
- The inline estimate in `packages/core/src/voice.ts:124`.
- The body of `estimateSeconds` in `apps/server/src/video/videoState.logic.ts:7`.
- `export const wordsIn = …` in `apps/web/src/scenes.ts:335`.
- The inline split count in `packages/core/src/reference.ts:150`.
- The four-way `type === "sketch" || …` ternaries in `speech.ts:46-52`, `advice.ts:21-28`, `advice.ts:95-101` and `rules.ts:334-340`.
- The four negated type checks in `apps/web/src/SceneForm.ts:154-158`.
- The written-out `2.7` in `advice.ts:182` and in `Teleprompter.ts:140`.

**Added:** `packages/core/src/sentence.ts` and `packages/core/src/sentence.test.ts`.

**Calls afterwards:**
- core `rules.ts` and `advice.ts` call `wordsIn` and `spokenOf`; `advice.ts` also reads `WORDS_PER_SECOND`.
- `speech.ts` calls `spokenOf`.
- `program.ts` and `voice.ts` call `estimateSeconds`.
- `reference.ts` calls `wordsIn`.
- server `videoState.logic.ts` re-exports `estimateSeconds` from core, and `VideoStateReader.ts` stays unchanged.
- web `scenes.ts` re-exports `wordsIn` next to `LIMITS`, so its six importers stay unchanged.
- web `Teleprompter.ts` calls `estimateSeconds`.
- web `SceneForm.ts` calls `hasSteps`.

## Files

Order: baseline and pinning tests first, then deletions with their swaps, then the docs.

0. **Baseline (no file change).** Before any edit, run `pnpm video <name> check` for every folder in `videos/` (`bla`, `effect-ui`, `effect-ui-save`, `showcase`, `webmcp`). Save each output to a file outside the repo, for example `/tmp/before-<name>.txt`. Also save `pnpm video schema` output to `/tmp/before-schema.txt`.
1. **Pinning tests on the current code.** These are listed under Tests as T1 to T4. Run them and see them pass before moving anything.
2. **`packages/core/src/sentence.ts` (new).** As in Data shape. Start with a short header comment saying what the module owns. Keep `SHORTEST` and `STEPPED` unexported. If `isStepped(scene)` does not narrow under `effect-tsgo`, keep the scene-level guard as shown. Do not cast.
3. **`packages/core/src/rules.ts`.**
   - Delete line 18 and import `{ spokenOf, wordsIn }` from `./sentence.ts`.
   - Rename every call `words(` to `wordsIn(`: about 30 calls, on labels, quotes, the thumbnail and says. Rename call sites only. Leave `LIMITS.*Words` and other names alone.
   - Replace `const spoken = scene.type === "sketch" || … ? scene.steps : [scene]; for (const item of spoken)` at 334-340 with `for (const item of spokenOf(scene))`.
4. **`packages/core/src/advice.ts`.**
   - Delete line 6. Import `{ spokenOf, WORDS_PER_SECOND, wordsIn }` and rename `words(` to `wordsIn(`.
   - Lines 21-28 become `scenes.flatMap((scene) => spokenOf(scene).map((step) => step.say))`.
   - Lines 95-101 become `const said = spokenOf(scene).map((step) => step.say);`.
   - Line 182 becomes `wordsIn(say) / WORDS_PER_SECOND + 1`. Keep `3.3` and `+ 0.3`.
5. **`packages/core/src/speech.ts`.** Replace the ternary at 46-52 with `spokenOf(item).forEach(…)`. Drop the `Spoken` type import if it becomes unused.
6. **`packages/core/src/program.ts`.** Delete line 45 and import `estimateSeconds` from `./sentence.ts`. Line 62 becomes `estimateSeconds(line.say)`.
7. **`packages/core/src/voice.ts`.** Line 124 becomes `length: estimateSeconds(line.say)`, with the import.
8. **`packages/core/src/reference.ts`.** Line 150 becomes `const words = wordsIn(text);`, with the import.
9. **`apps/server/src/video/videoState.logic.ts`.** Replace line 7 and its comment with `export { estimateSeconds } from "@sketchcast/core/sentence";`. `VideoStateReader.ts` and the test keep importing from `./videoState.logic.ts`.
10. **`apps/web/src/scenes.ts`.** Delete line 335. Import `wordsIn` from `@sketchcast/core/sentence` and re-export it beside `LIMITS` (`export { LIMITS, wordsIn };`). Leave `sentencesOf` at 337-338 as it is.
11. **`apps/web/src/Teleprompter.ts`.** `draftSeconds` becomes `line.seconds || estimateSeconds(line.say)`, with the import from `@sketchcast/core/sentence`.
12. **`apps/web/src/SceneForm.ts`.** Replace the four `type !== …` lines at 154-157 with `!hasSteps(type) && sayField(h)`, with the import.
13. **`docs/primitives.yaml`.** Add `packages/core/src/sentence.ts` to the `voice` primitive's `code` list. Add one sentence to its summary: "sentence.ts counts a sentence's words, estimates its length before there is a voice, and names the scene types that speak one sentence per step."

Leave these alone: `shift.ts` `wordsOf`, `align.ts` `normalize`, `diagrams.ts:24`, `thumbnail.ts:16`, `Layers.logic.ts:103`, `App.logic.ts:187`, `Editor.logic.ts:245` and `VideoSettings.ts:359`. The spec puts them out of scope: "Other uses of splitting on whitespace that do not count the words of a spoken sentence (for example making a folder name or a title from the first few words, or cutting a text to N words)."

## Tests

Pinning tests (step 1). Each one passes before the move and after it:

- **T1** `packages/core/src/rules.test.ts`, "gives every step of a stepped scene its own line". Build a video with one part holding a sketch scene with two steps and a statement scene. Assert that `linesOf(video)` gives three lines, with `step` values `[0, 1, 0]` and the step's `say` on each line.
- **T2** `packages/core/src/rules.test.ts`, "holds each step's say to the word limit". Take a canvas (or blocks) scene whose second step's `say` has `LIMITS.sayWords + 1` words. Assert that `checkVideo` reports `Keep a "say" to ${LIMITS.sayWords} words`, and that a statement scene of the same length reports it too.
- **T3** `packages/core/src/advice.craft.test.ts` (or `rules.test.ts` next to the other `advise` tests), "judges each step sentence of a diagram on its own". Give a diagram scene a step `say` of 19 words. Assert that `advise` returns the `Scene 1: a sentence of 19 words holds the picture still` advice.
- **T4** `apps/web/src/SceneForm.scene.test.ts`, "a stepped scene has no say field of its own". Mount the form with a diagram scene (a fixture already exists in this file). Assert that `field("say")` is absent, then check that it is present for the code scene. Skip T4 if a test in this file already asserts both.

New tests for the shared module (criterion 5). Put them in `packages/core/src/sentence.test.ts`:

- "counts the words of a sentence": `wordsIn("")` is 0, `wordsIn("   ")` is 0, `wordsIn("  two   words ")` is 2, `wordsIn("one two\tthree\nfour")` is 4.
- "gives a short sentence the floor and a long one 2.7 words a second": `estimateSeconds("")` is 1.2, `estimateSeconds("Hi")` is 1.2, 27 words gives 10, and 6 words gives `6 / 2.7`, which is above the floor.
- "speaks one sentence per step in sketch, diagram, blocks and canvas scenes": over `SCENES` from `./catalog.ts`, collect the types where `spokenOf(entry.example)` is not `[entry.example]`. Assert that the set equals `{"sketch", "diagram", "blocks", "canvas"}`. For a stepped example, assert that `spokenOf(example)` is `example.steps`. Also assert that `hasSteps` is true for those four strings and false for `"statement"` and `"code"`. Write the assertions inside one `it`, because lint rule `no-test-in-loop` forbids `it` in a loop. `it.each` is fine.

Criterion 4, as a check rather than a file: after the move, run `pnpm video <name> check` for every video and `pnpm video schema`. `diff` each against the `/tmp/before-*` files. Each diff must be empty. Then run the existing tests listed under "Behavior that must not change", unchanged:

```
pnpm --filter @sketchcast/core test
pnpm --filter @sketchcast/server test
```

plus the four web test files.

Criteria 1 to 3, as source checks (the builder runs them; the reviewer reruns them):

- `rg -n -g '!*.test.*' 'split\(/\\s\+/\)' apps packages` lists only `sentence.ts` and the out-of-scope uses named above.
- `rg -n -g '!*.test.*' '2\.7\b' apps packages` shows the pace only in `sentence.ts`.
- `rg -n -g '!*.test.*' 'Math.max\(1\.2' apps packages` shows only `sentence.ts`.
- `rg -n -g '!*.test.*' -e 'type === "diagram" \|\|' -e 'type !== "diagram"' apps packages` finds nothing.

## Risks

- **Narrowing in `spokenOf` may not compile.** A guard on `scene.type` does not narrow `scene`. Closed by the scene-level guard `isStepped`. The builder must not use a cast.
- **An unused import breaks lint.** `speech.ts` may no longer use `Spoken`. The builder runs `pnpm check`.
- **The rename in `rules.ts` could catch other names.** Rename only the `words(` calls, which T2 and the existing `rules.test.ts` cover.
- **The browser cannot load a node module.** `sentence.ts` must import nothing at runtime (type-only import). The web tests that load `scenes.ts`, `Teleprompter.ts` and `SceneForm.ts` close this.
- **The teleprompter edge-case change.** Described under Approach, and raised as a note for the owner.
- Verify must check: the scene form shows the same word counter as before for a sample sentence. For example, typing "  Signals   track who reads them " in a scene's "What you say" shows `5 / N words`. A diagram or sketch scene still shows its per-step says and no scene-level say field.
- Verify must check: the timeline shows the same scene lengths as on `main` for the showcase video, and the teleprompter opens and counts in with no page error.
- The change adds and moves no control, so standing criteria 1 and 2 are not affected. No visible text changes, so criterion 5 is not affected.
