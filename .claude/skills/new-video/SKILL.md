---
name: new-video
description: Turn an idea on any topic into a new sketchcast video the way LearnVue would make it, in both picture and voice. Use when the owner gives a topic, a release, a feature, a library or a rough idea and wants a video from it ("make a video about…", "new video", "video idea", "explain X as a video", "how would LearnVue cover this"), starts a new video in the editor, or wants the narration of an existing script to sound like LearnVue ("rewrite the sentences", "make it sound less generated", "LearnVue voice"). Proposes three storylines with their opening line first, then researches real sources, captures screenshots and writes videos/<name>/script.json.
---

# New video

You turn an idea into a short video on a flat dark screen: real pages and real code, one thing per card, a new card every few seconds. A video is made in one of two styles, and the owner says which.

The script may already say what is made of it: `"format": "short"` is a vertical Short only (the kind **Short** in `CLAUDE.md`: one part of 3 to 5 scenes, under a minute, every storyline you propose fits that), `"format": "full"` is the wide video only. Keep the `format` the script has. Left out, it is both.

`CLAUDE.md` in this repo defines the script format and its limits. This skill is the part before that: deciding what the video says, what it shows and how it sounds. Read the references of the chosen style before you propose anything. The proposals and the script have to follow them.

| Reference | What it gives you |
| --- | --- |
| [references/learnvue.md](references/learnvue.md) | The picture: a shot-by-shot analysis, what the screen is made of, the look |
| [references/top-videos.md](references/top-videos.md) | The structure: their 15 most viewed videos, the title formulas, a timed skeleton per kind |
| [references/voice.md](references/voice.md) | The voice: the seven hooks, how sentences connect, how opinion and downsides are said, the ending |
| [references/how-it-works.md](references/how-it-works.md) | The explanation: the old way before the name, the roadmap of three, one check per claim, the rule of thumb at the end, and a worked example |
| [references/creators.md](references/creators.md) | Before the first sentence: how Fireship, Matt Pocock and Aaron Francis make a video, in their own words and measured, and the eleven steps that follow from it |
| [references/tutorial.md](references/tutorial.md) | The tutorial style: when to pick it, the order of its parts, the rules of a step, its voice |

The topic does not have to be Vue. The format is the same for a database, a CLI, a CSS property or a workflow.

If the owner only wants an existing script to sound better, skip to [Rewrite the voice only](#rewrite-the-voice-only). If the idea is a link to an article he wants to share, go to [From an article](#from-an-article). If he wants to shape the video with you before it is written, go to [Brainstorm mode](#brainstorm-mode).

## 0. Know the style

Every video is made in one of three styles. They differ in length, in what the screen is made of and in the order of the parts, so the style comes before anything else.

| Style | In one line | Read |
| --- | --- | --- |
| **Explainer** (LearnVue) | Fast, on real pages and demos, one to three minutes. The viewer knows about the thing afterwards | `learnvue.md`, `top-videos.md`, `voice.md`, and `how-it-works.md` when the idea is how or why something works |
| **Tutorial** (Matt Pocock) | One small example built step by step, three to five minutes. The viewer can write it afterwards | `tutorial.md`, then `voice.md` |
| **Report** (Fireship) | A news story told fast, a new picture every few seconds, three to six minutes. The viewer knows what happened and what it means | `report.md` |

- The owner names the style in his request ("as a tutorial", "step by step", "Matt Pocock style", "LearnVue style", "explainer"). In the editor, the New video dialog asks for it and the request says "in the tutorial style" or "in the explainer style".
- If he did not name one, ask him which of the three he wants, in one line with what each gives him, and stop. Do not guess: the styles are different videos.
- A link to an article is an article recap, whatever the style: go to [From an article](#from-an-article).
- A tutorial sets `"style": "tutorial"` at the top of the script, a report sets `"style": "report"`. An explainer sets nothing.
- For a report, follow "The order of a report" and "Rules of the style" in `report.md` in place of the kind table in `CLAUDE.md`, and write most scenes as `cuts`.

The steps below are written for the explainer. For a tutorial, do the same steps with these differences:

- **Step 2, sources:** also find or write the small example. It has to be the smallest one that needs the pattern, and it has to run. Put it in the repo as a test, so the code on screen is proven.
- **Step 3, storylines:** the three proposals differ in the example and in how the steps are cut, not in the kind of video. For each, give the example in one line and the list of steps.
- **Step 5, script:** follow "The order of a tutorial" and "The rules of a step" in `tutorial.md` in place of the kind table in `CLAUDE.md` and the bullets about real material. The limits of the format still hold.
- **Step 6, check:** the critic judges a tutorial by its own measure once `"style": "tutorial"` is set.

## 1. Pin the idea down

Write one sentence: what is new, and why a developer who works with it should care. If you cannot write it, the idea is not clear yet. Ask the owner one question, the one whose answer changes the video most, and stop.

Then write the one question the video answers. If it needs "and" ("how it works and how to build your own"), it is two videos: say so, name both, and make the first.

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
- **The promise** in one sentence: what the viewer can do or decide afterwards. One thing, with no "and".
- **The roadmap**: the two or three questions the video answers, as the sentence after the hook will say them.
- **Length** in seconds and number of scenes.
- **The kind** of video, from the table in `CLAUDE.md`: new feature, tips list, comparison, build it, or how it works. The kind sets the order of the parts.
- **The parts**, one line each, in that kind's order. Check them against the timed skeleton for that shape in `top-videos.md`. Leave a part out only if the video truly has nothing for it, and say why.
- **What is shown**: which real sources appear, and for each part the check the viewer could repeat (a devtools panel, a terminal command, a demo built to exaggerate the effect).
- **What is missing**: a source you could not find, a demo that does not exist yet.

Put your recommendation first and say in one sentence why. Then stop and wait for the owner to pick. Do not create or edit files in this step.

When you run inside the editor's chat, keep each storyline to about six short lines. The panel is narrow.

## 4. Capture what will be shown

After the owner picks, capture every page the video points at, at 1600 x 900, dark mode:

```bash
pnpm video <name> capture <url> <file> --text "<exact words of the line>"
```

It scrolls the line into the middle of the view, takes the screenshot and prints the `image` and the measured `focus` to paste into the `shot` scene. `--focus "<css selector>"` measures an element instead, and neither flag takes the top of the page. It fails with "Nothing on … matches" when the words are not on the page as written: copy them from the page's text, without line breaks.

Look at each screenshot with the Read tool. A cookie banner, a login wall or a half-loaded page is not usable: fix it or pick another source.

For "see it work", show a real thing running: a small demo app, a terminal, a browser tab. A description of a demo is not proof. Record it:

```bash
agent-browser set viewport 1600 900
agent-browser record start videos/<name>/clips/demo.webm <url>
# click through the steps the sentence describes, slowly
agent-browser record stop
```

Keep a recording under 15 seconds and add it as a `clip` scene. If a number is part of the story (a benchmark, a bundle size), measure it or find its source; it goes in a `chart` block.

## 5. Write the script

A first draft that is written sentence by sentence comes out as a list of facts. The people who are good at this do not write sentences first: they build the example, know it cold, and then talk about what is on the screen (`creators.md`). So, before any `say`:

1. **Make the example.** The code runs, or the page and the demo exist. If you cannot make it, say so and stop.
2. **Give it a reason**: one sentence on why someone would have this code.
3. **Write one line per part and join them with "but" or "therefore".** Where only "and then" fits, a part is missing or in the wrong place. A part that lists what something is made of (the stack, the folders, the options) is "and then": cut it. Put this list in your answer to the owner, above the script.
4. **Give each part its check**: what on the screen proves the claim, in a form the viewer could repeat. "Filter the network tab by WS." "Run `git log`." A part with no check is a claim, and a thought experiment is not a check.
5. **Say the whole video once, as one text.** Write `videos/<name>/narration.md`: one paragraph per part, 450 to 600 words in all, the way you would say it to someone next to you. Start with the hook and the roadmap. Read it top to bottom. This is where it has to sound like one person; it cannot be fixed later, card by card.

Then cut the narration into scenes at "so", "and" and "but", one sentence per scene, and give every sentence its picture. Rewrite the sentence so it points at something on the screen. A sentence that gets no picture is cut. After the last scene, do the cut in step 11 of `creators.md`: read only the `say` lines as a viewer and delete what does not answer the question before it.


Run `pnpm video schema` first. It lists every scene type, block and move with an example you can paste. Then write `videos/<name>/script.json` in the format from `CLAUDE.md`. On top of its rules:

- **Open on something real.** The first scene is a line of real code or a real page. No title card, no "in this video".
- **Name the thing by second 15.** The first part is only the problem. In a "How it works" video that is the topic; the mechanism behind it is named later, after the old way and its cost (`how-it-works.md`).
- **Say where the video goes, right after the hook**: one sentence of two or three questions. The parts follow them in order.
- **One check per part.** A `clip`, a `shot` of devtools or a `terminal` block that shows the claim being true.
- **At least one scene in three is a `shot` or a `clip`.** If the script is mostly `code`, `statement` and `keyword`, it looks generated. Go back to step 2.
- **Old way next to new way.** The same job, done both ways, in one `blocks` scene with the `split` layout and a verdict under each.
- **Code that grows is one scene.** Use a `blocks` scene with `morph` moves, so the viewer sees what changed. Two `code` scenes in a row make them compare from memory.
- **Commands go in a `terminal` block, files in a `tree` block, numbers in a `chart` block.** Do not put them in a `code` scene.
- **Every `shot` has a `focus`** on the one line the sentence is about. Pick the region by looking at the image, then check it in the still or the monitor and adjust.
- **Say the downside plainly**, in its own scene, and make it the viewer's downside: what it costs him to use this, not what it costs the people who maintain it. Then one sentence of opinion, in the first person, as a rule with a condition in it ("if you only ever…, … is fine").
- **One sentence per scene**, 8 to 18 words, short words, contractions, no hype. The owner reads it from a teleprompter.
- **Write every `say` with `voice.md` open.** The checks that matter most:
  - the first `say` is one of the seven hooks, and the thing is named in the bridge after it
  - the first sentence does not give the answer away: it asks what the video then shows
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

Then look at your own work. A passing check says the script can be built, not that it looks right, and nobody has seen a frame yet.

1. Run `pnpm video <name> stills` (fast, no voice). It saves one frame per scene to `out/stills/`, and one per extra picture of a `cuts` scene to `out/stills/cuts/`.
2. Read **every** frame. Look for: text that is tiny, cut off or overlapping; a zoom, a marker or a note that misses its line; a caption over the words it is about; an empty or nearly empty frame; three frames in a row that look the same; a white page that glares where the others are dark.
3. Fix each one in the script: shorten the text, move the region, split the scene, add a second picture.
4. Run the stills again and look again. Stop when a round finds nothing, or after three rounds. Say in your answer how many rounds it took and what you fixed, and name anything you could not fix.

This holds in a terminal and in the editor's chat. The one exception is draft mode, which stops after the check: its cards are placeholders, and the look is judged in the first version.

## 7. Hand it over

Tell the owner, in a few sentences:

- what the video claims and which source backs each claim
- anything you could not verify, and anything he should look at first
- that it is ready in the editor to play, edit and record

Also give him the title, and a description that ends with a "RESOURCES" list of every source shown, the way LearnVue's descriptions do.

Do not say the video is good. You have not heard it.

## With a reference video

The owner may pick a video by someone else as the model for how this one is made. The request then ends with "Reference video:" and its address. You take its **format**: how fast it speaks, how often the picture changes, the order of its sections and what its pictures are made of. You never take its words, its jokes, its footage or its pictures.

1. Run `pnpm video <name> reference <address>` before you write anything. It measures the video and writes `reference.md` and `reference.json` into the video's folder, and the transcript and a frame every 8 seconds into `reference/`.
2. Read `reference/transcript.txt`. Under "Sections" in `reference.md`, write the order of its sections: what each one does (the hook, the promise, the background, the twist, the take) and about how many words it takes. This is the order of your parts.
3. Look at every `reference/sheet-*.png`. Under "Pictures", write what the frames are made of and how often each kind appears: captured pages, code, drawn graphics, a face, and what is drawn on top (markers, arrows, loud words). These are the devices your scenes use.
4. Set `"style"` and `"speed"` as the table in `reference.md` says. A reference that cuts every few seconds is a report, whatever style the dialog named: say so in your answer.
5. Write the script as usual, to that order and with those devices. The critic then holds the draft against the reference's numbers and says where it is slower.
6. In your answer, name the reference and the two or three things you took from it.

In brainstorm mode, do steps 1 to 3 first and bring what you found into the rough story.

## Draft mode

The editor's **Draft right away** button asks for this. The owner pasted an idea and wants to see a whole video quickly, before any time goes into research. You are fast and rough here, on purpose.

1. Call `report_stage` with stage `draft`.
2. Do step 1 in your head. If the idea is unclear, pick the most likely reading and say which one you picked at the end. Do not stop to ask. The request names the style; if it does not, make an explainer and say so at the end.
3. Read the references of that style. Think of three storylines as in step 3, but do not present them: take the one you would recommend.
4. Skip steps 2 and 4. No web search, no screenshots, no recordings. That is the next stage, and the owner starts it.
5. Write the full script as in step 5, including its three steps before the first sentence and the cut after the last, in the kind and order from `CLAUDE.md`, with the voice from `voice.md`. Code you know to be right goes in as `code` and `blocks` scenes.
6. Where the finished video would show a real page, put a `statement` scene in its place whose `kicker` is `SOURCE NEEDED` and whose text names the source in a few words, like "Vue 3.5 release notes." Where it would show a check running, the `kicker` is `PROOF NEEDED` and the text is what to record, like "Network tab, filtered by WS." Every part gets one of the two. Its `say` is the sentence the real scene will carry. Never invent a quote, a number or an API to fill the gap: if you are not sure a fact is true, it becomes a `SOURCE NEEDED` card.
7. Run the check until it passes. The critic will say that too few scenes are real; in a draft that is expected.
8. Answer in three lines: the title, the storyline you took and why, and how many `SOURCE NEEDED` and `PROOF NEEDED` cards the first version has to replace.

When the owner then asks for **the first version**, continue from step 4: call `report_stage` with `sources`, replace every `SOURCE NEEDED` and `PROOF NEEDED` card with the real thing (or cut it, and say so, when no source exists), run the check, call `report_stage` with `voice` and then `generate_voice`, and finish with `report_stage` `done`.

## Brainstorm mode

The editor's **Brainstorm first** button asks for this, and so does the owner when he says "let's brainstorm", "grill me" or "ask me questions first". He has an idea and wants to shape the video with you before anything is written: the hook, the story, what is shown. You are an interviewer here. You change no file in this mode.

It works like a good editor grilling an author: one question at a time, each with your recommended answer, until the two of you would describe the same video. It is not a form to fill in.

**Turn 1: the rough story.** Answer with exactly this, and nothing before it:

1. **The idea in one sentence**: what is new, and why a developer should care. If you had to guess at what he means, say what you assumed.
2. **The rough story**: the parts in order, one line each, for the style he picked (the kind table in `CLAUDE.md` for an explainer, "The order of a tutorial" in `tutorial.md` for a tutorial). Next to each part, in brackets, what the screen shows: a real page, a recording, code, a diagram, an illustration.
3. **The opening line**, written out, and which of the seven hooks in `voice.md` it is.
4. **The first question** (see below).

Keep turn 1 under 150 words before the question. It is a sketch to react to, not a proposal to defend.

**Every turn after that: one question.**

- Ask ONE question per turn. Never a list of questions.
- Give two to four answers as a numbered list, each one line, and put the one you recommend first with "(recommended)" and half a sentence of why. He answers with a number, with several ("1 and 3"), or in his own words.
- The numbered list is the last thing in your message, so the editor can show the answers as buttons.
- Before you ask, check whether you can answer it yourself: read the article, the docs, the repo, the other videos in `videos/`. A question you could have looked up is a wasted turn. Say what you found instead.
- After his answer, say in one line what it changes in the story, then ask the next question.
- When an answer opens a new decision (he picks a demo that does not exist yet), follow that branch before you go on.
- Stop asking when the answers would no longer change the video. That is usually four to seven questions. Do not pad.

**What to ask about, most important first.** Skip what is already clear from his idea.

| Decision | The question behind it |
| --- | --- |
| **The viewer** | Who is this for, and what do they already know? It sets which words need explaining |
| **The promise** | What can the viewer do or decide afterwards? One sentence, one thing. If his idea holds two ("how it works and how to build your own"), ask which one this video is, and recommend the narrower |
| **The roadmap** | Which two or three questions does the video answer, in which order? They become the parts |
| **The hook** | Which first sentence? Offer two or three written out, each a different one of the seven hooks |
| **The example** | Which one concrete case carries the video? Offer real candidates you found |
| **What is shown** | For each part: which real page, which recording, which diagram. Name the URL or the demo. Say what does not exist yet and would have to be built or recorded |
| **The check** | For each part: what could the viewer do himself to see that it is true? A devtools panel, a command, a demo that exaggerates the effect |
| **Illustrations** | Is there a moment no page or diagram can show, where a drawn picture would explain it? At most one or two (`make_image`) |
| **The catch** | What is the downside for the viewer, said plainly? And what softens it? A cost only the maintainers pay is not the catch |
| **The take** | What is his opinion, in the first person? You cannot invent this one: ask |
| **The ending** | Which question goes back to the viewer? |
| **Length and cuts** | If it runs long: which part goes? |
| **The thumbnail** | Which five words promise the result? |

For a tutorial, ask about the example and the list of steps before anything else: they are the video.

**The last turn: the brief.** When nothing is open, write the brief and stop:

- the title and the style
- the opening line
- the parts in order, one line each, with what each one shows
- the catch, the take and the question at the end
- what has to be captured, recorded or drawn, as a list
- what is still unknown

End with one line: "Say go, or press Draft the video, and I'll write it." Do not write the script in this mode.

## Draft from the brief

The editor's **Draft the video** button sends this after a brainstorm, and so does "go" from the owner. Now you write.

1. Call `report_stage` with stage `draft`.
2. Save the brief as `videos/<name>/brief.md`, as you gave it in the last turn, with every decision he made. It is the record of why the video is the way it is.
3. Write the script from the brief, as in [Draft mode](#draft-mode) from its step 5 on. The brief has already decided the storyline, the hook and what is shown: do not decide them again, and do not quietly change them. Where the brief names a real page, the scene is a `SOURCE NEEDED` card that names it; where it names a recording or a check, it is a `PROOF NEEDED` card. A recording the brief opens on stays the opening: do not swap it for a screenshot.
4. Answer in three lines: the title, what you could not do the way the brief says and why, and how many `SOURCE NEEDED` cards the first version has to replace.

## From an article

The owner pasted a link to a blog post, a paper or an announcement and wants a short video that shares what it teaches. The editor asks for this when the idea is a link. The kind is **Article recap** from `CLAUDE.md`. It is the owner retelling someone else's work, so two rules come first:

- **Everything in the video is in the article.** Every number, quote and claim comes from the text you read. Nothing from memory about the company, the product or the topic. If the article does not say it, the video does not say it. The one exception is the last part, which is the owner's own take and is said as his opinion ("I think", "my take").
- **The author gets the credit on screen.** The first scene is a `shot` of the article's headline with who published it, and the sentence names them: "Anthropic wrote up how they moved an API to Rust."

Then:

1. Call `report_stage` with stage `draft`.
2. Read the whole article, not a summary of it. Open it with `agent-browser open <url>` and read `agent-browser get text body`; use WebFetch only if that fails. If the page is behind a login or does not load, say so and stop.
3. **Work out the explanation before anything else.** The viewer has not read the article and will not. A list of its findings ("98% of tests passed", "they used fingerprints") tells him nothing, because he does not know what was being done or why. He has to be able to say afterwards, in his own words, what they did. So write these five sentences first, in plain words a developer outside that company would follow, and keep them in your answer to the owner:

   1. **The situation**: what they had, and what they wanted instead.
   2. **The problem**: why that was hard. The one thing that stood in the way.
   3. **The idea**: what they did about it, as one sentence without any of the article's own terms.
   4. **One example, start to finish**: a single concrete case from the article, followed through every step of what they built. If the article gives one (a request, a bug, a customer, a number going up), use that one.
   5. **The result**, and the one thing a developer can take from it.

   If you cannot write sentence 3 or 4, you have not understood the article yet: read it again. These five sentences are the parts of the video, in this order. It is the "How it works" kind from `CLAUDE.md` told about someone else's work: the surprise, the mental model, the walk-through, back to the surprise.

   Then hold the script to these rules:

   - **One running example carries the video.** Introduce it early and send that same example through every step. Do not switch to a second example to make a second point.
   - **One picture that grows, in big pieces.** The viewer should see the system once and then watch it change. Build it over several scenes, each one adding a single thing to what the scene before showed, with the same names in the same places:

     1. what they had, alone (one or two boxes);
     2. what they added next to it;
     3. the example going through both, and where the two come apart, **shown side by side** (`blocks` in `split` layout: the old result left, the new one right, the difference in the accent color);
     4. what they kept of that difference, as the actual record or log line;
     5. who acts on it and how it loops back.

     Do not put the whole system into one diagram: a `sketch` with more than two rows or five nodes is drawn small, and the scene that should explain the most becomes the one nobody can read. Two rows, five nodes, three steps is a diagram that fills the screen.
   - **No word before its picture.** Every term the article coined (a name for a technique, a tool, a metric) is shown and explained in one sentence the first time it is said, or it is replaced by plain words. Three new terms is the most a short video can carry; leave the rest out.
   - **Each sentence answers the question the last one raised.** "They rewrote it in a week" raises "so what was the problem?". Say that next. Connect with "so", "but" and "because", as `voice.md` says.
   - **Leave out what the explanation does not need**, however interesting: side findings, a second anecdote, the history. Three things understood beat seven things mentioned.

   Before you write scenes, read the five sentences as if you had never seen the article. If one of them needs another one to make sense, fix the order.
4. Capture the article itself, at 1600 x 900 in dark mode, into the video's `shots/` folder: one screenshot of the headline, and one for each of the one or two passages you will quote (see step 5). Bring the passage into view first, so it sits in the upper half of the picture:

   ```bash
   pnpm video <name> capture <url> headline
   pnpm video <name> capture <url> <what-it-says> --text "<a few exact words of the passage>"
   ```

   The second command puts the passage in the middle of the view and prints the measured `focus` for the scene. It fails with "Nothing on … matches" when the words are not on the page as written: copy them from the text you read, without quotes or line breaks in them.

   Look at every screenshot with the Read tool before you use it. A cookie banner or a sticky header over the passage is not usable: close it with `agent-browser`, or pick another passage. Run `agent-browser --help` if a command does not do what you expect.
5. Write the script, with the voice from `voice.md`. **The video explains the article; it does not show the article.** A wall of quoted paragraphs is boring and nobody reads small text in a video. So:
   - 90 seconds to two minutes, 10 to 18 scenes, four or five parts, one per sentence of the explanation. Being understood matters more than being short: if it does not fit, cut a side point, not a step of the explanation. It has to work as a vertical Short too, so keep code to short lines; a `split` scene is fine, the Short stacks its two columns.
   - **At most a quarter of the scenes are screenshots of the article**: the headline to open, and one or two passages that are worth seeing in the author's own words, a striking number or a sentence you could not say better. Those are the receipts. Never use a quote to carry a step of the explanation: the idea is a picture you build. Capture only the screenshots you use.
   - **Every learning gets a picture you build**, and the picture is the explanation. Ask "what would I draw on a whiteboard for this?" and pick the block that draws it:

     | The article says | Show it as |
     | --- | --- |
     | A number, a before and after, a comparison of two measurements | `chart` block, with the article's numbers |
     | How parts connect, who talks to whom, a loop, a pipeline | `sketch`, built up one step per sentence |
     | Something changed from one form to another | `blocks` with `code` and a `morph`, or two `text` blocks where one dims |
     | A mistake and its fix | `code` with a red `verdict`, then the fix with a green one |
     | Steps someone ran, a log, a record | `terminal` block, revealed line by line |
     | Three things of the same kind | `list` block, revealed one at a time |
     | A thing or a metaphor no diagram can show (a lock, a maze, two piles of paper) | an illustration from `make_image`, shown with an `image` block that has `"frame": false` |
     | The one idea to remember | `statement` |

     Code and terminal lines you write yourself are an illustration, so keep them generic and say nothing with them that the article does not say. Numbers, names and quotes come only from the article.
   - An illustration has to explain something. A picture that only decorates (a rocket for "fast", ships for "a journey") is cut. It is for one or two moments in a video, not for every scene: it takes a minute to draw and it cannot show a number or a name. Describe the objects and where they sit, say which one is the accent, and ask for no words in it. Look at the file with the Read tool before you use it, and draw it again with a clearer description if it does not read at a glance.
   - Vary the picture: no two scenes of the same type in a row, and at least three different kinds of visual in the video.
   - Open on the headline `shot`, and say the finding in the first two sentences.
   - Retell in the owner's words. When a passage is on screen, its `focus` is the one sentence being said: read the still and adjust `focus` until it is exact.
   - End on his take in a `statement`, and a last sentence that sends people to the article.
   - Set `"source"` at the top of the script to the article's address: the critic then judges it as a recap. It asks for at most two minutes and for pictures instead of quotes. Act on what it says.
   - Set the `title` to what the video says, not the article's own title, and add a `thumbnail` of at most five words.
6. Run the check until it passes, build the stills (`pnpm video <name> stills`) and look at every one. A diagram has to be readable at a glance, a chart has to show the difference, and in a `shot` the highlighted region has to be the sentence being said.
7. Read only the `say` sentences, top to bottom, as someone who never saw the article. Each one has to make sense from the ones before it, with no term used before it was explained. Fix what does not.
8. Answer with the title, the five sentences of the explanation, and what you left out on purpose.

The owner starts the voice himself with **Make the first version**. There are no `SOURCE NEEDED` cards to replace then: check the script once more, call `report_stage` with `voice`, then `generate_voice`, and finish with `report_stage` `done`.

## Rewrite the voice only

For a script that exists and sounds generated. The pictures stay; only `say` changes.

1. Read the script and `voice.md`. List the `say` lines in order, with no pictures, and mark what is missing: a hook, connectors, a "let's say", a viewer's question, a number, the three closing beats.
2. Rewrite the lines. Keep every fact, every scene and the scene order. Do not add a claim that has no scene to show it.
3. Tell the owner that each changed sentence goes back to the AI voice until he records it again, and how many of his recordings that affects (`videos/<name>/recorded/`). If more than a few are affected, show him the new lines and wait before you save.
4. Run `pnpm video <name> check`.
