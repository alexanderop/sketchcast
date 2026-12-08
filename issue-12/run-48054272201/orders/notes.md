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
- `pnpm video <name> check` exits 1 with `"targetSeconds" is -5. A target length is a number of seconds, 1 or more, like 90.`
- The editor opens the video. The field shows "-5", and the editor shows no problem anywhere.

A hand-edited `"speed": 5` behaves the same way on this build, so this is the existing pattern for video-level rules. The review also found that a non-number type (`"90"`, `null`) stops the editor from opening the video, like `"speed": "fast"` does today. I did not re-drive that case.
