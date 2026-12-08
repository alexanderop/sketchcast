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
