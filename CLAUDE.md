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

A video is also made as **both** (the wide video, with Shorts cut from its parts: the usual), as a **full video only** (`"format": "full"`: no Shorts, `short` refuses it) or as a **Short only** (`"format": "short"`: one part of 3 to 5 scenes under a minute, `stills` and `render` make the vertical Short of all of it at `out/<name>.mp4`, and the editor shows only the 9:16 picture). The owner picks it in the New video dialog or the video settings; keep the `format` a script has when you rewrite it.

`.claude/skills/new-video/references/tutorial.md` is the guide to the tutorial style, and `references/report.md` is the guide to the report style. The critic judges each style by its own measure: a tutorial is not held to a third of real material and may run to about five minutes, but its code has to grow on screen.

## Make a video

1. `pnpm video schema` prints every scene type, block and move with a working example, and the limits. Read it first; it is generated from the code, so it is never out of date.
2. Create `videos/<name>/script.json`. The schema prints a working example of every scene type, block and move. `videos/showcase/script.json` is the one video in the repo: a walkthrough of the editor, built from `canvas` scenes with swaps, moves and transitions between scenes.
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

Any scene takes `"into"`: `fade`, `push`, `rise`, `wipe`, `dissolve` or `zoom`. It is the transition from the scene before it, which goes out the same way in its last quarter second. Left out, it is a hard cut, and that is the usual: use a transition where the topic changes, not on every scene. A report keeps its hard cuts.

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
| `canvas` | A whiteboard: shapes, words, code and pictures placed by hand, with the moves of a `blocks` scene (see below) |
| `sketch` | A hand-drawn diagram built up step by step |
| `diagram` | A hand-drawn diagram of another kind, built up step by step: `sequence` (who sends what to whom), `timeline`, `gantt`, `pie`, `mindmap`, `quadrant`, `entities` (records and their links) and `c4` (the people, systems and containers of an architecture) |
| `statement` | A claim in capitals. A full stop starts a new line. `kicker` adds a small line above, like "Tip 3" |
| `keyword` | One identifier in the middle, underlined |
| `camera` | Only the owner on camera, filling the picture. Just a `say`: he films it in the teleprompter with **Film me with the camera**, and until then it shows a dashed "On camera" frame with the sentence |

A `diagram` scene holds `"diagram": { "kind": ... }` and steps like a sketch's. The camera starts close on what the first step shows and pulls back with every step, so order the steps so that each one adds neighbours of what is already there. Its title stays fixed at the top, and items are coloured by kind. `pnpm video schema` has a working example. Its layout is drawn by `packages/core/src/sketch/diagrams.ts` with the same pen. Reach for a `sketch` for boxes and arrows, and for a `diagram` when the sentence is about order in time (`sequence`, `timeline`, `gantt`), about shares (`pie`), about how an idea branches (`mindmap`), about two scales (`quadrant`) about data (`entities`) or about architecture (`c4`: one level of zoom per scene, first the context, then the containers of one system). In a `c4` diagram the nth element of every row stands in the same column, a `database` is drawn as a cylinder and a `queue` as a pipe, and `icon` puts a small drawn picture in a card's corner.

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

- `"how"` on an `enter` picks the entrance: `rise` (the usual), `fade`, `slide`, `zoom`, `wipe`, `dissolve`, `type` (a text or code written out) or `draw` (a shape of a canvas). On a `leave` the same names are the way out, played backwards.
- `"for"` is how long a transition takes in seconds, and `"ease"` its feel: `soft`, `sharp` and `even` (one speed) follow the kind of transition; `in` starts slow, `out` ends slow and `inOut` does both; `back` overshoots and settles, `bounce` lands and bounces, `elastic` springs and `snap` arrives at once. Both fit an `enter`, a `leave`, a `move` and a `swap`. Left out, each kind has its own. The list is `EASES` in `packages/contracts/src/video.ts`, and `packages/core/src/ease.ts` turns each name into one GSAP ease and the curve the editor draws.
- `swap` (canvas only) lets one item give way to another in a single transition: `{ "on": "old", "do": "swap", "with": "new", "how": "morph" }`. `how` is `dissolve` (the usual), `push`, `morph` or `shift`. A `morph` between two drawn shapes (`rect`, `ellipse`, `line`, `arrow`, `pen`) bends one outline into the other, and the words inside ride along; with a text, code or picture on either side the new item grows out of the place and the size of the old one. A `shift` turns a text into a text, or code into code: words (or lines) both share slide to their new place and size, a word in another form (`take`, `takes`) slides too, and the rest fade out and in. Every swap starts where the old item is at that moment, after the moves before it (a move still on its way arrives as the swap starts), and ends at the new item's own place. The item named in `with` needs no `enter`.
- `"after"` on any move is seconds into its sentence. Left out, the move happens as the sentence starts. It never leaves its sentence, so the voice still sets the length.
- `move` takes something to a `"place"`: any of `x`, `y`, `scale`, `turn` and `opacity`, and for an item of a canvas also `w` and `h` (its new size, as shares of the picture) and `color` (a name of the palette, or six hex digits, which a fill follows). A size resizes and does not scale: the pen keeps its weight, the words inside a shape keep their size, a text or code follows its `h`, and a picture fills its new box. A solid line is drawn again at the new size by the same hand; dashes and fill lines are the item's own, stretched to it. This is the keyframe of this tool: per sentence, not per frame. One sentence may move one thing up to 4 times, each at its own `after`, so it goes A to B to C while the sentence is spoken. A move still on its way when the next one starts is hurried to arrive just then.
- `"nudge": { "x", "y" }` on a block pushes it from where the layout puts it, as shares of the picture. The vertical Short ignores it.

Reach for a ready-made type first. Use `blocks` for before and after, code that changes, commands, files, and numbers.

## Canvas: placed by hand

A `canvas` scene holds `items` and the same `steps` with `moves` as a blocks scene. An item is `{ id, is, x, y, w, h }` with `is` one of `rect`, `ellipse`, `line`, `arrow`, `pen`, `text`, `code` and `image`. The four numbers are shares of the picture from 0 to 1. A line or an arrow runs from `(x, y)` to `(x + w, y + h)`; a text is as tall as `h`. `text`, `lang`, `image`, `points`, `color`, `fill` and `turn` are optional. `videos/showcase/script.json` is made of them.

An item's look is a few chosen fields, not free values, so a video stays on its palette and the agent can write them too. `color` is one of seven names. `opacity` from 0.1 to 1 works on any item and multiplies with a `dim` and with the opacity of a `move`. A shape (`rect`, `ellipse`, `line`, `arrow`, `pen`) also takes `stroke: "thin" | "bold"` for the weight of its line and `dash: true` for a dashed line, which still draws itself in dash by dash; the head of a dashed arrow stays solid. The words inside a rect or an ellipse take `textSize: "small" | "large"` (left out, they are fitted to the shape, and larger never leaves it). A text or code has no font size: its size follows its `h`, and the item's card shows it in pixels with **A−** and **A+** to step it. With items selected on the picture, the row above it shows their look: the palette, a fill, the line's weight, dashes and opacity, and a click there changes every selected item that takes it in one step of undo. On a narrow monitor (a 1280 px window) the fill, the line and the opacity open from a button after the palette, so the row never scrolls.

Beside the chosen fields there are free ones, for the picture the palette cannot make. Reach for them last and on one or two items, not all:

- `color` may also be six hex digits, `"#7dd3fc"`, on an item and in a move's `place`. The row above the picture has a rainbow swatch after the seven, which opens a colour picker and a field for the digits.
- `fill: true` fills a rect or an ellipse with pen lines. `fill: "solid"` fills one of those, or a pen, flat with its colour. Words on a light solid fill are dark.
- A rect takes `corner: "round" | "pill"`. It still draws itself in, dashes, fills inside its outline, morphs and resizes.
- A shape takes `rough: "clean" | "wild"`: straight, precise lines, or a shakier pen. Left out, the usual hand. The table is `ROUGH` in `packages/core/src/scenes/canvas.ts`.
- A text, and the words inside a rect or an ellipse, take `font: "hand" | "sans" | "mono" | "serif"` (Excalifont, Inter, JetBrains Mono, EB Garamond: HyperFrames bundles the last three, so a render downloads nothing). A text also takes `weight: "bold"` and `align: "left" | "center" | "right"` for how its lines line up.
- Any item takes `shadow: true`, a soft drop shadow, and `float: true`, a gentle bob of a few pixels all the time it is on screen. Both are a layer of their own inside the element that comes in, so they never fight the nudge, a `move` or an entrance, and the bob is a tween on the timeline (a quarter of a bob up, then halves that turn around a set number of times), so every frame follows from its second.
- An image takes `mask: "circle" | "round"`: the picture is cut to a circle or a rounded rectangle and fills it.

The item's card keeps these under a folded **More**, so the card stays short.

It lays nothing out for you, so reach for a `sketch` or a `diagram` first and for a canvas when the picture is one no type draws. The owner works on it in the editor: he drags, resizes and turns items on the picture, draws new ones with the tools above it, and drags a move in the timeline's **Moves** row to another moment of its sentence, or its right edge to make its transition longer. Every transition is a card in the **Transitions** tab beside the inspector, with a small picture that plays under the pointer: between scenes, a way in, a way out and a swap. He clicks a card to give it to what is selected, or drags it onto the picture or onto a scene in the timeline. The transition of a scene shows as a tag on that scene. The **Media** tab beside it shows the video's pictures (`shots/` and `images/`) and recordings (`clips/`) as thumbnails: a picture dragged onto a whiteboard lands where it is let go, and a click puts the file into the selected scene (the middle of a whiteboard, a screenshot's or a recording's file, a new cut or image block); the image tool (key 9) opens it, and **Add files** uploads into the right folder. With **Record moves** on, a drag during a later sentence becomes a `move` of that sentence: a corner pulled records `w` and `h` (and `x` and `y` when the corner moved), and a colour picked above the picture records `color`, instead of changing the item itself. Blocks can be dragged the same way, which sets their `nudge`. The **Layers** list at the top of the inspector has a row per item or block that says when it is on the picture; a row selects it, also when it is hidden at the playhead (its frame is then dashed and still drags), and its eye moves the playhead to where it is seen whole. Under the **Moves** row, the timeline's **Items** row draws a bar per item or block of the selected scene, from the moment it comes in to the moment it is gone, with slanted ends as long as its transitions and a diamond for each move inside. Dragging a bar's left or right end moves its `enter`, `pop`, `leave` or `swap` to another moment or sentence (to the scene's start or end it drops a plain `enter` or a `leave`), a click selects the thing, and the head folds the row away.

A right-click on the picture opens a menu at the pointer: on a thing, its words to edit, its way in and out, the palette, the order (forward, backward, to the front, to the back), duplicate, copy and delete, each on everything selected in one step of undo; on an empty whiteboard, paste and select all. The button at the end of the style strip lines the selection up (one item with the picture, several with the box around them) and spreads three or more evenly, and ⌘] and ⌘[ bring the selection forward and send it backward, with Shift all the way. The picture zooms from 25% to 400% with ⌘ and the wheel or a pinch, ⌘= and ⌘-, or the − and + under it, ⌘0 or **Fit** fits it again, and a zoomed-in picture pans with the wheel or a drag with Space held. The zoom is the editor's view only: it is not in the script, and another scene starts at Fit.

In a Short the board keeps its wide shape and is shown as wide as the tall picture, so keep its words large.

## Show the real thing

About two thirds of a LearnVue video is real material: the release page, the docs, a tweet, a running demo. Typed cards are the minority. A script made only of `code`, `statement` and `keyword` scenes looks generated.

- Every claim about the outside world gets a `shot` of its source: the release notes, the pull request, the docs page, the browser vendor's page.
- Capture with `pnpm video <name> capture <url> <file> --text "<exact words>"` (or `--focus "<css selector>"`). It saves a 1600 x 900 dark screenshot to `videos/<name>/shots/<file>.png`, brings the element into the middle of the view, measures it on the page and prints the `image` and `focus` to paste into the scene. `shots/<file>.json` beside it keeps the address and the focus. Leave out `--text` and `--focus` for a plain screenshot of the top of the page.
- `focus` lifts out the one line the sentence is about. Values are shares of the image: `{ "x": 0.11, "y": 0.2, "w": 0.63, "h": 0.13 }`. Take it from `capture`, not by guessing; set it by hand only on a picture you did not capture, and then look at the still.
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
- a `canvas` has at most 12 items and 5 steps; an item stays inside the picture, a text or a shape holds at most 8 words, code at most 5 lines, and a pen stroke at most 80 points; `opacity` is 0.1 to 1, `fill` is pen lines on a rect or an ellipse or `"solid"` on those and on a pen, `stroke`, `dash` and `rough` are only on a shape, `corner` only on a rect, `textSize` only on a rect or an ellipse with words, `font` only on a text or such words, `weight` and `align` only on a text, `mask` only on an image, and a hex `color` has six digits (`#rrggbb`)
- a move's `after` is 0 to 10 seconds and its `for` 0.1 to 3, a `move` names a `place`, `w`, `h` and `color` in it belong to an item of a canvas that stays inside the picture with a size (and code or a picture takes no colour), only a shape of a canvas is drawn in or out, and only words are typed
- a `swap` belongs to a canvas and names another item in `with`; `push`, `morph` and `shift` belong to a swap, and a `shift` is between two texts or two pieces of code
- a `blocks` scene has at most 4 blocks and 5 steps; a list has 5 items, a terminal 5 lines, a tree 7 lines, a chart 2 to 5 bars
- a move names a block of its scene and fits its kind
- a thing never leaves (by a `leave` or a `swap`) before it comes in (by an `enter`, a `pop` or a `swap`)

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
- `videos/<name>/voice/<hash>.json` and `recorded/<hash>.json`: what is known about the clip of the same name, written by `packages/core/src/facts.ts`: its length, and the second each word is spoken at, heard once by Whisper when the clip is made. A `cuts` picture with `on` lands at that second, and so does a statement line that opens with a word of the sentence. A clip nobody has heard yet falls back to the word's place in the text. Do not edit these files; delete one to have its clip heard again.
- `videos/<name>/voice.json`: the sentences where the owner chose the AI draft although a recording exists. He sets it in the editor's timeline. Do not edit it.
- `pnpm video <name> voice --verify` reads what Whisper heard in every clip and lists the ones that do not match. Whisper mishears names ("Nuxt", "Vue"), so a listed clip needs a human ear, not an automatic redo.

The picture is timed to the voice. Never set a scene length by hand.

## Camera

The owner can film himself while he records: **Film me with the camera** in the teleprompter films the take with the voice. The cut sentences become `recorded/<hash>.mp4` beside `recorded/<hash>.mp3` (`packages/core/src/record.ts`), each starting half a second before its sentence, so the picture fills the pauses too. Nothing about it is in the script until someone places it:

- `"camera": { "size": "small" | "large" | "full", "x", "y", "mask": "circle" | "round" }` on the video sets how every scene shows it, and on a scene overrides it for that scene. `x` and `y` are its middle, as shares of the picture. `"camera": "off"` hides it. Left out, it is a small circle in the lower right, on every scene whose sentences were filmed.
- He drags the bubble on the picture, and pulls a corner to make it large or small; the inspector's **Camera** field picks a size and a shape.
- A Short with the camera puts the scene in the upper half and him in the lower half; the title moves to the top edge and the captions sit low over the camera. With `"size": "full"` he fills the whole tall picture instead, with the captions over him: the talking-head Short. `packages/core/src/camera.ts` holds the layout.
- A Short shows each sentence as a caption. `"captions": false` at the top of the script leaves them out. The video settings have both: **Camera** for every scene, and **Captions in the Short**.

You cannot film. Leave the camera to him; you may set `camera` in a script when he asks for a place or a size.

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
| `packages/core/src/scenes/moves.ts` | What a move does and when, shared by the `blocks` and the `canvas` scene, and the transition between two scenes |
| `packages/core/src/pace.ts` | How long each kind of transition takes, asked by the renderer and by the editor's timeline |
| `apps/web/src/Transitions.ts`, `Transitions.logic.ts` | The transitions panel: its cards, which of them the selection can take, and what picking one does |
| `apps/web/src/Place.logic.ts` | What working on the picture by hand does to a scene: a drag, a drawn item, an entrance, the timing of a move |
| `packages/core/src/align.ts`, `packages/core/src/record.ts` | Cutting a recorded take into sentences, and finding the second a word is spoken at |
| `packages/core/src/facts.ts` | The length and the word times of a voice clip, kept in a file beside it |
| `packages/core/src/pipeline.ts` | The steps from script to video, shared by the command line and the editor |
| `packages/core/src/segments.ts` | The render: one segment per scene, kept in `videos/<name>/segments/` by the hash of its page and files, so only changed scenes render again; the sound is mixed by ffmpeg the way HyperFrames mixes it |
| `apps/web/` | The editor in the browser, written with Effect UI: the `Editor` root (`src/Editor*.ts`) and its children, the outline, program monitor, inspector forms (`SceneForm.ts`, `BlocksForm.ts`), the transitions and media panels (`Transitions.ts`, `Media.ts`), timeline, teleprompter and chat. `README.md` there is the guide to its code |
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
- A new block needs: a variant in `Block` in `packages/contracts/src/video.ts`, a branch in `packages/core/src/scenes/blocks.ts`, a limit and a rule, an entry in `packages/core/src/catalog.ts` (the test then covers it), and a branch in `apps/web/src/BlocksForm.ts`.
- A new kind of diagram needs: a variant in `Diagram` in `packages/contracts/src/video.ts`, a layout function and its ids in `packages/core/src/sketch/diagrams.ts`, a rule, and a line in the catalogue's entry. It needs no renderer: every kind becomes the same boxes, paths and texts.
- A new scene type needs: a schema in `packages/contracts/src/video.ts` (its field order is the order keys are written to `script.json`), limits in `packages/core/src/limits.ts` and `packages/core/src/rules.ts` with a test, a file in `packages/core/src/scenes/`, a case in `packages/core/src/build.ts`, a row in the table above, and for the editor an entry in `apps/web/src/scenes.ts`, a branch in `SceneForm.ts` and one in `SceneCard.ts`.
- What a person can drag on the picture carries `data-place="block:<id>"` or `data-place="item:<id>"` on a wrapper of its own. The page in `packages/core/src/program.ts` shows the drag and reports it (`placed`, `drew`, `dropped`); `Monitor.ts` turns the report into a new scene with `Place.logic.ts`. A nudge and a `move` act on the wrapper, an entrance on the element inside, so the two never fight over one transform.
- Every element a person can edit on the picture carries `data-edit="<field>"` (and `data-line` for code). Keep it when you change a scene's markup, and add it for new fields; `Monitor.ts` maps it back to the script.
- Scenes are built for two shapes. Never write a width as a number: use `within(px)` and `margin(px)` from `packages/core/src/theme.ts`, and check `pnpm video <name> short --stills` on a video that uses the scene after changing it.
- Scenes are HyperFrames compositions. Load the `hyperframes` skill before touching `packages/core/src/scenes/` or `packages/core/src/build.ts`. `pnpm video <name> build` must end with `0 errors`, and warnings are worth fixing.
- The HyperFrames version is pinned in `package.json` under `config.hyperframes`.

## Not built yet

- Making the footage of a person. A filmed Short (a question to the camera, an opinion) is the owner's own recording: he drops the file in, and you add it as a `clip` with `"sound": true`. It keeps its sound, gets no AI voice, lasts as long as the footage, and its `say` is the caption. Code scenes can follow it in the same Short.
- Footage of the owner can only be made by him: **Film yourself for this scene** in the editor records the camera and the microphone. You cannot film, so leave a filmed scene to him and say so.
- The title and the description are written by you or the owner; chapters, subtitles and the thumbnail are generated.
- A recording can be trimmed at its start (`from`). Cutting the middle out of one is done before it is added.
- A `focus` for a screenshot that was not taken with `capture`. You set it by hand and check the still.

## Reference repositories

Source-of-truth code for libraries this project depends on, checked out outside the repository. Treat as **read-only reference material**. When asked about a library listed below, explore its source there first instead of guessing or relying on training data. Claude Code reaches these through `permissions.additionalDirectories`; other agents need the equivalent grant.

- `~/Projects/opensource/effect-ui` — https://github.com/Effect-TS/ui.git @ `main` (`7bff56b`, the same snapshot the pnpm catalog installs). How an Effect UI component, command, query, and test is written. The guide is `LLMS.md`; `apps/web/README.md` is what this repo adds to it.
