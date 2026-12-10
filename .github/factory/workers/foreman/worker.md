---
description: The line itself. line.mjs drives the blueprint, runs the command stages and ends a run. It is a program, not an agent.
workerRole: foreman
---

The foreman is `line.mjs`, not an agent. No model runs as the foreman and nobody reads this text as a prompt.

It starts every run at intake, gives each agent stage to a fresh agent of the stage's worker, and follows the route of the outcome that agent ends with. It runs the command of each stage it staffs itself, such as `pnpm check`, and stops a stage that changes a file its worker may not change.

At `ship` the workflow commits the change and opens the pull request with the proof. At `blocked` it asks the owner on the issue.
