## What is a software factory?

A software factory is a repeatable way to turn a request into a change that someone can review. Think about the last time you asked a coding agent to fix something. It wrote some code, and then you probably asked it to run the tests. Maybe you found a problem, pasted the error back into the chat, and asked it to try again. Notice how much of that work you did yourself. You were deciding what the software should do, and you were keeping track of what had to happen next. A factory takes over that second job. You write down the steps, who does each one, and what happens when something goes wrong. A person can do a step, a program can do it, or you can give it to an agent.

## The promise at checkout

Let's build one that you can run on your laptop, and then see how we use the same ideas in our video editor. Imagine you run an online store and you want to offer free shipping on orders of $50 or more. You try an order for $60, see free shipping, and everything looks fine. But what happens when somebody spends exactly $50? That's the first thing I'd write down, before picking a model or installing any tools.

## Turn a request into examples

Our request goes in a file called request.md. We count money in cents, so our threshold is 5,000 cents. Now we can turn the promise we made to our customers into three examples. One cent below the limit, shipping still costs money. At the limit and one cent above it, shipping is free. Those examples are our acceptance criteria, the conditions a change needs to meet.

## Write the check

In the project folder, open the file that checks the shipping rule. Each row pairs an order total with the answer we expect. The check takes a function, gives it each of those totals, and compares its answer with the expected one. Here's the first version of the function.

## Can you spot the bug?

Pause for a second and see if you can predict which row will fail. Greater than 5,000 leaves out 5,000 itself. So the middle row fails, even though the other two pass. Change that comparison to greater than or equal, and the same three examples all pass. Keep those examples separate from the code that proposes a fix. That way, the person or agent writing the change has a clear target, and you can review any change to the target separately.

## Warp’s Open Factory Spec

Now we need a way to describe the order of the work. The team at Warp published a format called the Open Factory Specification. It's an open format for keeping the definition of a software factory in your repository. It gives us a common way to describe workers, how work moves between them, and what starts a run.

## Two different specs

The word specification can mean two different things here. The shipping request describes what customers should get. The second specification describes how the team delivers that feature. On the left is the definition, and on the right is the program that reads it and actually runs the steps. Warp has its own implementation, but we're going to write a tiny one ourselves. Our demo implements a small subset of version 0.1.

## Write the blueprint

Open the factory file in the main project folder. The version at the top tells you which format we're using. The blueprint is the part that tells you where to start and where you can go next. Our first stage is called build, and the worker assigned to it is the builder. A stage is a job, and a worker is who you give that job to.

## Workers and destinations

Open the builder's folder and you'll see its instructions. It gets the request and any failing example, and its job is to propose a shipping rule. Back in the blueprint, the build stage always goes to check. After check, we have a choice. A pass takes us to review, and a failure takes us back to build with the result. The last stage shows the proposal to a human and ends the run.

## Read and run the blueprint

Let's open the runner and connect those arrows to real code. The YAML parser converts the contents of the file into a JavaScript object. We use the starting name to find the first stage in that object. The loop handles one stage at a time. For the first run, our builder just takes the next of two prepared proposals. That lets you reproduce the mistake and the fix without an account or an API key.

## Choose the next stage

The check stage calls the function we wrote earlier and gets back either pass or rework. Here's the line that makes the whole thing work. If the destination is a name, we just go there. If it's a list, we find the entry whose condition matches the result and read its stage. Matching those exact words is a convention we chose for this little runner.

## Bound the retry loop

Now consider what happens if the builder makes the same mistake every time. We stop after two attempts and ask for help, so a bad request can't keep the builder busy forever.

## Run the factory

In the starter folder, install the dependencies and run the entry file with Node. Follow the middle row on the first attempt. 5,000 comes back false, so the runner picks rework and calls the builder a second time. This time the middle row is true, and we reach human review.

## Force a failure

Now try a little experiment. Change the second proposal so it makes the same mistake as the first, and run it again. Both attempts fail, and the process stops without offering a change for review. Remember to restore the original comparison when you finish.

## Connect a coding agent

So where would a real coding agent fit into this? Keep the check and the routing exactly as they are, and replace the part that supplies the candidate. Here's a simple way to try that with a coding assistant you already use. Give it the request, the builder instructions, and the actual failure from the last attempt. Ask for a small piece of data that describes the rule, like this. Our optional adapter accepts a comparison and a threshold in cents. It checks both values and turns them into a function using code we control.

## The agent boundary

Save the response as a proposal file and run the same factory with that file as an argument. Here I'm using a saved example response, so you can run this part offline too. For a fully automated version, a call to your model would go where we read that response. Send back the failed example on the next attempt, and keep the retry limit outside the model. If you let an agent edit an entire repository, use an isolated checkout and keep publishing credentials out of that environment.

## Inside Sketchcast

Now take a look at the same pieces in Sketchcast. Instead of starting the run from a terminal, the repository owner can add a label to a GitHub issue. An intake agent writes acceptance criteria and chooses the next stage. If someone reports a bug, we try to reproduce it first. For a standard feature, we start by planning the change. Both routes come back together at build, then go through automated checks, review, and verification.

## Project-specific rules

Here's a detail you'll notice if you open our factory file. The fields under this key are extensions that our own runner understands. For example, this is where we tell it to run the project's check command. Passing those checks still leaves a question about what the user actually sees.

## What the recording catches

Watch the little arrow on the right as this editor switches to German. The translated labels fit our tests, but they pushed the arrow outside the window. So our verifier recorded the problem, and the report gives the builder a measurement it can work with. On a successful run the pull request includes a recording, so a human can review the behavior alongside the code.

## Build yours

If you're building your own, take the last issue you finished and open the review comments. Find one thing you had to ask for twice, and turn it into a check that can fail. Give that failure a destination and decide when the factory should stop and ask you for help. Then run a broken change through it on purpose. If you can see exactly why it stopped, you're ready to give it the next real issue.
