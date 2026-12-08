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
  - `userEvent.type(field, "90")`: the last emitted event is `RequestedChange({ draft: { ...draft, targetSeconds: 90 } })`.

## Risks
- **The `DraftVideo` copy is forgotten**, and the editor deletes the key on save. Closed by the key-parity test in `Draft.test.ts`.
- **Byte-identical tips without a target** (AC 7). Closed by leaving the old branches untouched and by the existing length tests plus the new report test.
- **A controlled number input erasing keystrokes.** The guard in the update skips no-op emits, and the browser test types key by key.
- **The number input not styled like the other fields.** Closed by the CSS task.
- **The editor shows tips only after a save.** This is debounced and already true for every tip. No change.
- Verify must check: in the real editor at 1600 × 1000, open "Video settings". The "Target length (seconds)" field sits in the "Video" section, is empty for a video with no target, is fully visible and styled like Title, and the page does not scroll sideways.
- Verify must check:
  1. Type 90 and wait for the save. `script.json` has `"targetSeconds": 90` after `"format"` (or after `"title"` when there is no format).
  2. Reload: the field shows 90.
  3. Clear it, wait for the save and reload. The key is gone and the field is empty.
- Verify must check: with a script estimated at about 130 s and a target of 90, the "tips for the whole video" list shows exactly one length tip, "This runs about 130 seconds, 40 seconds over the 90-second target. Cut a side point, or raise the target.", and no style length tip. `pnpm video <name> check` on the same script prints the identical line under "Advice from the critic".
- Verify must check: with no target, the tips list and `pnpm video <name> check` show the same tips as on `main` for the same script.
- Verify must check: a hand-edited `"targetSeconds": -5` makes `pnpm video <name> check` exit with the problem line, and `pnpm video schema` shows the `"targetSeconds"` phrase.
- Verify must check: no error in the browser console while typing, clearing and reloading.
