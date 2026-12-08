# Review: target length per video

Two reviewers ran in separate worktrees with the change applied: Reviewer A (opus) and Reviewer B (sonnet). I reran every finding in the reviewer's worktree. I did not run `pnpm check`.

## Acceptance criteria
1. The "Target length (seconds)" field is in the "Video" section, empty with no target, and fully visible at 1600 x 1000: **met**. B measured it at 1600 x 1000: x 51–381, y 206–240, with no sideways scroll. The scene and browser tests also cover it.
2. 90 is saved as a top-level field and still shows after a reload: **met**. A ran the real server `Editor.saveScript`/`getVideo`. The file had `"targetSeconds": 90` and read back as 90. The Draft/Video key-parity test guards it.
3. Clearing the field, or entering 0 or a non-number, removes the key: **met**. `targetFrom` returns undefined, `setSetting` drops the key, and the scene test covers it.
4. A 130 s script with a 90 s target shows one tip: "This runs about 130 seconds, 40 seconds over the 90-second target. Cut a side point, or raise the target." **Met**. Both reviewers ran it through the CLI, and the estimate is the existing `seconds`.
5. The target replaces each style's tip, and a script at or under its target gets no tip: **met**. A ran explainer, tutorial, report and Short. The `it.each` test covers all five styles.
6. The CLI and the editor show the same tip from the same `advise()`: **met**. Both `cli.ts` and `VideoStateReader` call `advise()`.
7. No target gives byte-identical tips: **met**. A compared `pnpm video <name> check` on all 5 existing videos against `main`.
8. An invalid target is a problem in `check`, and the schema lists the field: **met**. `-5`, `0`, `0.4`, `"90"`, `null` and `"abc"` are all reported. `pnpm video schema` shows "in seconds, like 90".
9. The new tip text is plain English: **met**.

## Standing criteria
1. The control is inside 1600 x 1000 with no sideways scroll: **met**. B measured it. The editor has no languages or themes.
2. No duplicate accessible names: **met**. B checked.
3. No page error: **met**. Nothing was thrown in the browser runs.
4. What worked before still works: **met**. The no-target output is byte-identical. The one edge case, a hand-edited non-number, is in the notes.
5. No text left in another language or style: **met**. There is one language. The new input gets the same CSS rule as Title.

## Kept findings (problems)
None.

## Notes (proven, but no criterion is broken)
- **Short-only video with a target over 180 s loses the "does not render" warning.** Both A and B found this. I reran it: `rv-short-200` with `targetSeconds: 240` printed no length tip. Without a target it printed "...Past three minutes it does not render." AC 5 asks for this replacement, so it follows the spec. This repeats the plan's note.
- **A hand-edited non-number target stops the editor from opening the video.** A found this, and I reran it. `"90"` and `null` give `ScriptUnreadable`; `-5` opens and shows the problem. On `main` the key was ignored. The existing `speed: "fast"` fails in the same way, so this follows the existing pattern. AC 8 asks only for the CLI report, and the CLI does report it.
- **Typing "1e3" key by key ends as "3".** A found this, and I reran the browser test: `TYPED "1e3" -> {"saved":3,"shown":"3"}`. This is a nit.
- **A fractional target is rounded in the tip.** A found this, and I reran it. A target of 90.5 gives "...over the 91-second target". The field and the file keep 90.5.
- **Some tests cannot fail.** B found these, and I reran three of them:
  - removing the no-op guard in `UpdatedTargetSeconds`: 15/15 tests pass;
  - removing `Math.round` on the target: 32/32 pass;
  - removing `Number.isFinite`: 32/32 pass.
  B also showed that `min`/`step`, the CSS rule and the workbench case are untested. The plan promised a fractional-target test, and it is missing.

## Dropped findings
- Reviewer A: 0 dropped.
- Reviewer B: 0 dropped. B's "hand-edited `abc` breaks video.test.ts" was its own observation, which it did not count, and it merges into A's note.
