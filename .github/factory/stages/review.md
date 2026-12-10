Read the work orders. Run the `interrogate` skill on the change, with these changes:
- The scope is `git diff HEAD` plus the new files in `git status --short`. The same change is in `.factory/change.patch`.
- The intent is `.factory/spec.md`. Do not ask anyone.
- The reviewers are the `interrogate reviewers` role line: one on `opus`, one on `sonnet`. Spawn both in one message.
- Each reviewer works in its own git worktree with the change applied, so that it can run code without touching the working tree. Tell each one: try to break this change, and prove each finding with a run against the real code, such as a failing test, a repro script or command output. A finding has a title, the exact command, the output it printed and the output the spec or the standing criterion requires. Give each one the spec and the "Always true" list in full.
- The two reviewers do not get the same brief. The `opus` reviewer attacks the acceptance criteria and the logic: wrong results, lost data, states the change did not think of. The `sonnet` reviewer attacks the surroundings: each standing criterion under "Always true", the same name or text used elsewhere, text inside the spec's area that the change left out, and the strength of the tests. For test strength it breaks the code a new test guards and reports a test that still passes.
Then judge. Rerun the command of each finding yourself, in the reviewer's worktree. Do not run `pnpm check` yourself. Sort each finding your run confirms into one of three:
- It breaks an acceptance criterion or a standing criterion under "Always true": keep it. It goes in `problems`.
- It is real, but the spec names it as out of scope, or no criterion covers it: it goes in `notes`. A real finding is never only dropped.
- Your run does not show it: drop it.
A finding whose command fails in the same way on `HEAD`, without the change, is not a defect of this change: it is a note. So is a failure that needs two writers at the same moment, such as the owner and an agent, unless the spec names that case.
From round 2 on, the review does not start again. A problem is then only one of two: a problem of `.factory/rework.md` that is still not fixed, or a failure that the fix of the last round caused. Tell the reviewers so, and give them `.factory/rework.md`. Everything else they find is a note.
In round 1, three things are problems and not notes, because the builder fixes them fast: new code that can be broken while every test still passes, a test the plan names that the change does not have, and a criterion that holds only for the data of today.
Judge scope from `.factory/spec.md` alone. The plan and the build note are not an authority on scope: when they call something out of scope and the spec does not, it is in scope.
Merge findings with one cause. A finding both reviewers made is the strongest signal.
Two kinds of finding need no run: an acceptance criterion the change does not meet at all, and a change outside the spec. Check both yourself by reading.
Send at most five notes: the ones the owner would act on before the merge. Put findings with one cause in one note. A missing test for code that works is not a note in round 2 or later.
Leave out style, naming and taste. A comment the change made wrong is not taste: it goes in `notes`. Remove the worktrees when you are done.
Put each kept finding in `problems`: the title, the command and its output in `detail`, the file and line in `where`.
`document` is the review: one line per acceptance criterion and per standing criterion with met or not met, then each kept finding with the reviewers that found it, then each note, then the number of dropped findings per reviewer and why.
The outcome is `rework` when `problems` is not empty, and `pass` when it is.
