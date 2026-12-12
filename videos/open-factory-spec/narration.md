# Beyond Coding Agents: Software Factories Explained

## Ten developers, ten agent setups

Imagine ten developers on your team, each with a different coding agent setup. Only one of them has taught their agent to reload the page after changing a setting.

Your coding agent has just built a dark mode switch. Every test is green. You refresh the page. Light mode is back.

What if one pull request could teach every agent on your team to catch this bug?

## Two agents, two kinds of work

That’s what I want from a software factory. A team agrees on how its agents build and check changes. Then even someone who doesn’t write code can get a fix shipped through that same process.

Our product manager opens an issue and adds the factory label. Keep dark mode on after a reload. The first agent changes the code to save that preference. A second agent handles quality assurance. It picks dark mode, reloads the page, and checks the result.

For a bug fix, we need to see what’s broken before we touch the code. First, make the bug happen again. Then write a test that catches it. But what if the request is a new feature? Make the editor follow my computer’s theme. Should a manual choice override the system setting? We want the agent to ask, then plan the change.

So a bug starts with a failing test, and a feature starts with an agreed plan. From there, one agent implements the change. Another checks it in the browser. A developer reviews the evidence.

The next time a bug comes in, nobody has to remember which instructions to paste into a chat. But where does the team put those instructions so everyone can review and improve them?

## The Open Factory Spec

The team at Warp has published a format for exactly this. They call it the Open Factory Spec.

We write the workflow in YAML and Markdown. A program called a runtime reads those files, starts the workers, and coordinates the handoffs.

The file at the top defines shared settings, like our default model.

Workers are the agents that take on different jobs.

Our review stage tells the reviewer which skill to use for settings changes.

## Skills, scoring and factory.yaml

Skills are procedures that several workers can share.

A scorer grades a run against criteria you choose.

Benchmarks let you compare different setups on the same tasks.

Let’s open the file at the root. This example uses version zero point one of the spec. Our repository is called editor. Under worker defaults, the harness tells us which tool runs the agent. We chose Anthropic’s Claude Code with the Opus model.

## Workers and skills

A worker is an agent with a particular job, and the Foreman is the worker that coordinates the request.

For our bug, the Foreman can ask which browser the problem happened in. The builder changes how the editor saves your choice. The reviewer tries to break the fix.

At the top of the reviewer’s Markdown file, only the model changes. We switch from Opus to Sonnet and keep the same tool. Below that, we write instructions that apply to every review, like asking for evidence before passing a change.

The exact steps for testing a setting can live in a separate skill. Change it through the interface, reload, and compare the result with what you picked.

## Blueprints and stages

So who tells the builder when to hand the change to the reviewer?

That’s the job of a blueprint, an optional workflow in factory dot YAML. You name the stages, assign each one a worker, and describe how work moves between them.

The review stage gives the reviewer the request and the code change. For settings changes, the prompt says to follow the check settings skill and attach the before and after results.

## Transitions and gates

In the YAML, worker picks the reviewer. Prompt points to that Markdown file. The Foreman reads the review result. Under the key named to, it checks each when condition in order. A pass leads to verify. Rework sends us back to build. We chose these conditions for our team.

Watch what happens when the page turns white. The reviewer sends the bug back with the steps to reproduce it. The builder saves the preference. The reviewer tries again, and this time the change moves on to verification.

The reviewer just tested dark mode. The verify stage asks a broader question. Did we break anything else? On our team, a clean build runs the full test suite, including the new reload test.

Here’s a decision for a human. Save this preference on one device, or sync it across the account? We can add a human gate that waits for the product manager to approve the plan.

## Automations, webhooks and runners

An automation can start work when someone adds a particular label to an issue. A webhook lets an outside system, like your support desk, tell the factory about a new report. A runner describes the environment where the work happens, including the operating system and setup commands.

Install the browser and the project dependencies there, and the person reporting the bug needs no local setup.

## Scorers and benchmarks

Now suppose we want to know how often reviewers actually follow our new procedure. That’s a question we can ask a scorer.

We could ask a language model to look for one thing. Did the reviewer record what happened after the refresh? That score tells us what the reviewer documented. The browser test still tells us whether the feature works.

A benchmark answers a different question. Would adding this skill improve results across a whole set of tasks?

Take three old bugs. A forgotten language setting, a font size that resets, and our dark mode bug. Run those same tasks twice, once with the skill and once without it. Compare how many fixes survive a reload and what each run costs before you roll out the change.

## Sharing the fix and running the factory

Here’s why I like this approach. That developer with the extra browser check can propose it in a pull request. Once the team merges that update, every review that follows this prompt uses the new version of the skill.

Back to our bug. Once verification passes, our factory opens a separate pull request with the fix and the browser results. A developer checks the results, reviews the code, and merges the fix. Our release pipeline deploys it to the editor.

Now our product manager tries the same steps in the live editor. Pick dark mode. Refresh. It stays dark.

So where can you run this factory? You need a runtime. The team at Warp provides a hosted runtime. You can also build your own. That’s what I’m doing in Sketchcast with GitHub Actions and JavaScript. I’ll save the code for another video.
