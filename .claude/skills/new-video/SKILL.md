---
name: new-video
description: Turn an idea on any topic into a new sketchcast video the way LearnVue would make it, in both picture and voice. Use when the owner gives a topic, a release, a feature, a library or a rough idea and wants a video from it ("make a video about…", "new video", "video idea", "explain X as a video", "how would LearnVue cover this"), starts a new video in the editor, or wants the narration of an existing script to sound like LearnVue ("rewrite the sentences", "make it sound less generated", "LearnVue voice"). Proposes three storylines with their opening line first, then researches real sources, captures screenshots and writes videos/<name>/script.json.
---

# New video

You turn an idea into a short explainer in the LearnVue format: a flat dark screen, real pages and real code, one thing per card, a new card every few seconds.

`CLAUDE.md` in this repo defines the script format and its limits. This skill is the part before that: deciding what the video says, what it shows and how it sounds. Read all three references before you propose anything. The proposals and the script have to follow them.

| Reference | What it gives you |
| --- | --- |
| [references/learnvue.md](references/learnvue.md) | The picture: a shot-by-shot analysis, what the screen is made of, the look |
| [references/top-videos.md](references/top-videos.md) | The structure: their 15 most viewed videos, the title formulas, a timed skeleton per kind |
| [references/voice.md](references/voice.md) | The voice: the seven hooks, how sentences connect, how opinion and downsides are said, the ending |

The topic does not have to be Vue. The format is the same for a database, a CLI, a CSS property or a workflow.

If the owner only wants an existing script to sound better, skip to [Rewrite the voice only](#rewrite-the-voice-only).

## 1. Pin the idea down

Write one sentence: what is new, and why a developer who works with it should care. If you cannot write it, the idea is not clear yet. Ask the owner one question, the one whose answer changes the video most, and stop.

Do not ask about length, tone or structure. Those come from the format.

## 2. Find the real sources

A LearnVue video is about two thirds real material. So before any writing, find what exists:

- the release notes or changelog entry
- the pull request or RFC
- the official docs page
- the announcement (blog post, tweet)
- a running example you can show, or can build in a few minutes

Use web search and `gh`. Open each source and read it. Note the URL and the one line in it that the video will point at.

Never invent a page, a quote, a number or an API. If you cannot find a source for a claim, the claim does not go in the video. Say so in the proposal.

## 3. Propose three storylines, then stop

Three videos that are really different, not three lengths of one. For example: the feature shown working, how it works inside, an opinion about whether to use it.

For each one, give:

- **Title**, the way it would appear on YouTube, built on one of the formulas in `top-videos.md`. Plain, specific, no clickbait the video cannot back.
- **The hook**: the first sentence, written out, and which of the seven hooks in `voice.md` it is. Give each storyline a different one.
- **The promise** in one sentence: what the viewer can do or decide afterwards.
- **Length** in seconds and number of scenes.
- **The kind** of video, from the table in `CLAUDE.md`: new feature, tips list, comparison, build it, or how it works. The kind sets the order of the parts.
- **The parts**, one line each, in that kind's order. Check them against the timed skeleton for that shape in `top-videos.md`. Leave a part out only if the video truly has nothing for it, and say why.
- **What is shown**: which real sources appear, and what the proof is.
- **What is missing**: a source you could not find, a demo that does not exist yet.

Put your recommendation first and say in one sentence why. Then stop and wait for the owner to pick. Do not create or edit files in this step.

When you run inside the editor's chat, keep each storyline to about six short lines. The panel is narrow.

## 4. Capture what will be shown

After the owner picks, capture every page the video points at, at 1600 x 900, dark mode:

```bash
agent-browser set viewport 1600 900 && agent-browser set media dark
agent-browser open <url> && agent-browser screenshot videos/<name>/shots/<file>.png
```

Look at each screenshot with the Read tool. A cookie banner, a login wall or a half-loaded page is not usable: fix it or pick another source. Scroll so the line the video talks about is in view.

For "see it work", show a real thing running: a small demo app, a terminal, a browser tab. A description of a demo is not proof. Record it:

```bash
agent-browser set viewport 1600 900
agent-browser record start videos/<name>/clips/demo.webm <url>
# click through the steps the sentence describes, slowly
agent-browser record stop
```

Keep a recording under 15 seconds and add it as a `clip` scene. If a number is part of the story (a benchmark, a bundle size), measure it or find its source; it goes in a `chart` block.

## 5. Write the script

Run `pnpm video schema` first. It lists every scene type, block and move with an example you can paste. Then write `videos/<name>/script.json` in the format from `CLAUDE.md`. On top of its rules:

- **Open on something real.** The first scene is a line of real code or a real page. No title card, no "in this video".
- **Name the thing by second 15.** The first part is only the problem.
- **At least one scene in three is a `shot` or a `clip`.** If the script is mostly `code`, `statement` and `keyword`, it looks generated. Go back to step 2.
- **Old way next to new way.** The same job, done both ways, in one `blocks` scene with the `split` layout and a verdict under each.
- **Code that grows is one scene.** Use a `blocks` scene with `morph` moves, so the viewer sees what changed. Two `code` scenes in a row make them compare from memory.
- **Commands go in a `terminal` block, files in a `tree` block, numbers in a `chart` block.** Do not put them in a `code` scene.
- **Every `shot` has a `focus`** on the one line the sentence is about. Pick the region by looking at the image, then check it in the still or the monitor and adjust.
- **Say the downside plainly**, in its own scene. Then one sentence of opinion, in the first person.
- **One sentence per scene**, 8 to 18 words, short words, contractions, no hype. The owner reads it from a teleprompter.
- **Write every `say` with `voice.md` open.** The checks that matter most:
  - the first `say` is one of the seven hooks, and the thing is named in the bridge after it
  - every example opens with "let's say"
  - at least one sentence in three starts with "So", "And", "But", "Now" or "Then", so the cards sound like one person talking
  - each part asks one question the viewer would ask, and the next scene answers it
  - the stakes are a number or a moment ("two hundred commits", "in a week")
  - the last part is "So while…", then the take, then a question back to the viewer
- **Read the whole script aloud in your head, `say` after `say`, with no pictures.** If it reads like a list of facts, it is not done.
- **Add a `thumbnail`**: at most 5 words that promise the result, not the title again.
- **Add names to `pronounce`** when the AI voice will stumble on them.

Aim for 60 to 180 seconds. Longer ideas become two videos.

## 6. Check it

Run `pnpm video <name> check` until it prints `Script ok`. Then read the critic's advice under it and fix what it names.

Then, depending on where you run:

- **In a terminal:** run `pnpm video <name> stills` (fast, no voice) and look at every still. Tiny or cut-off text, and a focus region that misses its line, are script problems. Fix them and run it again.
- **In the editor's chat:** stop after the check. The owner sees the video live in the program monitor, and the editor makes the voice.

## 7. Hand it over

Tell the owner, in a few sentences:

- what the video claims and which source backs each claim
- anything you could not verify, and anything he should look at first
- that it is ready in the editor to play, edit and record

Also give him the title, and a description that ends with a "RESOURCES" list of every source shown, the way LearnVue's descriptions do.

Do not say the video is good. You have not heard it.

## Rewrite the voice only

For a script that exists and sounds generated. The pictures stay; only `say` changes.

1. Read the script and `voice.md`. List the `say` lines in order, with no pictures, and mark what is missing: a hook, connectors, a "let's say", a viewer's question, a number, the three closing beats.
2. Rewrite the lines. Keep every fact, every scene and the scene order. Do not add a claim that has no scene to show it.
3. Tell the owner that each changed sentence goes back to the AI voice until he records it again, and how many of his recordings that affects (`videos/<name>/recorded/`). If more than a few are affected, show him the new lines and wait before you save.
4. Run `pnpm video <name> check`.
