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
