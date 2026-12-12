## What is a software factory?

A software factory is a repeatable way to turn a request into a change that someone can review. I'm building my own video editor called Sketchcast, and I made the video you're watching with it. Take a look at the editor as I switch from dark mode to light mode. The panels change color, but the video in the middle stays exactly the same. I asked for that in a GitHub issue.

## From issue to pull request

What came back was a pull request with a recording of someone actually trying the feature. And the most interesting part is what happened in between.

## Same issue, two developers

Imagine you and I get the same issue. Add a theme switch to the editor. We both use the same coding agent. It writes the code, runs the tests, and everything passes. You open a pull request. I spend extra tokens asking a second agent to try the switch in the editor. It switches to light mode and spots something the tests missed. Can you read that letter B? Now imagine you're reviewing both pull requests. Both say the tests passed. Which one did somebody actually try?

## Why share a workflow?

Without a shared workflow, every developer decides how to use AI, which checks to skip, and how many tokens to spend. Even on my own, I might remember to check the editor on Monday and forget on Friday. With a software factory, we make that decision once, as a team. For a change to the editor, run the tests automatically. Then have a verifier try the feature and record what happens. Now every reviewer gets the same kind of proof, whoever picked up the issue.

## Three pieces

Let me show you the three pieces I use to put that together. GitHub Actions starts the work, a blueprint describes the steps, and JavaScript hands out the jobs. This is issue number four in the Sketchcast repository. My editor was dark by default, and I wanted a button to switch to light mode. After a reload, the editor should remember which one I picked.

## What should stay the same?

And if I'm editing a dark video, switching the editor to light mode should leave that video alone. That last detail matters because a coding agent could change every background on the page and think it was finished. Now we have something specific we can ask a second agent to check.

## Who writes the checks?

But who actually writes the checks? I set up the checks every change has to pass, like compiling the code and running the test suite. For this particular feature, the intake agent turns my request into a list of things we can observe. Take this one. If I pick light mode and reload the editor, it should still be light. The builder writes the code and adds tests for the new behavior.

## What a passing test tells you

For example, this test clicks the switch and checks that the editor saved the word light. Now imagine that test passes, but the editor never reads the saved value when it starts up. A separate verifier opens the real editor, reloads it, and looks at what comes back. One check tells us the choice was saved. The other tells us the user got it back.

## GitHub Actions starts the work

To start the factory, I add a label to the issue. Here's the whole idea behind the trigger. GitHub runs a workflow when somebody adds a label to an issue. The first job checks which label it was and who put it there. In my project, only the repository owner can start this run.

## Hand off to JavaScript

That means somebody can report a problem without automatically spending my agent budget. Once the project is set up on the runner, the workflow calls a JavaScript file with Node. If you're building your own, you can start with just that handoff. Read the issue from the event file and print the title in the run log. Now you can test the trigger before you connect a single agent.

## Warp’s Open Factory Spec

So how does the program decide which worker to call? I wanted to keep that decision in a file I could review. The team at Warp published a format called the Open Factory Specification. It gives us a common way to describe workers, how work moves between them, and what starts a run.

## The blueprint in Sketchcast

The original theme switch ran on an earlier version of my factory. Here's how I describe that same process today. Open the factory folder and you'll find the blueprint alongside the worker instructions. Think of a stage as a job, and a worker as the one responsible for doing it. For example, the builder can edit the product, while the verifier opens the editor and records what happens.

## Two meanings of spec

I've used the word spec twice here, and it answers two different questions. The feature spec says what the editor should do. Pick light mode, reload, and it should stay light. Warp's spec answers a different question. How do I describe the factory that builds and tests that feature?

## Find the verifier

Imagine you open my repository tomorrow. Where would you look to find out who tests the switch? Start with factory dot YAML. The first line tells tools which version of the format I'm using. Look inside the blueprint for the verification stage. Two lines tell us who does the job and where to find the instructions. Follow the worker name to its Markdown file. The verifier's standing job is to try the real app and record proof. Follow the prompt to a second file. These instructions tell the verifier how to check this particular change.

## What starts a run?

There's one more question. What wakes the factory up? An automation describes the event. Here it's a GitHub issue getting the factory go label. In my setup, GitHub Actions listens for that label, checks who added it, and starts the JavaScript runner.

## Catch a typo before running

Here's why a shared format helps. Watch what happens if I misspell the worker field. The schema is a set of rules a program can check. It catches the typo before I spend anything on an agent. Fix the spelling and the file passes. Does light mode survive a reload? Only testing the editor can tell us.

## How to read a blueprint

Think of a blueprint as a map. Put an issue at the entrance and follow it from job to job. In Warp's format, start tells you where to begin. In my factory, every issue starts at intake. Each stage can name a worker, point to its instructions, and list the next stops. So Warp gives me a way to draw the map. I choose the routes. Sketchcast keeps those routes in one blueprint. Under my own extension, I call them playbooks.

## Bug or feature?

Intake makes two decisions. What kind of work is this? And how big is it? Imagine the editor already promises to remember my theme. I pick dark, reload, and the screen goes white. That's a bug. The verifier reproduces it and writes down the steps so the builder can repeat them. Now change just the request. If the editor has never saved my theme, adding that behavior is a feature. Same white screen. Different first job. For the bug we reproduce it. For this feature we plan how to store the choice.

## Small or standard?

Size changes the route too. Suppose I want to rename the existing switch from Theme to Appearance. One label, one obvious edit. That's small. The builder works straight from the spec. Saving a theme for each project adds a field to the project file. That takes the standard route, starting with a plan. After the checks, one reviewer looks at the small change. Two look at the standard change. Both still have to pass verification in the editor before I get a pull request.

## When a small task grows

But what if intake guesses wrong? Say the builder discovers it needs a new saved field. Before editing, it returns bigger and explains why. JavaScript reads that result and sends the feature to planning. Now it follows the full route. Start with one route of your own. When a bug needs proof before you start coding, add a reproduction step.

## Give each outcome a destination

The blueprint connects those jobs. If verification passes, move on to the pull request. If something fails, send the problem back to the builder. That file describes the decision, but we still need a program to make it.

## How JavaScript delegates

Here's the JavaScript at the center of Sketchcast. Keep an eye on the variable called key. It holds the name of the current stage. We use that name to look up the instructions, then hand the job to this function. Now look inside that function.

## Command or agent?

If the stage has a command, we run it directly. That's how we run the project checks without asking a language model to type a command for us. Otherwise, the runner starts an agent with the instructions for that job.

## What the agent receives

The runner looks up the worker and builds a prompt for the current stage. For the verifier, that means opening the editor, trying the switch, reloading the page, and recording the result.

## Why Claude returns JSON

Imagine Claude tells me the switch works, but the editor forgets my choice when I reload. I know what to do. But how does my JavaScript know which job to run next? I ask Claude to fill out a little form. One box says what to do, and another says why. JSON is a way to write down those boxes as names and values that a program can read. Here, the name is outcome. Its value is rework, which means the builder needs another try.

## Ask Claude for structured output

Here's how I ask for that in Claude Code. The dash P option runs a single prompt. With output format set to JSON, Claude sends back a package my script can open. That package can still contain an ordinary sentence. I also need to tell Claude which boxes to fill in. That's what the JSON schema does. Think of it as the blank form. For the verifier, I allow three outcomes. Pass, rework, or blocked.

## Read the completed form

We take the allowed answers straight from the routes in the blueprint. JavaScript parses the reply and looks inside a field called structured output. That's where Claude puts the completed form. My runner checks that the form is filled out correctly. If it's missing or invalid, the run stops.

## Route the result

Both paths give the runner an outcome. The runner finds the matching route and saves its destination as the next stage.

## One answer, two workflows

Now watch the same answer travel through two different workflows. When I'm adding the theme switch, rework sends the job back to the feature builder. If I'm fixing a reported bug, that same word sends it to the bug fix builder instead. The workflow decides who gets the job. The problems list tells that person or agent what to fix. My script writes those details to a file. The next builder reads it and knows exactly what to try again.

## Back to the editor

That's the handoff I used to manage in chat. Let's see what the verifier actually found.

## The first attempt

The switch worked on the first attempt, but something looked wrong when the verifier opened the list of transitions. Each of these little cards uses the letters A and B to show how one scene changes into another. Here's a recreation using the colors from the first report. Can you see the B? It's white on an almost white background.

## Send it back to the builder

The verifier sent that exact problem back to the builder. The builder fixed the text color and added a test to catch the same mistake in the future. On the second run, you can read the letter again. The new test measures the contrast between the letter and the paper behind it. The builder set the minimum at 4.5 to 1.

## What happens next time?

Suppose a future change turns that letter white again. Now the automated check catches the mistake before the verifier even opens the editor. The first time, someone had to notice the problem. Now the project has a test for it.

## Proof before merge

And remember the video in the middle? I compared the two preview images from the same session, and they matched byte for byte. That's what I want to see when I open the pull request. I can review the code, watch the feature working, and decide whether to merge it.

## Build your first factory

If you want to try this yourself, start with one issue and one label. Open the starter project. You'll find two YAML files, and they do different jobs. The first one lives under GitHub workflows. When I add the label, GitHub Actions starts my JavaScript program. The second file is the factory blueprint. It lists the jobs, who does each one, and where the result goes. JavaScript manages the workflow. It reads the blueprint and picks the first job.

## Run locally, then connect Claude

Try it locally first. Install the dependencies, then run the script. The example uses pretend workers, so it costs nothing. Watch the letter B. The first color fails, the builder tries again, and the second color passes. Once that works, you can replace one pretend worker with a call to Claude. Use Claude with dash P to give it one job. Ask for the result as JSON and check the fields. Claude answers one question. Your JavaScript decides what happens next.

## Set limits before going live

Before connecting a real agent, decide who can start a run and what that run can touch. In this example, only the owner of my personal repository can start the job by adding the label. Anyone who can file an issue can put instructions in the text. Treat that text as data. Give the worker an isolated workspace. Keep deployment keys out of it, and give the demo read access only. Keep publishing separate. Review the changes and the recording before you approve a merge.

## Improve one thing at a time

Then improve the factory by watching where it spends time, where it spends money, and where it gets stuck. If the same bug keeps coming back, turn it into a test, like we did with the letter B. Try forcing a failure in the starter project. Watch it stop after two retries and ask for help. Set a time limit and a spending limit, then measure again before adding more agents.

## Your first handoff

Put it all together. GitHub Actions starts the run, the blueprint defines the jobs, JavaScript coordinates them, and Claude handles one job at a time. Start with the handoff you keep repeating every day. That's the first part of your factory.
