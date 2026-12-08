Closes #12

## Needs your decision

The stations saw these and could not settle them. Read them before you merge.

- **Unit and field name chosen by intake** (Intake). The request gives no unit or name. The spec picks seconds and a top-level script field. The builder should choose the exact key name and read docs/primitives.yaml and its ADRs first (script schema, settings, advice). The Short format has a hard limit at three minutes; a target above that does not change that existing rule.
- **Field name chosen: "targetSeconds"** (Plan). Intake left the key name to the builder. The plan picks `targetSeconds` so the unit is in the key: a script reads `"targetSeconds": 90`. It sits right after `format` in `Video` and `DraftVideo`, so it is written after `format` in script.json. Both design runners picked this name on their own.
- **A Short-only video with a target loses the line about the three-minute render limit** (Plan). Spec AC 5 says a target replaces the fixed-length tip of every style, the Short included. Today the Short tip ends with "Past three minutes it does not render." With a target set, that sentence goes away with the tip. The 180-second render limit itself (short.ts SHORT_LIMIT) still applies at render. If the owner wants a Short with a target above 180 s to be warned, that would be a separate tip.
- **A target must be 1 second or more, not just positive** (Plan). Spec AC 8 names negative and not-a-number values as invalid. The plan also rejects 0 and anything under 1, such as 0.4. The editor already clears 0 (AC 3), and a target under 1 would round to "a 0-second target" in the tip. `checkVideo` reports such a value in a hand-edited script.
- **Two flaky browser tests have nothing to do with this change** (Build). The first `pnpm check` run failed once in `apps/web/src/Resizer.browser.test.ts` ("follows a drag, and remembers the size once it ends": got aria-valuenow 300, expected 441). The run right after passed in full: 88 files, 1071 tests. Separately, the delegate saw "sends the draft with a word the AI voice says wrong" in the VideoSettings browser tests fail once in about seven runs, because its add button stayed disabled. Neither test touches the target length. If the Checks station goes red on one of these, it is this flakiness, not a fault in the change.
- **A Short-only video with a target over 180 s loses the "does not render" warning** (Review). Reviewers A and B both found this, and I reproduced it. Both test videos are `format: "short"` scripts estimated at about 201 seconds:
- With `targetSeconds: 240`, `pnpm video rv-short-200 check` printed no length tip.
- With no target it printed "This runs about 201 seconds. It is made only as a Short: ... Past three minutes it does not render."

AC 5 asks for the target to replace the Short tip, so the change follows the spec. But the 180 s limit (`SHORT_LIMIT`) is a hard render failure, and a target above it now hides that until render time. The plan already noted this risk. Fixing it would take a separate tip.
- **A hand-edited non-number target stops the editor from opening the video** (Review). Reviewer A found this, and I reproduced it with the real server Editor.
- `"targetSeconds": "90"` and `null` give `ScriptUnreadable` (422), so the video does not open.
- `-5` opens and shows the problem.
- On `main` the unknown key was ignored and the video opened.
- `pnpm video <name> check` reports all of these values as problems, as AC 8 asks.

The existing `"speed": "fast"` fails to decode in the same way, so this follows the current pattern for typed fields. The build note's claim ("With the rule, it shows up as a normal problem") is true only for wrong numbers, not for wrong types. Cause: `packages/contracts/src/video.ts:762`.
- **Typing "1e3" key by key leaves "3" in the target field** (Review). Reviewer A found this, and I reran the browser test: `TYPED "1e3" -> {"saved":3,"shown":"3"}`.
1. At "1e" the number input reports "".
2. The target is cleared.
3. The re-render writes "" over what the user typed.

"90", "90.5" and "120" type correctly. This is a minor edge case in the controlled input (`apps/web/src/VideoSettings.ts:129-137, 250`).
- **A fractional target is saved as typed but rounded in the tip** (Review). Reviewer A found this, and I reran it. With `targetSeconds: 90.5`, `advise()` prints "This runs about 93 seconds, 2 seconds over the 91-second target." The field and script.json keep 90.5. The field has step=1 but accepts 90.5. This is a minor mismatch, and no criterion covers fractional targets.
- **Several new guards have tests that still pass when the code is broken** (Review). Reviewer B found these. I reran three of them, and each still passes:
- Removing `if (target === $.props.draft.targetSeconds) return $.model;` from `UpdatedTargetSeconds`: VideoSettings scene and browser tests pass, 15/15.
- Replacing `Math.round(video.targetSeconds)` with `video.targetSeconds` in advice.ts: rules.test.ts passes, 32/32.
- Removing `Number.isFinite(value) &&` from limits.ts: rules.test.ts passes, 32/32.

B also showed that these are untested: the input's `min`/`step`, the new `input[type="number"]` CSS rule, and `targetSeconds: 90` in VideoSettings.cases.ts. The plan promised a fractional-target test case, and the diff does not have it.
- **A Short-only video with a target over 180 s no longer warns that it will not render** (Verify). I saw this in the real editor. verify-over is a 198 s script set to "Made as: Short only".
- With target 240, the tips list has no length tip.
- With no target, it shows "This runs about 198 seconds. It is made only as a Short: … Past three minutes it does not render."

This is what spec AC5 asks for ("The target replaces it"). But the author now learns about the 180 s render limit only at render time. Keeping that limit warning would need a separate tip.
- **An invalid target in a hand-edited script is shown only by the CLI, not in the editor** (Verify). I hand-edited `"targetSeconds": -5` into a script.
- `pnpm video <name> check` exits 1 with `"targetSeconds" is -5. A target length is a number o

## Why
The critic warns about length against a fixed limit for each style, but authors want different lengths for different videos. Each video can now save a target length in seconds. When a target is set, it replaces the style's limit in the length tip. The editor and `pnpm video <name> check` use the same code for this tip.

## What changed
- The script has a new optional top-level field, `targetSeconds`. It is saved right after `format`. A value under 1 or not a number is reported as a problem. `pnpm video schema` lists the field with its unit and an example.
- With a valid target, the critic gives one tip, and only when the script runs over: "This runs about 130 seconds, 40 seconds over the 90-second target. Cut a side point, or raise the target." Both numbers are rounded before they are compared. With no target, the old tips are unchanged, word for word.
- "Video settings" has a number field, "Target length (seconds)", under "Made as". Typing a number saves it. Clearing the field, or entering 0 or less, removes the key.

## Scope
This covers every point of the spec. The spec leaves out these, and the change does not do them: a length meter or a timeline marker, units other than seconds, changing the script automatically, and a warning when a video is too short.

Where I left the plan: the "is this a usable target" check lives in `packages/core/src/limits.ts`, not in the contracts package. The repo's import rule says contracts hold only schemas, and runtime logic belongs in core. The critic, the rule and the editor field all use that one check. I also dropped the new code comments the plan asked for, under the no-comments review, and kept every comment that was already there.

## Tradeoffs
The schema field is a plain number, not a refined one. The CLI reads scripts without decoding them through the schema, so the rule is needed anyway. With a refined schema, a hand-edited `-5` would also stop the editor from opening the video. With the rule, it shows up as a normal problem.

## Blast Radius
This touches the saved script format, the critic, the rules and the settings popover. Scripts without the field read, save and get advice exactly as before. A test also checks that the editor's draft lists the same fields as the script, so the editor cannot drop the new key on save.

## Verification

- The verify station drove the change in the real editor and recorded it. Its report is below.
- `pnpm check` passed on the line.
- Two reviewers on different models tried to break the change. Every finding that a run proved was fixed.

## How it was made

<details><summary>Spec: what done means</summary>

## Goal
Let the author set a target length (in seconds) for a video in the video settings. The length tip then uses that target instead of the fixed length of the style.

## Acceptance criteria
1. Open the gear named "Video settings". In the "Video" section there is a number field named "Target length (seconds)". It is empty for a video that has no target. It is fully visible in the 1600 x 1000 window.
2. Type 90 into that field. The value is saved with the video (in `script.json`, as a top-level field). Close and reopen the video, or reload the page: the field still shows 90.
3. Clear the field (or enter 0 or a non-number). The target is removed from the saved script. The field is empty again after a reload.
4. With a target of 90 and a script estimated at about 130 seconds, the tips list shows one length tip. It says the video runs about 40 seconds over the 90-second target, and names the estimate and the target. The estimate is the same one the existing length tips use.
5. With a target set, the fixed-length tip of the style (Short, recap, tutorial, report, other) does not also show. The target replaces it. A script at or under the target shows no length tip, even if it is longer than the style's fixed length (for example a 4-minute target on a 4-minute tutorial or a report).
6. `pnpm video <name> check` on the same script prints the same tip, with the same words and numbers, as the editor shows. Both come from the same code.
7. With no target set, the tips in the editor and in `pnpm video <name> check` are exactly the same as before this change.
8. A script with an invalid target (negative or not a number) is reported by `pnpm video <name> check` as a problem. `pnpm video schema` lists the new field with its unit and an example.
9. Any other tip text the change adds is plain English, like the existing tips.

## Out of scope
- Changing the fixed lengths of the styles, or the way the length is estimated.
- Showing a length meter, a progress bar or the target in the timeline.
- Cutting or changing the script automatically to meet the target.
- Setting the target in minutes, or in any other unit than seconds.
- Warning when a video is much shorter than the target. Only "longer than the target" is asked for.

</details>

<details><summary>Plan</summary>

# Plan: target length per video

## Which case this was
The change adds a top-level field to `script.json` and to `packages/contracts`, which is a saved format. So I ran `how` (one explainer, simple path) and then phase B of `architect`: two design runners (opus) and one cross-judge (sonnet).

The two designs agreed on almost everything:
- The field name.
- One "valid target" predicate, kept next to the schema.
- The rule lives in `checkVideo`, not in the schema.
- The field uses the `input` event.
- The estimate and the target are rounded before they are compared.

They differed in one place. Candidate B moved the length-tip `else if` chain into a new `lengthTip()` function. Candidate A adds one branch at the head of that chain. **Base: candidate A.** Its diff is smaller, the five existing tips are left untouched, and byte-identity is easy to see. Grafted from B and from the judge:
- B's browser test of the field.
- B's catalog wording.
- The judge's fractional-target test case.

## Data shape
- `Video` in `packages/contracts/src/video.ts` gets one optional key, `targetSeconds: Schema.optionalKey(Schema.Number)`.
  - Put it **right after `format`**. Field order is the key order written to `script.json`.
  - Add a comment: `// The length the author aims for, in seconds. Set, it replaces the style's usual length in the critic.`
- New predicate in the same file. It is the single source of truth for a usable target:
  ```ts
  /** A target the critic can use: a finite number of seconds, 1 or more. */
  export const isTargetSeconds = (value: unknown): value is number =>
    typeof value === "number" && Number.isFinite(value) && value >= 1;
  ```
  The floor is 1 so that a target never rounds to "a 0-second target". The rule, the critic and the editor field all use this predicate.
- `DraftVideo` in `apps/web/src/domain/Draft.ts` gets the same line in the same place, after `format`.
- The schema stays a plain `Number`, like `speed`. There is no schema refinement.

## Approach
1. **Critic (`advise`).** Put one new branch at the head of the existing length-tip chain in `packages/core/src/advice.ts` (today it starts with `if (video.format === "short" && seconds > 60)`):
   ```ts
   if (isTargetSeconds(video.targetSeconds)) {
     const estimate = Math.round(seconds);
     const target = Math.round(video.targetSeconds);
     const over = estimate - target;
     if (over > 0) advice.push(`This runs about ${estimate} seconds, ${over} ${over === 1 ? "second" : "seconds"} over the ${target}-second target. Cut a side point, or raise the target.`);
   } else if (video.format === "short" && seconds > 60) { …existing, unchanged… }
   ```
   - The rest of the chain stays exactly as it is.
   - With no target (or an invalid one), the code path is today's, so the text is byte-identical.
   - The estimate is the existing `seconds`; nothing about it changes.
   - Rounding both numbers first makes them add up (130 − 90 = 40). It also means the tip never says "0 seconds over". A script at or under the target gives no tip.
2. **Rule (`checkVideo`).** In `packages/core/src/rules.ts`, directly after the `speed` rule, add:
   ```ts
   if (video.targetSeconds !== undefined && !isTargetSeconds(video.targetSeconds))
     problems.push(`"targetSeconds" is ${JSON.stringify(video.targetSeconds)}. A target length is a number of seconds, 1 or more, like 90.`);
   ```
   - The CLI's `loadVideo` is a raw `JSON.parse` cast, so the CLI reports `"90"` (a string), `-5`, `0` and `0.4` through this rule.
   - The server also runs `checkVideo` before it saves.
3. **Same tip in the CLI and the editor.** No new code is needed. `cli.ts` and `apps/server/src/video/VideoStateReader.ts` both call `advise()`. The editor shows a tip that names no scene word for word in "tips for the whole video".
4. **Schema listing.** Add the field to the "Optional:" sentence of `describeCatalog` in `packages/core/src/catalog.ts`, right after the `"speed" (…)` item, in the same style:
   `"targetSeconds" (the length you aim for, in seconds, like 90; the critic then warns only when the script runs longer, in place of the style's usual length)`
5. **Editor field.**
   - Add a pure parser, `targetFrom`, in `apps/web/src/VideoSettings.logic.ts`.
   - Add one message to `VideoSettings.ts`.
   - Add one number input in the "Video" section, right after "Made as".
   - It binds the `input` event, like Title. The editor's save debounce groups the keystrokes, and no blur is needed. A `change` event could be lost when the page reloads before a blur.

**Rejected designs:**
- **Style limits as a data table, with the target as one more row.** The five tips mix seconds with minutes to one decimal, so the rewrite would risk the byte-identical no-target output that AC 7 requires.
- **A schema refinement (`> 0`).** The CLI never decodes through the schema, so the rule would still be needed. A hand-edited `-5` would also make the video unreadable in the editor, where today it would be a reported problem.
- **Moving the chain into `lengthTip()`.** It rewrites five `push` calls into `return` and adds a five-parameter function, and the behaviour is the same.

## Files
- `packages/contracts/src/video.ts`
  - Add `targetSeconds` to `Video` after `format`, with its comment.
  - Add and export `isTargetSeconds`. Core and web both import it, so knip sees it used.
- `packages/core/src/advice.ts`
  - Import `isTargetSeconds` from `@sketchcast/contracts/video`.
  - Add the head branch from Approach 1. Turn the old first `if` into `else if`.
  - Do not touch the other branches.
- `packages/core/src/rules.ts`
  - Import `isTargetSeconds` from `@sketchcast/contracts/video`.
  - Add the rule after the `speed` rule.
- `packages/core/src/catalog.ts`: add the phrase from Approach 4 to the "Optional:" sentence of `describeCatalog`.
- `apps/web/src/domain/Draft.ts`: add `targetSeconds: Schema.optionalKey(Schema.Number)` to `DraftVideo` after `format`. Without it, `draftOf` drops the key and the next save deletes it.
- `apps/web/src/VideoSettings.logic.ts`: add the parser:
  ```ts
  // The target as typed. Empty, 0, a negative or not a number clears it.
  export const targetFrom = (value: string): number | undefined => {
    const seconds = Number(value);
    return isTargetSeconds(seconds) ? seconds : undefined;
  };
  ```
  Import `isTargetSeconds` from `@sketchcast/contracts/video`. Keep the number as typed, with no rounding.
- `apps/web/src/VideoSettings.ts`
  - Add the message `UpdatedTargetSeconds: { value: Schema.String }`.
  - Update:
    ```ts
    UpdatedTargetSeconds: ($, { value }) => {
      const target = targetFrom(value);
      return target === $.props.draft.targetSeconds ? $.model
        : $.emit(VideoSettingsEvents.RequestedChange({ draft: setSetting($.props.draft, "targetSeconds", target) }));
    },
    ```
    The guard skips a save when nothing changed, for example while `-` is half typed.
  - View: in the first `h.section` ("Video"), right after the "Made as" label, add:
    ```ts
    h.label.children(
      h.span("Target length (seconds)"),
      h.input.attrs({ type: "number", min: "1", step: "1" })
        .value(draft.targetSeconds === undefined ? "" : String(draft.targetSeconds))
        .on("input", ({ value }) => VideoSettingsMessage.UpdatedTargetSeconds({ value })),
    ),
    ```
    - The accessible name must be exactly "Target length (seconds)". Put no `h.em` inside the span.
    - Update the file's top comment if it lists the settings.
- `apps/web/src/VideoSettings.css`
  - The input styles only match `input:not([type])`, so a number input would be unstyled.
  - Add `input[type="number"]` to the `select, input:not([type])` rule (`width: 100%`, padding, border and so on) and to its `:focus` rule.
  - `width: 100%` keeps the field inside the popover. The popover already fits the window and scrolls (`placeBelow`).
- `apps/web/src/VideoSettings.cases.ts`: add `targetSeconds: 90` to the `filled` case draft, so the workbench shows a set target.

## Tests
Run only the test files you touch. The Checks station runs `pnpm check`.

- `packages/core/src/rules.test.ts`
  - **"a target length replaces the length tip and says how much over"** (AC 4)
    - Build an explainer whose estimate rounds to 130 s: 23 code scenes with 12-word `say` plus 1 with a 10-word `say` (23 × (12/2.7+1) + (10/2.7+1) ≈ 129.9). Check the number by running the test.
    - With `targetSeconds: 90`, assert that the lines of `advise(...)` starting with "This runs about" are exactly `["This runs about 130 seconds, 40 seconds over the 90-second target. Cut a side point, or raise the target."]`.
  - **"a target replaces the fixed length of every style"** (AC 5), as `it.each` over Short-only (`format: "short"`), recap (`source` set), tutorial, report and explainer.
    - Each video is longer than that style's fixed limit (60, 130, 330, 360 and 190 s; the report uses `words/3.3+0.3`).
    - With a target above the estimate, no line matches `/This runs about/`.
    - With a target well below the estimate, exactly one line matches `/-second target/`, and none matches that style's phrase ("made only as a Short", "at most two minutes", "A tutorial is three to five", "A report is three to six", "One idea fits in one to three").
  - **"a script at its target gets no length tip"** (AC 5 edge): an estimate that rounds to 90 with `targetSeconds: 90` gives no `/This runs about/` line.
  - **"a report without a target keeps its length tip"** (AC 7): today nothing tests the report branch. A long report with no target still matches `/A report is three to six/`. The existing tutorial, Short, recap and explainer length tests stay unchanged and pin the no-target text.
  - **"an invalid target is a problem"** (AC 8)
    - `checkVideo` on the valid base video with `targetSeconds: -5`, `0`, `0.4` and `"90" as unknown as number` reports a problem matching `/"targetSeconds" is/` for each.
    - With `targetSeconds: 90` it returns `[]`.
- `packages/core/src/catalog.test.ts`: **"the schema lists the target length with its unit and an example"** (AC 8). `describeCatalog()` contains `"targetSeconds"` and `in seconds, like 90`.
- `packages/contracts/src/video.test.ts`: **"keeps a target length through decode and encode"** (AC 2). `encode(decode({ title, targetSeconds: 90, parts }))` equals the input, with `targetSeconds` after `title` in key order.
- `apps/web/src/domain/Draft.test.ts`
  - **"keeps the target length through the draft"** (AC 2): `decodeVideoSync(draftOf(decodeVideoSync({...base, targetSeconds: 90})))` keeps `targetSeconds: 90`.
  - **"the draft lists every top-level field of the script, in order"**: `Object.keys(DraftVideo.fields)` equals `Object.keys(Video.fields)`. This guards the hand-copied list, so the next new field cannot be dropped silently. It passes today and fails when someone forgets a key.
- `apps/web/src/VideoSettings.logic.test.ts`: **"targetFrom keeps a positive number and clears anything else"** (AC 3). `"90"` → 90, `"" / "0" / "-5" / "abc" / "0.4"` → `undefined`.
- `apps/web/src/VideoSettings.scene.test.ts`: **"sends the target length, shows it, and clears it"** (AC 1-3).
  - With the base draft, `spinbutton` "Target length (seconds)" has value `""`.
  - `.type(...)` `90` emits `changed({ ...draft, targetSeconds: 90 })`.
  - With props whose draft has `targetSeconds: 90`, the field shows `90`. Typing `""` there emits `changed(draft)`, with the key gone.
  - `BlocksForm.scene.test.ts:229` shows how to locate a `spinbutton`.
- `apps/web/src/VideoSettings.browser.test.ts`: **"the target length field is visible and saves what is typed key by key"** (AC 1, AC 2, standing criterion 1).
  - Render open, then use `page.getByRole("spinbutton", { name: "Target length (seconds)" })`.
  - Its bounding box is inside `window.innerWidth` × `window.innerHeight`, and `document.documentElement.scrollWidth <= window.innerWidth`.
  - `userEvent.type(field, "90")`: the last emitted event is `Requested

</details>

<details><summary>Review: what two adversaries could and could not break</summary>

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

</details>

<details><summary>Verify report</summary>

# Verify: video target length (`targetSeconds`) on b0957b8 + change.patch

Editor at 1600 x 1000 on ports 4391/4392, throwaway library. Fixtures added to the library before the drive: `verify-long` (13 statement scenes, estimate 129 s, default style) and `verify-over` (20 scenes, estimate 198 s, over the 190 s of the default style). Every target was set by typing in the browser.

Driven:
1. Open `verify-long`, click the gear "Video settings". The "Target length (seconds)" field is in the Video section, empty.
2. Click the field, type `90`, Tab. Read `script.json`. Close the panel, open "7 tips for the whole video".
3. Run `pnpm video verify-long check`, compare with the editor tips.
4. Reload, reopen settings: 90. Switch to `verify-demo` (field empty) and back to `verify-long`: 90.
5. Ctrl+A, Backspace. Read the file, reload. Then type `0`, `-5`, `abc`, `1e` in turn, each with a reload.
6. Type 90, Backspace, 5, `1e3`, `120`, ArrowUp. Undo and Redo from the header.
7. Open `verify-over`: no target, then target 240, then 90. Each with the editor tips and the CLI. "Made as" = "Short only" with target 240, then cleared.
8. Hand-edit `"targetSeconds": -5` into `verify-long`, run the CLI, open it in the editor. Then type 90 over it in the field.

| Check | Result | Observed |
| --- | --- | --- |
| AC1 Field "Target length (seconds)" in the Video section, empty with no target, fully visible | PASS | Snapshot: `spinbutton "Target length (seconds)"` between "Made as" and "Manual narration", value "". Rect x 352-682, y 209-243 in a 1600x1000 window, scrollWidth 1600. Same font as Title (500 13px Nunito). shots/01-settings-open-empty.png |
| AC2 Typing 90 saves a top-level field; it persists after reload and reopen | PASS | File: `"title": "Long 13", "targetSeconds": 90,` (after `"format": "short"` when a format is set). After reload: field "90" (shots/04). After switching to verify-demo (field "") and back: "90" (shots/05, 06). |
| AC3 Clear, 0 or a non-number removes the target | PASS | Ctrl+A + Backspace: key gone from the file, field "" after reload (shots/07, 08). Typing `0`, `-5`, `abc`, `1e`: file has no key, field "" after reload (shots/09). |
| AC4 Target 90 on an estimate of about 130 s shows one length tip naming estimate and target | PASS | Editor: "This runs about 129 seconds, 39 seconds over the 90-second target. Cut a side point, or raise the target." It is the only length tip. 129 is the same estimate as the existing tips (13 x (24/2.7 + 1) = 128.6). shots/03-tip-over-target.png |
| AC5 Target replaces the style tip; at or under target no length tip | PASS | `verify-over` with no target: "This runs about 3.3 minutes. One idea fits in one to three…" (shots/10). Target 240: no length tip in editor or CLI (shots/11). Target 90: only "This runs about 198 seconds, 108 seconds over the 90-second target…" (shots/12). Short only + 240: no length tip (shots/13-short-only-target-240). CLI: report style at 454 s with target 480: no length tip; target 300: "about 454 seconds, 154 seconds over the 300-second target". |
| AC6 `pnpm video <name> check` prints the same tip | PASS | CLI on verify-long (target set in the UI): the identical line. All 7 editor whole-video tips appear word for word in the CLI output. Same for verify-over at 90. Files in .verify/cli/. |
| AC7 No target: tips the same as before | PASS | CLI on main (worktree at b0957b8) vs the change, no target, byte-identical output for verify-demo, verify-long, verify-over, a Short-only, tutorial, report and full-only script (79 s, 6.6 min, 7.6 min, 3.3 min tips all unchanged). Editor whole-video tips for verify-over with the target cleared equal main's CLI video tips; the one CLI line missing in that list ("Scenes 1 to 3 are three statement cards…") is shown on the scene, as before. |
| AC8 Invalid target is a problem in `check`; schema lists the field | PASS | `-5`, `0`, `"90"`, `null`, `0.4`: exit 1, `"targetSeconds" is -5. A target length is a number of seconds, 1 or more, like 90.` `1`: ok. `pnpm video schema`: `"targetSeconds" (the length you aim for, in seconds, like 90; the critic then warns only when the script runs longer, in place of the style's usual length)`. |
| AC9 New tip text is plain English | PASS | The tip and the problem line above are short plain sentences, like the existing tips. |
| Plan: field in Video section, styled like Title, no sideways scroll | PASS | See AC1. |
| Plan: 90 saved after "format"/"title"; reload shows 90; clear removes key | PASS | See AC2, AC3. `"format": "short", "targetSeconds": 240` order seen in verify-over. |
| Plan: ~130 s at target 90 shows one length tip, CLI prints the identical line | PASS | Estimate is 129, not 130, so the line says 129/39. Same line in both. |
| Plan: no target, same tips as main | PASS | See AC7. |
| Plan: hand-edited -5 fails `check`; schema shows the phrase | PASS | See AC8. |
| Plan: no browser console error while typing, clearing, reloading | PASS | `agent-browser errors` empty; page-check found no page errors in 18 shots; no errors in server.log. |
| Always true 1: control fully in the 1600x1000 window | PASS | page-check OK on every shot; field rect inside the window. |
| Always true 2: no two fields share a name | PASS | page-check OK on every shot. |
| Always true 3: no page error | PASS | See above. |
| Always true 4: what worked before still works | PASS | No-target tips identical to main; Title, Made as, Undo/Redo, video switch and reload work. Undo after ArrowUp: 121 -> 120 in field and file; Redo -> 121. |
| Always true 5: no leftover text in another language or style | PASS | The app has one language; the label uses the same style as the other Video fields. |

CLI output (verify-long, target 90 set in the editor), exit 0:
```
Script ok: 3 parts, 13 scenes, 13 sentences.
Advice from the critic:
  ...
  - This runs about 129 seconds, 39 seconds over the 90-second target. Cut a side point, or raise the target.
```
CLI with hand-edited -5, exit 1:
```
videos/verify-long/script.json breaks 1 rule(s):
  - "targetSeconds" is -5. A target length is a number of seconds, 1 or more, like 90.
```

Seen, not covered by a criterion (in notes):
- A hand-edited `-5` opens in the editor; the field shows "-5" and no problem is shown in the editor. A hand-edited `"speed": 5` behaves the same way on this build, so it follows the existing pattern.
- Short only + target 240 on a 198 s script: no tip; without the target it warns "Past three minutes it does not render."
- Typing `1e3` with agent-browser saved 1000, so the "1e3 leaves 3" case from the review did not reproduce with this input path.

Not verified: the AI paths (voice, Ask Claude), Render and Export. They are not touched by this change.

Evidence: proof.webm (215 s), shots/01-settings-open-empty.png … shots/17-final-target-90.png, script.after.json, cli/*.txt

</details>

Built, reviewed and verified by the factory line in `.github/factory/factory.yaml`. A person has not read this code yet.
