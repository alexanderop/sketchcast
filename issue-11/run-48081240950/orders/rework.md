# Rework after round 1

Review sent these problems back. Fix every one.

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
