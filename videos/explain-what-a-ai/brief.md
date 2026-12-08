# Brief: What an AI eval is

- Title: What an AI eval is, and why "try it twice" isn't testing
- Style: explainer, kind "How it works", full 16:9 only (`"format": "full"`), about 90 to 120 seconds
- Viewer: developers who call an LLM API and have never written an eval. Plain words; "eval" is explained as "a test for answers" the first time it is said.

## Opening line

Shared pain: "If you're like me, you change a prompt, try it twice, and call it done."

## Running example

A support bot that sorts tickets into "billing", "bug" or "other". The right answer is exact, so the grader is a plain string match.

## Parts

1. The problem: I tweak the prompt, try two tickets, it looks fine (code of the prompt, the edit as a morph).
2. What it costs: one ticket that used to be "billing" is now "other", and nobody noticed (split blocks, old answer next to new, red verdict).
3. The name: an eval is ten tickets with their right answers, the model, a string-match grader and a score (sketch built up step by step).
4. Walk through it: our own script runs, 10/10 with the old prompt, 9/10 after the edit, the failing ticket printed (terminal recording, then a chart of the two pass rates).
5. The catch and my take: the eval only knows your ten tickets, so every production bug becomes ticket eleven. Then "So while…", the take, the question.

## Catch, take, ending

- Catch: your eval only knows the cases you wrote. Ten tickets pass, and the eleventh kind still breaks in production.
- Take: "If you're changing a prompt by feel, you're not engineering, you're guessing."
- Ending: "Let me know how you test your prompts today, or if you just try it twice like I used to."
- Thumbnail: "Stop testing prompts by feel"

## To capture, record or draw

- The eval script: a tickets file with 10 cases, a loop that calls the model, string match, printed pass rate.
- A terminal recording of it, before and after the prompt edit.
- A recording of trying the prompt by hand on two tickets.
- One shot of a real source on evals (Anthropic's docs page on building evals).

## What the first version found

- The brief's edit ("If unsure, answer other.") broke ticket seven in only 1 of 6 runs, so it was replaced by "If it is a question, answer other.", which failed tickets 2, 5 and 9 (all billing questions) in 3 of 3 runs: 10/10 before, 7/10 after.
- The running example is now ticket nine, "Can I pay with PayPal?": billing with the old prompt, other with the new.
- The demo runs Claude Haiku 5.5 through `claude -p`, in /tmp/ai-eval-demo (eval.mjs, try.mjs, tickets.json, prompt-old.txt, prompt-new.txt). Every terminal line in the video is its real output.
- Sources: platform.claude.com/docs/en/about-claude/use-case-guides/ticket-routing and platform.claude.com/docs/en/test-and-evaluate/develop-tests.
- Still open: a screen recording of the eval running (the critic asks for a clip), and the last scene is for the owner to film.
