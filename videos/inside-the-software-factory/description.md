How My Software Factory Turns a GitHub Issue into a Pull Request

I’m building Sketchcast, the video editor I used to make this video. It started with a dark interface. What happened when I asked for a switch to light mode?

Imagine two developers using the same coding agent for the same issue. Both get passing tests. One spends extra tokens on a second agent to try the switch in the editor. The other opens a pull request right away. As a reviewer, how would you know which change someone actually tried?

That’s the problem I wanted to solve. We can agree up front on which checks run automatically, when a verifier is worth the tokens, and what proof the reviewer should get.

Follow issue #4 through GitHub Actions, the builder, and the verifier. I’ll show how JavaScript delegates work, how a failed check gets back to the right worker, and how I review the resulting pull request.

I’ll show who writes each check and why saving a theme is only half the job. The broken reload is a hypothetical example. The low-contrast letter B was a real bug the verifier caught.

Two specs show up in this story. The feature spec tells us what the editor should do. Warp’s Open Factory Spec describes how to write down the factory itself. Follow feature-verify from factory.yaml to workers/verifier/worker.md and stages/verify.md, then see how an automation relates to the GitHub Actions workflow.

Try node check.mjs --typo in the starter to see the schema reject a misspelled field. Run node check.mjs to check the untouched file. Then run node run.mjs to test the example.

Why does the same white screen send one request to a verifier and another to a planner? Warp’s Open Factory Spec defines how to describe the starting point, stages, workers and transitions. Sketchcast uses one blueprint and adds its own playbooks and size rules under x-sketchcast. Compare a broken promise, a label edit and a new project setting. Then watch the builder report bigger and switch to the standard route.

Try node routes.mjs bug-fix standard, node routes.mjs feature small and node routes.mjs feature small --bigger in the companion project to trace those paths.

See how Claude Code returns JSON, what a schema adds, and how the same rework result reaches two different builders. In the companion project, run node handoff.mjs feature and node handoff.mjs bug-fix to compare them offline.

The original run predates our adoption of Warp’s Open Factory Spec. The walkthrough uses the current blueprint and runner to explain the same process. The first-round transition card is recreated from the colors in the verification report.

Build your first factory with the starter project. Follow the two YAML files, run the JavaScript loop locally, and see where a single Claude call fits. Then restrict access, test the retry limit, and compare time and cost across runs.

Follow along

Issue https://github.com/alexanderop/sketchcast/issues/4
Workflow run https://github.com/alexanderop/sketchcast/actions/runs/47902937112
Pull request and proof https://github.com/alexanderop/sketchcast/pull/5
GitHub Actions security https://docs.github.com/en/actions/reference/security/secure-use
Claude Code structured output https://code.claude.com/docs/en/headless
Factory files https://github.com/alexanderop/sketchcast/tree/3661706/.github/factory
Warp’s Open Factory Spec https://www.warp.dev/open-source/open-factory-spec
Version used in this walkthrough https://github.com/warpdotdev/open-factory-spec/tree/a2e08ab586c0c962b19a74cec89781c8bd6f88fa

The companion project uses offline workers and the two recorded color pairs. It requires Node.js 22+ and npm. Run npm ci --ignore-scripts, then node run.mjs. Try node run.mjs --always-fail to see the retry limit.
