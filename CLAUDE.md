# sketchcast

Turns one script file into a narrated explainer video in the LearnVue style: a flat dark background, floating code, hand-drawn diagrams and short cards that change every few seconds.

The owner drafts with an AI clone of his voice, then records his own voice in the editor. Your job as an agent is to write and improve `videos/<name>/script.json`. You do not write HTML, timelines or audio by hand.

## Start from an idea

When the owner brings a topic and not a script, use the `new-video` skill in `.claude/skills/new-video/`. It decides what the video says and shows: it finds the real sources, proposes three storylines, waits for his pick, captures the screenshots and writes the script. This file then defines the format that script has to follow.

## Two styles

A video is an **explainer**, a **tutorial** or a **report**, and the owner says which when he asks for one. If he did not, ask before you write anything.

| Style | What it is | Set in the script |
| --- | --- | --- |
| **Explainer** (LearnVue) | Fast, on real pages and demos, one to three minutes. The kinds in the table below are explainers | nothing: it is the default |
| **Tutorial** (Matt Pocock) | One small example built step by step, three to five minutes: the problem, the plan, numbered steps where the code grows, the whole picture, the proof, a recap | `"style": "tutorial"` |
| **Report** (Fireship) | A news story told fast, three to six minutes: two or three pictures under every sentence, cut hard, with a marker, loud words and name tags on top, almost no pause between sentences, and the AI voice a fifth faster | `"style": "report"` and `"speed": 1.2` |

`.claude/skills/new-video/references/tutorial.md` is the guide to the tutorial style, and `videos/elm-architecture-in-vue/script.json` is the example. `references/report.md` is the guide to the report style, and `videos/riemann-lean/script.json` is the example. The critic judges each style by its own measure: a tutorial is not held to a third of real material and may run to about five minutes, but its code has to grow on screen.

## Make a video

1. `pnpm video schema` prints every scene type, block and move with a working example, and the limits. Read it first; it is generated from the code, so it is never out of date.
2. Create `videos/<name>/script.json`. `videos/showcase/script.json` uses every building block; `videos/webmcp/script.json` is a real video.
3. `pnpm video <name> check` until it prints `Script ok`. It is instant and needs no voice. Read the critic's advice it prints after that, and act on it.
4. `pnpm video <name> stills` saves one frame per scene to `videos/<name>/out/stills/` without making any voice (and one per extra picture of a `cuts` scene to `out/stills/cuts/`). **Look at every still.** Text that is tiny, cut off or overlapping is a script problem: shorten the text or split the scene.
5. `pnpm video <name> snapshot` does the same with the AI voice (about as long as the audio), so the timing is real.
6. `pnpm video <name> render` writes `videos/<name>/out/<name>.mp4`. `pnpm video <name> publish` writes the subtitles (`.srt`) and the chapter list for YouTube next to it.
7. `pnpm video <name> thumbnail` writes `out/thumbnail.png` from `"thumbnail": { "text", "kicker"?, "image"? }` at the top of the script: at most 5 words, the promise of the video and not its title. Look at it.
8. `pnpm video <name> short --part 2` makes a vertical 9:16 Short of one part. Every scene is laid out again for the tall picture (two columns become one), with the part's name on top and each sentence as a caption. Without `--part` it is the whole video, which has to be under 3 minutes. `--stills` saves one frame per scene to `out/short-stills/` instead of rendering: look at them first. In a tips video, every tip is a Short.
9. Tell the owner the video is ready to record: `pnpm editor`, then http://localhost:4173. He records part by part there and exports the MP4 himself.

Never claim a video is good from a passing check alone. The check cannot see layout taste and cannot hear the voice.

## How a script is built

A script is a list of **parts**. A part is a list of **scenes**. A scene has one sentence in `say` (a `sketch` or `blocks` scene has one per step).

The owner records one part in one take, so a part is 2 to 5 scenes and one thought. Each part becomes a YouTube chapter, so name it for a viewer.

Pick the order of parts by the kind of video. These are the kinds LearnVue makes:

| Kind | Parts, in order | Leans on |
| --- | --- | --- |
| **New feature** ("Vue 3.6 adds X") | The problem · Name it · Old way, new way · See it work · How it works · The catch and my take | `shot` of the release, `blocks` before and after, `clip` |
| **Tips list** ("5 Nuxt tips") | A hook that shows the best tip's result · one part per tip · the one to start with | `statement` with `kicker: "Tip 1"`, then `code` or `blocks` with a morph, `clip` |
| **Comparison** ("Pinia vs composables") | The question · the same job both ways · where each one wins · numbers · my pick | `blocks` in `split` layout, `chart`, `verdict` |
| **Build it** ("a composable from scratch") | What we build (show it finished) · step by step · the result · what to add next | `clip` first, `tree`, `terminal`, `blocks` with morphs so the code grows |
| **How it works** ("how reactivity works") | A question and a roadmap of three · how it works today · what that costs · "but what if" and the name · walk through it with a check on screen · my take as a rule of thumb. When nothing is being replaced: a surprising behaviour · the mental model · walk through it · back to the surprise | `sketch`, `code` with `focus`, a `clip` or `terminal` block as the check in every part |
| **The mistake** ("One mistake I always make") | The broken result · the code that causes it · why it breaks · the fix · how to spot it next time | `clip` of the bug, `code` with a red verdict, `blocks` with a morph to the fix |
| **Library pick** ("My new favorite UI library") | What it gives you (show it) · install · the smallest useful example · what it costs · when I would not use it | `shot` of the docs, `terminal`, `code`, `clip` |
| **News and opinion** ("Why Vercel acquired NuxtLabs") | What happened · the source · what changes for you · what does not · my take | mostly `shot` scenes with `focus`, one `sketch`, `statement` for the take |
| **Article recap** ("What Anthropic learned migrating an API to Rust") | The situation · the problem · what they did, in plain words · one example followed start to finish · the result and what I take from it | pictures you build that explain it: a `chart` for its numbers, a `sketch` for how things connect, `blocks` with code or a terminal for what happened. At most a quarter are `shot` scenes of the article (the headline and one or two passages), and a `statement` carries my take |
| **Short** (vertical, under a minute) | One hook sentence · the one thing · the result | one part of 3 to 5 scenes; `pnpm video <name> short` lays it out for 9:16 |
| **Filmed Short** ("change my mind", a question to the viewer) | The owner on camera · optionally the code or page he talks about | `clip` with `sound: true` for the footage, then `code` or `shot` |

For every kind: the first scene shows something real, the topic is named within 15 seconds, and the video ends on an opinion.

## Scene types

`pnpm video schema` is the reference. In short:

| Type | Shows |
| --- | --- |
| `code` | Floating highlighted code, lines kept bright, an optional verdict |
| `shot` | A screenshot of a real page, with a region that zooms out of it |
| `clip` | A screen recording of the thing working |
| `cuts` | Several pictures under one sentence, each filling the frame and cut hard to the next: the scene of a report. A picture may carry a marker over a quote, a zoom, a few loud words, a name tag and a cut-out figure, float tilted on the dark ground, or be a drawn `graphic` (a number grid, a line with points, comparison bars, a number that counts up, a logo card, a quote card). `notes` draw an arrow, a red box, a sticker or a pointer onto it |
| `blocks` | A scene assembled from blocks, with moves on each sentence (see below) |
| `sketch` | A hand-drawn diagram built up step by step |
| `diagram` | A hand-drawn diagram of another kind, built up step by step: `sequence` (who sends what to whom), `timeline`, `gantt`, `pie`, `mindmap`, `quadrant`, `entities` (records and their links) and `c4` (the people, systems and containers of an architecture) |
| `statement` | A claim in capitals. A full stop starts a new line. `kicker` adds a small line above, like "Tip 3" |
| `keyword` | One identifier in the middle, underlined |

A `diagram` scene holds `"diagram": { "kind": ... }` and steps like a sketch's. The camera starts close on what the first step shows and pulls back with every step, so order the steps so that each one adds neighbours of what is already there. Its title stays fixed at the top, and items are coloured by kind. `videos/c4-explained/script.json` and `videos/diagrams-in-action/script.json` are the examples. Its layout is drawn by `packages/core/src/sketch/diagrams.ts` with the same pen. Reach for a `sketch` for boxes and arrows, and for a `diagram` when the sentence is about order in time (`sequence`, `timeline`, `gantt`), about shares (`pie`), about how an idea branches (`mindmap`), about two scales (`quadrant`) about data (`entities`) or about architecture (`c4`: one level of zoom per scene, first the context, then the containers of one system). In a `c4` diagram the nth element of every row stands in the same column, a `database` is drawn as a cylinder and a `queue` as a pipe, and `icon` puts a small drawn picture in a card's corner.

In a sketch, a node is `{ id, text, sub?, box?, accent? }`. Most nodes are plain text; use `box` rarely and `accent` once. A line is `{ from, to, label?, arrow?, curve? }`. A step's `show` lists node ids and lines as `from-to`. Every node and line must be shown by exactly one step.

## Blocks: the reusable pieces

A `blocks` scene holds 1 to 4 blocks and 1 to 5 steps. Each step is one sentence plus the **moves** that happen while it is spoken.

- Blocks: `code`, `text`, `verdict`, `list`, `terminal`, `tree`, `chart`, `image` (with `logo: true` for a logo).
- Moves for every block: `enter`, `pop`, `dim`, `bright`, `leave`. A block with no `enter` or `pop` is on screen from the start.
- `morph` changes code into new code: lines that stay slide to their new place, new lines fade in. Use it whenever code grows or is refactored, instead of two `code` scenes.
- `highlight` keeps lines of code or of a file tree bright.
- `reveal` shows the next row of a list, a terminal or a chart. A terminal line that starts with `$ ` is typed out.
- An `image` block with `"frame": false` shows a picture whole and without a border: use it for an illustration from `make_image`.
- `layout: "split"` puts blocks in two columns; set `side: "right"` on the blocks of the second one. Code lines are limited to 28 characters there.

Reach for a ready-made type first. Use `blocks` for before and after, code that changes, commands, files, and numbers.

## Show the real thing

About two thirds of a LearnVue video is real material: the release page, the docs, a tweet, a running demo. Typed cards are the minority. A script made only of `code`, `statement` and `keyword` scenes looks generated.

- Every claim about the outside world gets a `shot` of its source: the release notes, the pull request, the docs page, the browser vendor's page.
- Capture at 1600 x 900 into `videos/<name>/shots/`:
  `agent-browser set viewport 1600 900 && agent-browser set media dark && agent-browser open <url> && agent-browser screenshot videos/<name>/shots/<file>.png`
- Use `focus` to lift out the one line the sentence is about. Values are shares of the image: `{ "x": 0.11, "y": 0.2, "w": 0.63, "h": 0.13 }`. Look at the still and adjust until the region is exact.
- Show the feature working with a `clip`: `agent-browser record start videos/<name>/clips/demo.webm <url>`, do the steps, `agent-browser record stop`. The frame takes the recording's own shape. `from` skips the first seconds.
- A benchmark or a bundle size is a `chart` block with the measured numbers, and a `shot` of where they come from.
- Never fake a screenshot or invent a page. If there is no source, say it in a `statement` instead.

## Rules the check enforces

`packages/core/src/rules.ts` is the source of truth. The limits exist because every screen should carry one thing:

- a `say` has at most 26 words
- code has at most 5 lines of at most 46 characters
- a statement has at most 8 words, a keyword at most 22 characters
- a diagram has at most 7 nodes and 5 steps
- a part has at most 5 scenes
- a `shot` names a file that exists, its `focus` stays inside the image, and its label has at most 4 words
- a `cuts` scene has 1 to 6 pictures; each names one file that exists or holds one `graphic` (a grid of at most 100 cells, a line of at most 6 points, 2 to 4 bars, or a count), its caption and tag have at most 4 words, it has at most 3 marks, and the word in `on` is in the sentence, in order
- a `diagram` has at most 8 items and 5 steps, and every item is shown by exactly one step
- a `blocks` scene has at most 4 blocks and 5 steps; a list has 5 items, a terminal 5 lines, a tree 7 lines, a chart 2 to 5 bars
- a move names a block of its scene and fits its kind

The critic in `packages/core/src/advice.ts` speaks after the rules pass. It never blocks a build, but it is what separates a watchable video from a generated one: too few real scenes, an opening card, nothing shown running, sentences that hold the picture too long.

When a limit blocks you, split the scene. Do not raise the limit.

## Writing the sentences

- One idea per sentence. Short words. Contractions. First person where it is an opinion.
- A scene should last 3 to 7 seconds, which is 8 to 18 words.
- Write `say` the way it should be read. The owner reads it from the teleprompter.
- When the AI voice gets a word wrong, add it to `pronounce` at the top of the script (`"WebMCP": "web M C P"`). Do not change `say` to fix the AI voice.
- State downsides flat. No hype words.

## Voice

- `videos/<name>/voice/<hash>.mp3`: the AI draft, one clip per sentence, named by the hash of the spoken text. Changing a sentence makes a new clip on the next run.
- `videos/<name>/recorded/<hash>.mp3`: the owner's recording, cut from a take by `packages/core/src/record.ts`. It wins over the AI clip. It is named by the hash of `say`, so editing a sentence sends it back to the AI draft until it is recorded again.
- `videos/<name>/voice.json`: the sentences where the owner chose the AI draft although a recording exists. He sets it in the editor's timeline. Do not edit it.
- `pnpm video <name> voice --verify` transcribes every clip with Whisper and lists the ones that do not match. Whisper mishears names ("Nuxt", "Vue"), so a listed clip needs a human ear, not an automatic redo.

The picture is timed to the voice. Never set a scene length by hand.

## Sound

Sound effects are added by the scene types, not by the script. Each one has a cause on screen:

| Sound | When |
| --- | --- |
| key tick | code slides in |
| pop | a verdict, a label or a second statement line lands |
| whoosh | a screenshot region lifts out |
| soft tick | a diagram starts its next step |

`packages/core/src/sound.ts` places each clip so its loudest moment lands one frame after the picture. Set `"sound": false` at the top of a script for a silent video.

Music is one file under the whole video: `"music": { "file": "music/bed.mp3", "volume": 0.14 }`. The owner adds it in the editor. Do not download music yourself.

## Where things are

| Path | What |
| --- | --- |
| `packages/core/src/catalog.ts` | Every scene type, block and move with an example. `pnpm video schema` prints it, the editor builds its menus from it, and a test checks every example |
| `packages/core/src/rules.ts`, `packages/core/src/limits.ts` | The format limits |
| `packages/core/src/advice.ts` | The critic: advice that does not block a build |
| `packages/core/src/publish.ts`, `packages/core/src/thumbnail.ts`, `packages/core/src/short.ts` | Subtitles and chapters, the thumbnail, and the vertical cut |
| `packages/core/src/scenes/` | One file per scene type. This is where the look of a card lives |
| `packages/core/src/theme.ts` | Colors, fonts and the pauses around sentences |
| `packages/core/src/sketch/` | The diagram layout engine, copied from the blog repo |
| `packages/core/src/align.ts`, `packages/core/src/record.ts` | Cutting a recorded take into sentences |
| `packages/core/src/pipeline.ts` | The steps from script to video, shared by the command line and the editor |
| `apps/web/` | The editor in the browser, written with Effect UI: the `Editor` root (`src/Editor*.ts`) and its children, the outline, program monitor, inspector forms (`SceneForm.ts`, `BlocksForm.ts`), timeline, teleprompter and chat. `README.md` there is the guide to its code |
| `apps/web/src/services/` | The editor's only way to the server (`EditorClient.ts`) and to localStorage (`Preferences.ts`) |
| `apps/server/` | The editor's server, written in Effect: one service per domain folder (`video/`, `history/`, `voice/`, `render/`, `chat/`, `media/`), the `Editor` service that every transport calls, thin RPC handlers in `rpc.ts`, and HTTP routes for media and uploads in `http.ts` |
| `packages/contracts/` | What the server and the browser agree on: the script schema (`video.ts`), the editor's state (`state.ts`), the errors and the RPC methods (`rpc.ts`). Schemas only |
| `apps/server/src/history/ScriptHistory.ts` | One undo and redo history for every change to a script |
| `packages/core/src/program.ts` | Builds the whole video as a page the browser plays live: the program monitor |
| `apps/server/src/mcp/` | The editor's tools for the agent: one tool per `Editor` method it may use |
| `apps/web/src/aiRequests.ts` | The fixed requests the app sends to the agent: the scene buttons, the draft, the first version |
| `oxlint-plugin-sketchcast/` | The lint rules of this repo, each with its tests |
| `scripts/scenarios/` | Tests that drive the real app in a browser, one per file |
| `voice/` | The voice script and the voice sample (not in git) |

## When you are called from the editor's chat

Every run has a level the owner picks in the chat panel, and each request ends with a line in brackets that says which one it is:

| Level | You may |
| --- | --- |
| Look only | Read and suggest, including the web, GitHub and the browser. You cannot change a file. The **Review** button uses it: list what you would fix and let him pick |
| Edit | Everything, with no permission prompts, except starting slow work |
| Edit and spend | Everything, including the slow work: the AI voice, a render, a thumbnail, a Short |

The chat runs you headless, so nobody can answer a permission prompt. That is why the two editing levels run with every permission: a command is never held back for approval.

You reach the editor through the `sketchcast` tools (`apps/server/src/mcp/EditorTools.ts`): `get_video` for what the check and the critic say, `show_scene` and `play_from` to point the owner's editor at something, `undo_edit` and `redo_edit`, `report_stage` while making a new video, `make_image` for an illustration in the video's own look (drawn by Codex, about a minute, saved in the video's `images/` folder), and the slow ones (`generate_voice`, `render_video`, `make_thumbnail`, `make_short`). When a tool is switched off for the run, do the rest and say which level the request needs.

**Brainstorm first** in the New video dialog asks for the brainstorm mode of the `new-video` skill: you sketch the rough story, then ask one question at a time, each with numbered answers and your recommendation, about the hook, the example and what is shown. You change no file until the owner presses **Draft the video**; then you save the decisions as `videos/<name>/brief.md` and write the script from them. **Draft right away** in the same dialog skips the questions and asks for the draft mode of the skill: the whole script at once, with `SOURCE NEEDED` cards where real material goes. **Make the first version** then replaces those cards and makes the voice. The buttons next to a scene (Rewrite, Shorten, Find a source, Fix problems) send one fixed request about that scene; change only that scene.

The owner may be talking to you from the chat panel in the editor (`apps/server/src/chat/` starts you with `claude -p`). Then the system prompt names the open video. Edit only that video's `script.json`, `brief.md`, `shots/` and `clips/`, run `pnpm video <name> check`, and do not run `voice`, `build`, `snapshot` or `render`: the editor does that. Answer in two or three plain sentences, because the panel is narrow.

## Changing the tool itself

- `pnpm check` must pass: format, lint, unused code (knip), typecheck and every test. `pnpm scenarios` drives the real app in a browser.
- The code is in four places and they depend in one direction: `apps/web` and `apps/server` use `packages/core` (the video pipeline) and `packages/contracts` (schemas), never each other. The lint config in `vite.config.ts` enforces it and names the way in.
- On the server a capability is a method on a service in its domain folder, and the `Editor` service is what transports call. An RPC handler or an HTTP route unpacks the request, calls one `Editor` method and maps its errors. New server code is Effect: no `node:` imports, `Effect.fn("Service.method")` for methods, typed errors from `packages/contracts/src/errors.ts`.
- The editor is written with Effect UI (`@effect/ui`, `@effect/ui-kit`). Read `apps/web/README.md` before you change it. In short:
  - A component is `X.ts` with its Schemas (`XProps`, `XMessage`, `XEvents`), a Model that holds only what nobody outside stores, a pure `update`, and a `view`. Its styles are `X.css`, scoped to its root with `@scope ([data-c="X"])`.
  - `update` never runs a side effect. It runs a Command (`Command.Service`), whose body calls a service (`EditorClient`, `Preferences`) and answers with a message. A failure is a message too. `mode: "switch"` makes a new run stop the old one: do not write a counter or a flag to guard against a late answer.
  - A child reports with events and asks with request events; the owner keeps the state. The `Editor` root owns the draft and is split into `Editor.<area>.ts` slices.
  - Logic a component calls lives in `X.logic.ts` with a unit test beside it.
  - The open video and the selected scene are in the address (`/v/<name>?scene=<n>`, `src/routes.ts`). State that should survive a reload or travel in a link goes there; preferences of this machine stay in `Preferences`.
  - Test with `Story` (messages in, Model and Commands out), `HtmlScene` (clicks on the view) and `HtmlPlay` (the real runtime with fake Layers), all without a browser. A `*.browser.test.ts` is only for what needs a real browser (layout, pointer, focus) and renders with `await using screen = await render(...)` from `apps/web/test/render.ts`.
  - Tests never sleep, poll or read the clock; lint rejects those.
- A wire change (a new field of the script, a new editor action) starts in `packages/contracts`.
- A new block needs: a variant in `Block` in `packages/contracts/src/video.ts`, a branch in `packages/core/src/scenes/blocks.ts`, a limit and a rule, an entry in `packages/core/src/catalog.ts` (the test then covers it), a branch in `apps/web/src/BlocksForm.ts`, and a scene in `videos/showcase/script.json`.
- A new kind of diagram needs: a variant in `Diagram` in `packages/contracts/src/video.ts`, a layout function and its ids in `packages/core/src/sketch/diagrams.ts`, a rule, a line in the catalogue's entry, and a scene in `videos/showcase/script.json`. It needs no renderer: every kind becomes the same boxes, paths and texts.
- A new scene type needs: a schema in `packages/contracts/src/video.ts` (its field order is the order keys are written to `script.json`), limits in `packages/core/src/limits.ts` and `packages/core/src/rules.ts` with a test, a file in `packages/core/src/scenes/`, a case in `packages/core/src/build.ts`, a row in the table above, and for the editor an entry in `apps/web/src/scenes.ts`, a branch in `SceneForm.ts` and one in `SceneCard.ts`.
- Every element a person can edit on the picture carries `data-edit="<field>"` (and `data-line` for code). Keep it when you change a scene's markup, and add it for new fields; `Monitor.ts` maps it back to the script.
- Scenes are built for two shapes. Never write a width as a number: use `within(px)` and `margin(px)` from `packages/core/src/theme.ts`, and check `pnpm video showcase short --stills` after changing a scene.
- Scenes are HyperFrames compositions. Load the `hyperframes` skill before touching `packages/core/src/scenes/` or `packages/core/src/build.ts`. `pnpm video <name> build` must end with `0 errors`, and warnings are worth fixing.
- The HyperFrames version is pinned in `package.json` under `config.hyperframes`.

## Not built yet

- Making the footage of a person. A filmed Short (a question to the camera, an opinion) is the owner's own recording: he drops the file in, and you add it as a `clip` with `"sound": true`. It keeps its sound, gets no AI voice, lasts as long as the footage, and its `say` is the caption. Code scenes can follow it in the same Short.
- Footage of the owner can only be made by him: **Film yourself for this scene** in the editor records the camera and the microphone. You cannot film, so leave a filmed scene to him and say so.
- The title and the description are written by you or the owner; chapters, subtitles and the thumbnail are generated.
- A recording can be trimmed at its start (`from`). Cutting the middle out of one is done before it is added.
- Zoom regions set by looking at the screenshot automatically. You set `focus` and check the still.
