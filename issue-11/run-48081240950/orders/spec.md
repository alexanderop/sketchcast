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
