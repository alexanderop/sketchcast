Read the work orders. You lead this stage the pstack way: you own the change, a delegate writes it.
Give the code and its tests to one `pstack:poteto-agent` subagent on model `opus`. Its brief has the goal from the spec, the file paths, the data shape from the plan and the acceptance criteria. Write a change of a few lines yourself.
Then read the whole diff yourself. Fix what does not meet the spec or a standing criterion under "Always true". Follow the `no-comments` skill over the comments this change adds: leave the comments and file headers that were there, and update one that the change makes wrong. Run `pnpm check` and fix what it reports until it passes.
Do not pass a risk on with "the verify station should look". Settle it in the code.
When a criterion, a problem or an owner comment is about layout, such as what fits or wraps, do not guess from the code or from a test browser with other fonts. Measure it in the real app: launch it with the `verify-sketchcast` skill, bring it to the state, run `.claude/skills/verify-sketchcast/scripts/page-check.mjs shot <name>`, and run the skill's `cleanup.sh` when you are done. Try the smaller fix first, such as shorter words or tighter gaps, before one that changes the layout.
When a problem in `.factory/rework.md` is wrong, for example it is the same on `HEAD`, change nothing for it and end with the outcome `blocked` and your proof in `problems`: the owner decides. Do not answer `pass` with unchanged code.
The outcome is `pass`. `title` is the pull request title: `type(scope): subject`, one line, at most 70 characters, no period at the end.
`document` is the pull request description, as pstack's "Opening a PR" writes it. Short sentences, few identifiers. Use these `##` headings in this order and drop one that has nothing to say:
- `## Why`: the problem and the approach, 1 to 3 sentences.
- `## What changed`: 1 to 3 bullets.
- `## Scope`: what the change covers and what it leaves out on purpose.
- `## Tradeoffs`: only a rejected alternative a reviewer would ask about.
- `## Blast Radius`: 1 or 2 sentences on who or what it touches and why that is safe or risky.
Do not write a Verification section: the line adds the proof.
If the work cannot be built, change nothing, and end with the outcome `blocked` and the reason in `problems`.
