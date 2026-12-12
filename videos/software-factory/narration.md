## Would you ship it?

Watch the top of our video editor as I switch from English to German. Even after a reload, the buttons and tabs are still in German. Over twelve hundred tests passed, so would you ship it? Our software factory sent this change back. How does the factory turn an issue into a pull request?

## From a request to a test

Here’s the tricky part of asking a coding agent to add a language switch. If I open an English video and pick German, should the script change too? So the editor switches to German, but the video stays in English. On GitHub, I start the factory by adding this label to the issue as the repository owner. The first agent reads the issue and my comments. It writes a spec, a list of things we can check when the work comes back. It picks a route based on the type and size of the job. For a bug, we first have to reproduce it. For a standard feature like ours, we start with a plan.

## How agents share the work

So how do fresh agents share what they learned? They pass these files along, and the spec tells the builder what counts as done. Take these two buttons from the English catalog. The German catalog uses the same keys, so a button can look up its label in either language. We also need the editor to remember which catalog to use the next time we open it. So the builder saves the choice in the browser under this key. Pick German, and the browser stores the letters D E.

## What the tests missed

Now the factory itself runs the project checks. If they fail twice in a row, the builder gets the failing lines back. Our language switch passed those checks. But would a broken translation fail a test? One of our two reviewers removed the translation lookup, and a test failed as expected. Now watch the actual recording again, and keep an eye on the arrow beside English.

## The missing arrow

In English, there’s room for the arrow and a small gap before the edge of the window. In German, the longer labels push the arrow right off the screen. The verifier recorded this run in a window sixteen hundred pixels wide. Our layout check measured the German header at 1618. Those eighteen pixels are enough to fail verification. The test asked whether the right words appeared. The layout check asked whether the whole control was still inside the window.

## Where the change goes next

Here’s the rule in our factory configuration that routes a failed verification back to the builder. Now the builder has a measurement and the exact control to fix. We cap the automatic rework at two rounds, because each attempt costs time and money. On a successful run, the factory packages the change with the report, screenshots, and a recording. I can watch the recording alongside the code before deciding whether to merge.

## The human decision

To send it back, I leave review comments and add this label to the issue. For this change, I’d check that the dropdown arrow stays visible after a reload in German. So try writing your next issue around the moment you want to see in that recording.
