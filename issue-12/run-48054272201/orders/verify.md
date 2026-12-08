# Verify: video target length (`targetSeconds`) on b0957b8 + change.patch

Editor at 1600 x 1000 on ports 4391/4392, with a throwaway library. Before the drive, I added two fixtures to the library:
- `verify-long`: 13 statement scenes, an estimate of 129 s, the default style.
- `verify-over`: 20 scenes, an estimate of 198 s. That is over the 190 s limit of the default style.

Every target was set by typing in the browser.

Driven:
1. Open `verify-long` and click the gear "Video settings". The "Target length (seconds)" field is in the Video section. It is empty.
2. Click the field, type `90` and press Tab. Read `script.json`. Close the panel and open "7 tips for the whole video".
3. Run `pnpm video verify-long check` and compare its output with the editor tips.
4. Reload and reopen the settings: the field shows 90. Switch to `verify-demo` (field empty), then back to `verify-long`: 90.
5. Press Ctrl+A, then Backspace. Read the file and reload. Then type `0`, `-5`, `abc` and `1e` in turn, with a reload after each.
6. Type 90, Backspace, 5, `1e3`, `120` and ArrowUp. Then use Undo and Redo in the header.
7. Open `verify-over` with no target, then with target 240, then with 90. Check the editor tips and the CLI each time. Set "Made as" to "Short only" with target 240, then clear the target.
8. Hand-edit `"targetSeconds": -5` into `verify-long`. Run the CLI and open the video in the editor. Then type 90 over it in the field.

| Check | Result | Observed |
| --- | --- | --- |
| AC1 Field "Target length (seconds)" in the Video section, empty with no target, fully visible | PASS | Snapshot: `spinbutton "Target length (seconds)"` between "Made as" and "Manual narration", value "". Rect x 352-682, y 209-243 in a 1600x1000 window, scrollWidth 1600. Same font as Title (500 13px Nunito). shots/01-settings-open-empty.png |
| AC2 Typing 90 saves a top-level field; it persists after reload and reopen | PASS | File: `"title": "Long 13", "targetSeconds": 90,`. When a format is set, the key comes after `"format": "short"`. After reload: field "90" (shots/04). After switching to verify-demo (field "") and back: "90" (shots/05, 06). |
| AC3 Clear, 0 or a non-number removes the target | PASS | Ctrl+A + Backspace: the key is gone from the file and the field is "" after reload (shots/07, 08). Typing `0`, `-5`, `abc`, `1e`: no key in the file, field "" after reload (shots/09). |
| AC4 Target 90 on an estimate of about 130 s shows one length tip naming estimate and target | PASS | Editor: "This runs about 129 seconds, 39 seconds over the 90-second target. Cut a side point, or raise the target." It is the only length tip. 129 is the same estimate the existing tips use (13 x (24/2.7 + 1) = 128.6). shots/03-tip-over-target.png |
| AC5 Target replaces the style tip; at or under target no length tip | PASS | `verify-over` with no target: "This runs about 3.3 minutes. One idea fits in one to three…" (shots/10). Target 240: no length tip in the editor or the CLI (shots/11). Target 90: only "This runs about 198 seconds, 108 seconds over the 90-second target…" (shots/12). Short only + 240: no length tip (shots/13-short-only-target-240). CLI, report style at 454 s: target 480 gives no length tip. Target 300 gives "about 454 seconds, 154 seconds over the 300-second target". |
| AC6 `pnpm video <name> check` prints the same tip | PASS | CLI on verify-long, with the target set in the UI, prints the identical line. All 7 whole-video tips in the editor appear word for word in the CLI output. Same for verify-over at 90. The outputs are in .verify/cli/. |
| AC7 No target: tips the same as before | PASS | With no target, the CLI output of main (a worktree at b0957b8) and of the change is byte-identical for 7 scripts: verify-demo, verify-long, verify-over, Short-only, tutorial, report and full-only. The 79 s, 6.6 min, 7.6 min and 3.3 min tips did not change. In the editor, with the target cleared, the whole-video tips of verify-over equal main's CLI video tips. One CLI line is not in that list: "Scenes 1 to 3 are three statement cards…". The editor shows it on the scene, as before. |
| AC8 Invalid target is a problem in `check`; schema lists the field | PASS | `-5`, `0`, `"90"`, `null`, `0.4`: exit 1 with `"targetSeconds" is -5. A target length is a number of seconds, 1 or more, like 90.` A value of `1` passes. `pnpm video schema` prints: `"targetSeconds" (the length you aim for, in seconds, like 90; the critic then warns only when the script runs longer, in place of the style's usual length)`. |
| AC9 New tip text is plain English | PASS | The tip and the problem line are short, plain sentences, like the existing tips. |
| Plan: field in Video section, styled like Title, no sideways scroll | PASS | See AC1. |
| Plan: 90 saved after "format"/"title"; reload shows 90; clear removes key | PASS | See AC2 and AC3. verify-over shows the order `"format": "short", "targetSeconds": 240`. |
| Plan: ~130 s at target 90 shows one length tip, CLI prints the identical line | PASS | The estimate is 129, not 130, so the line says 129 and 39. The editor and the CLI print the same line. |
| Plan: no target, same tips as main | PASS | See AC7. |
| Plan: hand-edited -5 fails `check`; schema shows the phrase | PASS | See AC8. |
| Plan: no browser console error while typing, clearing, reloading | PASS | `agent-browser errors` is empty. page-check found no page errors in 18 shots. No errors in server.log. |
| Always true 1: control fully in the 1600x1000 window | PASS | page-check is OK on every shot. The field rect is inside the window. |
| Always true 2: no two fields share a name | PASS | page-check is OK on every shot. |
| Always true 3: no page error | PASS | See the console-error row above. |
| Always true 4: what worked before still works | PASS | Tips with no target are identical to main. Title, Made as, Undo/Redo, switching videos and reload work. Undo after ArrowUp: 121 -> 120 in the field and the file. Redo -> 121. |
| Always true 5: no leftover text in another language or style | PASS | The app has one language. The label uses the same style as the other Video fields. |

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

Seen but not covered by a criterion (also in notes):
- A hand-edited `-5` opens in the editor. The field shows "-5" and the editor shows no problem. A hand-edited `"speed": 5` behaves the same way on this build, so this follows the existing pattern.
- Short only + target 240 on a 198 s script: no tip. Without the target, the editor warns "Past three minutes it does not render."
- The review found that typing `1e3` leaves "3" in the field. With agent-browser `keyboard type`, `1e3` saved 1000, so I could not reproduce it with this input path.

Not verified: the AI paths (voice, Ask Claude), Render and Export. This change does not touch them.

Evidence: proof.webm (215 s), shots/01-settings-open-empty.png … shots/17-final-target-90.png, script.after.json, cli/*.txt. check-evidence.sh: EVIDENCE OK. page-check gate: PAGES OK.

Skill update: added `features/video-settings.md` (how to drive the gear panel, the target field and the length tip) and listed it in `features/README.md`.
