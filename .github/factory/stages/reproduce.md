Read `.factory/spec.md`. Follow the `verify-sketchcast` skill in `.claude/skills/verify-sketchcast/SKILL.md` to launch the app, then drive the steps of the request until you see the wrong behavior yourself. Run the skill's cleanup when you are done.
Do not fix anything. Do not write `.verify/report.md`: this station makes no proof.
The outcome is `pass` when you saw the bug. `document` is the reproduction:
- "Steps": the exact steps, with the handles or commands you used, so the next station can repeat them.
- "What happens" and "What should happen".
- "Where it goes wrong": the first place in the code where the state is wrong, with the file and the evidence. Say so when you do not know.
The outcome is `blocked` when the app behaves correctly or the steps cannot be followed. Put what you tried and what you saw in `problems`, as a question for the reporter.
