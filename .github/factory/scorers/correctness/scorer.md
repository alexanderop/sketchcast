---
name: correctness
description: Whether the change a benchmark trial made meets the success criteria of its task, and only does what the task asks.
# It judges the whole run of the line on one task.
scopeMode: task
model: opus
passingScore: 1
# The line does not score its own runs. Only `pnpm factory:bench` calls this judge.
samplingRate: 0
# Only bench.mjs reads these.
x-sketchcast:
  effort: high
  max_usd: 3
  timeout_minutes: 15
labels:
  - value: correct
    description: Every success criterion holds, and the change does nothing the task did not ask for.
    score: 1
  - value: partly_correct
    description: At least one criterion holds and at least one does not, or every criterion holds and the change also does something the task did not ask for.
    score: 0.5
  - value: incorrect
    description: No criterion holds, or the change breaks something that worked before.
    score: 0
  - value: insufficient_evidence
    description: A criterion cannot be checked from the repository, for example because it needs a service that is not there. This label gives the trial no score.
    # The spec needs a score. `unscored` keeps the trial out of "right" and "score".
    score: 0
    x-sketchcast:
      unscored: true
---

Judge the result, not the way to it. The patch and the code in the working tree are the evidence. What the agent wrote about its own work is a claim, not evidence.

Go through the success criteria one by one. For each, find the code or run the command that shows whether it holds. Where a criterion names something a user does in the editor, read the code path that action takes and the test that covers it. Do not start the editor.

A criterion you could not check does not count as met. When it is the only thing between two labels, pick `insufficient_evidence` and say which criterion it was.

Out of scope: how tidy the code is, how many rounds the line took and what it cost. The benchmark measures cost itself.
