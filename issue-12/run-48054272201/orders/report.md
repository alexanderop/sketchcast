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
