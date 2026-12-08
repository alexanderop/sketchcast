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
