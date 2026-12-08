Closes #11

## Needs your decision

The stations saw these and could not settle them. Read them before you merge.

- **`wordsOf` in shift.ts still splits on whitespace on its own** (Review). `packages/core/src/scenes/shift.ts:7` has `export const wordsOf = (text: string): string[] => text.split(/\s+/).filter(Boolean);`. It is the same on HEAD. It returns the words without counting them, for `shiftPlan` and `matchUnits`, which match words between an old sentence and a new one. The spec excludes it: "Other uses of splitting on whitespace that do not count the words of a spoken sentence". Someone who searches for the counting rule will still find it. No change is needed unless the owner wants one shared word splitter as well.
- **Program and voice fallback lengths are not covered by any test** (Review). `packages/core/src/program.ts` (`estimateSeconds(line.say)` for a line with no clip) and `packages/core/src/voice.ts` `draftVoice` (`length: estimateSeconds(line.say)`) are not run by any test. Replacing both with `length: 1` leaves the core suite green: `cd packages/core && pnpm exec vp test run --config ../../vite.config.ts --dir .` printed `Test Files 16 passed (16) Tests 153 passed (153)`. The same mutation on HEAD's inline formula also passes (15 files, 147 tests), so this gap predates the change. Today only the shared `estimateSeconds` is pinned, by `sentence.test.ts` and the server test. If one of these call sites stopped calling it, nothing would catch it.
- **Teleprompter fallback now uses the shared estimate** (Plan). Spec criterion 2 says the teleprompter fallback must use the shared estimate. Today `apps/web/src/Teleprompter.ts:139` `draftSeconds` computes `line.seconds || line.say.split(/\s+/).length / 2.7`, with no trim and no 1.2 floor. The plan follows the spec (`line.seconds || estimateSeconds(line.say)`). The draft length therefore changes in one edge case. It needs both conditions:
- `line.seconds` is 0 or NaN. That happens only when ffprobe measures a voice clip as under 0.05 s or as `N/A`. A line with no voice always gets the server estimate, which is at least 1.2.
- The sentence has three words or fewer, or has spaces at either end.

In that case the teleprompter's target time and follow pacing use 1.2 s (or the trimmed count) where it used to use words/2.7 (for example 0.37 s for "Hi"). No existing test covers that case. The refactoring rule would have kept this copy as it is. The spec named it, so the plan does not. If the owner wants no change at all, revert that one line to its old formula and keep only the shared `WORDS_PER_SECOND`.
- **Web checks on whether a draft scene has steps are not routed through the stepped-type list** (Plan). Spec criterion 3 says every place that decides whether a scene has steps reads the shared list. Five web places decide by whether the draft scene has a `steps` field, not by its type:
- `scenes.ts:338` `sentencesOf`
- `Palette.logic.ts:59`
- `Editor.inspector.ts:135`
- `Editor.audition.ts:27`
- `Place.logic.ts:1054-1055`

The web draft is loose (`Draft.ts:21`: any `type` string, optional `steps`). A type check would give a different result for a draft whose `steps` disagrees with its type, for example a sketch with no steps yet. The plan leaves these five places as they are, so behavior does not change. The core decisions and the web form's say-field check do read the list. If the owner wants the five places to read the list too, that is a behavior change for malformed drafts and belongs in a separate change.

## Why
The editor, the server and the command line each had their own copy of three things: the sentence word counter, the speaking-pace length estimate and the list of scene types that speak once per step. A new module, `packages/core/src/sentence.ts`, now holds all three, and every caller uses it. Users should see no difference.

## What changed
- New `sentence.ts` in core. It holds `wordsIn`, `estimateSeconds` (at least 1.2 s, otherwise words / 2.7), `WORDS_PER_SECOND`, `hasSteps` and `spokenOf`. The pace and the floor are each written once. The stepped list is written once, and the compiler rejects any type in it whose scene has no steps.
- Check, advice, speech, program, voice, reference, the server estimate, the web word counter, the teleprompter fallback and the scene form's say field now use it. Each old copy is gone. The server and `scenes.ts` re-export the shared function, so their importers do not change.
- New tests:
  - Unit tests for the shared module. They cover the counter, the estimate and the stepped list, and check the list against every catalog example.
  - Four pinning tests. Each passed on the old code before anything moved. They cover one line per step, the word limit on each step, advice on each step sentence, and no scene-level say field on a stepped scene in the form.
  - A teleprompter test for a line with no measured voice. It expects 1.2 s for "Hi" and for " a b ", and the measured length when there is one. It fails on the old teleprompter formula (0.37 s for "Hi").

## Scope
This covers every place that counts the words of a spoken sentence, estimates its length before a voice exists, or decides by scene type whether a scene has steps. Some whitespace splits stay as they are because they do not count the words of a spoken sentence. Examples are folder names, titles, search queries and cutting text to N words. The spec puts these out of scope: "Other uses of splitting on whitespace that do not count the words of a spoken sentence".

Five web places decide by whether a draft has `steps`, not by its type. They stay as they are, because changing them would change behavior for malformed drafts. The notes already cover this. The scene list that `pnpm video schema` prints stays as written-out text, so its output does not change.

Two changes from the plan:
- `hasSteps` uses `STEPPED.some(...)` instead of `(STEPPED as ReadonlyArray<string>).includes(...)`. This avoids a cast and gives the same result.
- `spokenOf` has no doc comment, because its name already says what it does.

## Tradeoffs
The teleprompter fallback now uses the shared estimate, as spec criterion 2 asks. The rejected alternative was to keep its old formula (no trim, no floor). The result is different only in one case: a recorded clip measures 0 s or cannot be measured, and the line has three words or fewer or has spaces at either end. A test now pins this case.

## Blast Radius
The change touches scene checks, advice, voice timing, and the editor's word counter and say field. The risk is low:
- For all five videos in `videos/`, the output of `pnpm video <name> check` is the same as before, byte for byte. So is the output of `pnpm video schema`.
- Existing tests pass unchanged, and `pnpm check` passes.

## Verification

- The verify station drove the change in the real editor and recorded it. Its report is below.
- `pnpm check` passed on the line.
- Two reviewers on different models tried to break the change. Every finding that a run proved was fixed.

## How it was made

<details><summary>Spec: what done means</summary>

## Goal
Put the word count of a sentence, the speaking-pace estimate of its length, and the list of scene types that have one sentence per step in one shared place, and use that place in the editor, the server and the command line. Nothing a user sees changes.

## Acceptance criteria
1. There is one shared word counter. The editor (web app), the server and the core package (check, advice, rules, program, voice and the other users in `apps/` and `packages/core/`) all call it. No other copy of the "trim, split on whitespace, drop empty, count" rule is left for counting the words of a spoken sentence. Source check: searching `apps/` and `packages/` for that rule in non-test code finds only the shared definition.
2. There is one shared length estimate for a sentence with no recorded voice: at least 1.2 seconds, otherwise words divided by 2.7. The server's `estimateSeconds`, the program's `estimate`, the voice fallback length and the teleprompter fallback all use it. The pace (2.7) and the floor (1.2) are each written once in non-test code. The teleprompter keeps its current behaviour when the line has a recorded length.
3. There is one shared list of the scene types that have one sentence per step ("sketch", "diagram", "blocks", "canvas"). Every place in non-test code that decides "does this scene have steps with their own sentences" reads that list. Adding a type to it in one place is enough for those decisions.
4. Same results as before. For a sample sentence the word counter in the scene form shows the same number as before, the timeline shows the same scene lengths as before, and `pnpm video showcase check` prints the same messages and advice as before the change. Existing tests for these (for example `estimateSeconds("Hi")` is 1.2) pass unchanged.
5. The shared code has a unit test that covers the counter (empty text, extra spaces, normal text), the estimate (the floor and the 2.7 pace) and the list of stepped scene types.

## Out of scope
- Any change to the speaking pace, the floor or the list of stepped types.
- Any change to what a user sees, to messages, or to the script format.
- Other uses of splitting on whitespace that do not count the words of a spoken sentence (for example making a folder name or a title from the first few words, or cutting a text to N words).

</details>

<details><summary>Plan</summary>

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

Leave these alone: `shift.ts` `wordsOf`, `align.ts` `normalize`, `diagrams.ts:24`, `thumbnail.ts:16`, `Layers.logic.ts:103`, `App.logic.ts:187`, `Editor.logic.ts:245` and `VideoSettings.ts:359`. The spec puts them out of scope: "Other uses of splitting on whitesp

</details>

<details><summary>Review: what two adversaries could and could not break</summary>

# Review, round 2

Reviewers:
- Reviewer A (opus, high): the logic, the acceptance criteria and the rework problem.
- Reviewer B (sonnet, high): the standing criteria, copies left elsewhere, and the strength of the new test.

Each reviewer worked in its own worktree under `.claude/worktrees/` with `.factory/change.patch` applied. I removed both worktrees afterwards. The working tree is unchanged.

Round 2 rule: a problem is only (a) the problem in `.factory/rework.md`, still not fixed, or (b) a failure that the round-2 fix caused. The round-2 fix adds one test to `apps/web/src/Teleprompter.story.test.ts`.

## Rework problem from round 1
**"Teleprompter fallback's new floor is not pinned by any test": fixed.**

The new test is "paces a sentence with no measured voice at no less than 1.2 seconds". It expects these results:
- 1.2 for "Hi" with `seconds: 0`.
- 1.2 for " a b " with `seconds: 0`.
- 0.4 for "Hi" with `seconds: 0.4`.

I reran the exact command from rework.md in Reviewer A's worktree. It reverts the line to the HEAD formula, then runs the teleprompter tests:

```
sed -i -E 's#line\.seconds \|\| estimateSeconds\(line\.say\)#line.seconds || line.say.split(/\\s+/).length / 2.7#' apps/web/src/Teleprompter.ts
cd apps/web && pnpm exec vp test run --project unit src/Teleprompter.story.test.ts
```

It printed:

```
× paces a sentence with no measured voice at no less than 1.2 seconds
AssertionError: expected 0.37037037037037035 to equal 1.2
Tests  1 failed | 38 passed (39)
```

After I restored the line, the output was `Tests 39 passed (39)`.

Both reviewers also tried other wrong versions of the line. A test failed for every one:
- no floor
- no trim (fails on " a b ": 1.48 ≠ 1.2)
- `??` in place of `||`
- ignoring `seconds`
- `Math.max(seconds, estimate)`

## Acceptance criteria
1. One shared word counter: **met.** Round 1 found it met, and this round's change does not touch it. Reviewer B searched non-test code again and found no copy of the counting rule.
2. One shared estimate: **met.** 2.7 and 1.2 are each written once in non-test code. The teleprompter keeps `line.seconds ||`, and a test now pins its floor.
3. One shared list of stepped types: **met** for the decisions made by type. The five web checks that look for a `steps` field are already in the notes.
4. Same results as before: **met.**
   - Reviewer A compared old and new code on odd inputs: "", blank, tabs, padded text, NBSP, U+3000, zero-width space, 20,000 random strings, and seconds of 0, NaN, 0.4 and -1.
   - The only differences are in the teleprompter fallback, when `seconds` is 0 or NaN and the line is short or padded. Spec criterion 2 asks for this, and the notes already cover it.
   - `hasSteps` gives the same answer as the old check, also for "Sketch", "sketch ", "toString" and "constructor".
5. Unit test for the shared code: **met.** `sentence.test.ts` is unchanged since round 1.

## Standing criteria
1. Controls inside 1600 x 1000: **met.** The change adds and moves no control.
2. No shared accessible names: **met.** The change adds no field.
3. No page error: **met.**
   - `sentence.ts` has only type imports.
   - The web unit tests passed: 72 files, 980 tests.
   - The web browser tests passed: 16 files, 88 tests. The only error printed was a proxy ECONNREFUSED, because the test harness has no media server running.
   - The web typecheck and build passed.
4. What worked before still works: **met.** The core tests (153) and the server tests (56) pass. Reviewer A saw `pnpm check` fail once, but the cause was the shared machine: a port clash and an out-of-memory kill. Both tasks passed when rerun alone.
5. No text left in another language or style: **met.** The change shows no new text.

## Kept findings
None.

## Notes
- `shift.ts` `wordsOf` looks like the counter rule. Reviewer B found it, and I confirmed it is unchanged from HEAD. It is out of scope (see notes).

## Dropped findings
- Reviewer A: 0 findings, 0 dropped.
- Reviewer B: 1 finding (`wordsOf`). It is kept as a note, not as a problem. The spec excludes it with "Other uses of splitting on whitespace that do not count the words of a spoken sentence". It is also not something the round-2 fix caused.

</details>

<details><summary>Rework: what was sent back to the builder</summary>

# Round 1: sent back by Review

## Teleprompter fallback's new floor is not pinned by any test

Where: `apps/web/src/Teleprompter.ts:141 (test: apps/web/src/Teleprompter.story.test.ts "counting in")`

The change makes `draftSeconds` return `line.seconds || estimateSeconds(line.say)` (spec criterion 2). For an unrecorded line of 3 words or fewer, this gives 1.2 where HEAD gave words/2.7 (0.37 for "Hi"). It is the one behavior this change alters on purpose, and no test can see it. Revert the line to the HEAD formula and every test still passes:

```
sed -i -E 's#line\.seconds \|\| estimateSeconds\(line\.say\)#line.seconds || line.say.split(/\\s+/).length / 2.7#' apps/web/src/Teleprompter.ts
cd apps/web && pnpm exec vp test run --project unit src/Teleprompter.story.test.ts
```
Output:
```
 Test Files  1 passed (1)
      Tests  38 passed (38)
```
Required: a test fails. The only fallback assertion (`[2, 6/2.7]` in the "counting in" story) uses a 6-word line, which is above the floor. The fix is to add a case with `seconds: 0` and a short or padded `say`, for example "Hi" or " a b ", that expects `draftSeconds` to be 1.2. That follows criterion 2, and the old formula then fails it.

</details>

<details><summary>Verify report</summary>

# Verify: shared sentence helpers (refactoring), round 2, on c3049c6 + staged change

This is a refactoring. Nothing a user sees should change. I drove the journeys that run through the changed code: the scene form's word counter and say field (`inspector-fields`, `outline-scenes`), the timeline lengths, the teleprompter, and `pnpm video … check` (`cli-check-and-stills`). For "same as before", I ran the unchanged code (HEAD, in a separate git worktree on ports 4491/4492) against the same throwaway library and compared.

Driven (recorded in proof.webm, 98 s, two recordings joined; see note at the end):
1. Open `verify-demo`. Click scene 1's sentence text to select it.
2. Type `  Signals   track who reads them ` into **What you say**, press Tab.
3. Type an 11-word claim into **Claim**, press Tab. Then type `Fixed claim.`, press Tab.
4. **+ Scene** → **Diagram Hand-drawn, built in steps**.
5. Open `showcase` (address bar) and look at the timeline.
6. Reopen the browser with a fake microphone. Open `showcase`, click **Record** on part 1, press Space, watch it count in and follow.

## Acceptance criteria (the journeys)

| Check | Result | Observed |
| --- | --- | --- |
| Scene form word counter is the same as before (plan: "Verify must check" 1) | PASS | Label reads `What you say 5 / 26 words` for `  Signals   track who reads them `. HEAD uses the same rule (trim, split, drop empty), so 5 there too. `script.json` scene 0 `"say":"  Signals   track who reads them "`. Shot 02. |
| Claim limit still counts words | PASS | `11 / 8 words`, `The statement has 11 words. Use at most 8.`, `not saved: fix the marked fields`; file kept `One claim.`. After the fix the file has `"text":"Fixed claim."`. Shot 03. |
| A diagram/sketch scene shows per-step says and no scene-level say (plan: "Verify must check" 1) | PASS | New scene type in file is `sketch` with `steps[0].say`. Inspector has `Step 1 says` and no `What you say` textbox. Shot 04. |
| Timeline shows the same scene lengths as `main` for showcase (plan: "Verify must check" 2) | PASS | Scene columns, sentence clips and total `00:45:10` are byte-identical between this change and HEAD at 1600x1000 (`compare/tl-base.json` = `compare/tl-new.json` = `compare/tl-drive.json`). Also identical for `effect-ui` (06:09:26, mixed code/shot/clip/sketch/statement scenes) and `webmcp` (01:38:17). Shot 05. |
| Teleprompter opens and counts in with no page error (plan: "Verify must check" 2) | PASS | Record on part 1 opens it, mic level moves. Space shows a big `3`, then `REC 6.6 s / about 9 s` with the first sentence lit. 9 = round((7+6+6)/2.7 + 3×0.5), the same as HEAD. `window` error/unhandledrejection log: `[]`. Shots 06–11. |
| `pnpm video <name> check` prints the same messages and advice as before | PASS | Output and exit code identical to HEAD for `showcase`, `effect-ui`, `webmcp`, `bla` (real `videos/`, read only) and for `verify-demo` and `verify-broken` in the throwaway library. `verify-broken`: `Scene 1 (statement): the statement has 11 words. Use at most 8.`, exit 1. `showcase`: `Script ok: 5 parts, 8 scenes, 13 sentences.` plus 7 advice lines. Files in `compare/`. |
| `pnpm video schema` | PASS | exit 0, `schema.txt` written. |
| Round-2 rework: the teleprompter floor is pinned by a test | PASS | In a separate worktree with the change applied: `Teleprompter.story.test.ts` 39 passed. With `draftSeconds` put back to `line.say.split(/\s+/).length / 2.7`: `1 failed | 38 passed`, `AssertionError: expected 0.37037037037037035 to equal 1.2`. |

## Source checks (not driven)

- Criterion 1: non-test `split(/\s+/)` left in `apps/` and `packages/`: `sentence.ts` (the shared one), and title/folder/query/wrap/normalize/`slice(0, N)` uses (Editor.logic, Layers.logic, VideoSettings, App.logic, thumbnail, reference `queryOf`, align `normalize`, diagrams `wrap`, shift `wordsOf`). None counts the words of a spoken sentence.
- Criterion 2: `2.7` and `1.2` (as the pace/floor) appear once each, in `packages/core/src/sentence.ts`.
- Criterion 3: core (`rules`, `advice`, `speech`) and the web scene form read the shared list. The five web places that decide by the draft's `steps` field (`scenes.ts sentencesOf`, `Palette.logic`, `Editor.inspector`, `Editor.audition`, `Place.logic`) still do; this is already an owner note from the Plan station.
- Criterion 5: `sentence.test.ts` covers empty, spaces, normal text, the floor, 2.7, and the stepped list.

## Always true

| Check | Result | Observed |
| --- | --- | --- |
| 1. Controls inside 1600x1000, no sideways scroll | PASS | page-check OK on all 11 shots. The change adds or moves no control. |
| 2. No two fields in different areas share a name | PASS | page-check OK on all shots. |
| 3. The page throws no error | PASS | page-check found none; the error listener in the teleprompter drive stayed `[]`; web.log has 0 lines with "error". |
| 4. What worked before still works | PASS | Edit saves, limit refusal, add scene, timeline, teleprompter, CLI check: all as the feature map says and as HEAD does. |
| 5. No text left in another language or style | PASS | The change shows no new text. |

Not verified, as the skill says: AI voice, Whisper, Claude actions, Render/Export.

Evidence: proof.webm (98 s), shots/01-start … 11-closed, script.after.json, schema.txt, compare/ (HEAD vs change: CLI outputs and timeline dumps).

How the recording was made: the first part (steps 1–5, 68 s) ran in the normal session. Headless Chrome has no microphone, so the teleprompter only said "The browser could not open a microphone". I stopped that recording, reopened the same session with `--args "--use-fake-ui-for-media-stream,--use-fake-device-for-media-stream"`, recorded step 6 (30 s), and joined the two with ffmpeg.

</details>

Built, reviewed and verified by the factory line in `.github/factory/factory.yaml`. A person has not read this code yet.
