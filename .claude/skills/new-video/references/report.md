# The report style

A report tells one news story fast, the way Fireship's "The Code Report" does: something happened, here is what it is, here is what went wrong, here is what it means for you. The viewer is entertained and informed in the same five minutes.

**Where this comes from.** Ten of Fireship's videos from October and November 2026, measured: a 360p copy of each, the hard cuts counted, a frame every 4 seconds looked at and tagged (about 800 frames), and the auto-subtitles read.

| Measure | Across the ten videos |
| --- | --- |
| Length | 4:31 to 6:43, most near 5:40 |
| Speaking speed | 200 to 220 words a minute |
| Hard cuts | one every 2.7 to 6.5 seconds |
| Something new on screen (a cut, or an overlay landing) | about every 2 seconds |
| Sentence length | 18 to 25 words on average: a long setup of 25 to 45 words, then a punch of 3 to 8 |
| Jokes | 2.5 to 4 a minute, most of them before the intro line, almost none while a mechanism is explained |

What the frames are made of, averaged over nine videos:

| Family | Share | Ours |
| --- | --- | --- |
| Captured pages: articles, docs, posts, charts, recordings of the product | 43% | `image`, `video`, `tilt`, `zoom`, `marks`, `notes` |
| Memes, film clips and stock footage | 19% | not ours to reuse: see the rules |
| Sponsor segment | 14% | left out |
| Drawn graphics: logo cards, diagrams, numbers, bars | 10% | `graphic` |
| Text and title cards | 6% | `statement`, `caption`, `header` |
| People: the person the story is about, as a photo or a clip | 5% | `tag`, a `quote` card, a `clip` with `"sound": true` |
| Code and terminals | 4% | `code`, `blocks` |

## When to pick it

| Pick the report style when | Pick another style when |
| --- | --- |
| something **happened** this week and people argue about it | the topic is a feature to learn (explainer) or a pattern to write (tutorial) |
| the story has people, a claim and a twist | there is no source you can put on screen |
| every sentence can point at a page, a post or a number | the proof is your own demo |

## How it differs

| | Explainer | Report |
| --- | --- | --- |
| Length | 1 to 3 minutes | 3 to 6 minutes |
| Pace | one picture per sentence | two or three pictures per sentence, a new one every 2 to 4 seconds |
| Pauses | a breath between sentences | almost none: `"style": "report"` shortens them |
| Voice | as generated | `"speed": 1.2` at the top of the script, which brings the AI voice to about 200 words a minute |
| Made of | pages in a frame, code, diagrams | pages that fill the frame, cut hard, with words on top |
| Main scene | `shot`, `code`, `blocks` | `cuts` |
| Tone | a calm colleague | dry, quick, one joke every few sentences, never about a person |
| Ends on | an opinion | what it means for the viewer, then the opinion |
| Set in the script | nothing | `"style": "report"` |

## The order of a report

Every one of the ten videos has the same skeleton. The times are from the start.

| Beat | Length | Words | What happens |
| --- | --- | --- | --- |
| **Cold open** | 10 to 30 s | 30 to 110 | One long sentence: a time word ("Last Friday", "Yesterday"), who did what, and the twist or the absurd number in the same breath. The first picture is real material |
| **Pile-on** | 15 to 40 s | 50 to 130 | What else went wrong that week, or why this is stranger than it sounds. This is where most of the jokes are |
| **The promise** | 8 to 12 s | 30 to 45 | "In this video" and three things it will cover. The third one is the odd one |
| **The intro line** | 3 to 4 s | about 12 | The date and the name of the show, over a title card. It lands 40 to 65 seconds in. Ours is a `statement` with the date as its `kicker` |
| **Body** | 3 to 4.5 min | 600 to 950 | 4 to 6 beats of 25 to 60 seconds, each opened by a turn ("But", "So", "Meanwhile"). In order: the background with one drawn explanation of the mechanism, what happened step by step (weekdays or dates as the spine), and the twist at 60 to 75% of the video |
| **The take** | 15 to 45 s | 45 to 160 | What it means for the viewer, then an opinion. Often a reversal, or a callback to the cold open |
| **Sign-off** | 4 to 6 s | about 18 | The same words every time. Write the owner's own and keep them |

His videos carry a sponsor read of 50 seconds between the take and the sign-off. Ours do not, unless the owner asks for one.

A part is still 2 to 5 scenes, so a report has 8 to 14 parts.

## The cuts scene

One sentence, several pictures:

```json
{
  "type": "cuts",
  "cuts": [
    { "image": "shots/clay-prize.png", "marks": [{ "x": 0.12, "y": 0.31, "w": 0.6, "h": 0.05 }], "tag": "Clay Institute" },
    { "image": "shots/clay-rules.png", "on": "two", "zoom": { "x": 0.1, "y": 0.5, "w": 0.6, "h": 0.2 }, "caption": "2 years" }
  ],
  "say": "The prize is a million dollars, and the rules add a wait of two years."
}
```

- The first picture is there from the start. Every other one names in `on` the word it comes in on, and that word is where the sentence starts to be about the new picture.
- `marks` is the marker pen: measure the quoted line on the screenshot, as shares of the image. One to three per picture.
- `zoom` pushes in on a region. Use it when the page is busy and one paragraph matters.
- `caption` is 1 to 4 loud words: the number, the name, the punchline. Not a repeat of the sentence.
- `tag` names who or what the picture shows, the first time it appears.
- `cutout` is a picture with a transparent background that pops up in the corner: a logo, a mascot, an illustration from `make_image`. Not a photo of a real person taken from somewhere.
- A recording is `"video"` in place of `"image"`. It plays without sound.

- `"tilt": true` floats a page at an angle on the dark ground. Use it on white pages (a PDF, a blog) and when the page is shown whole; leave it off when a zoom or a marker needs the text flat and large.

Two or three pictures per sentence. One picture is fine when it carries a caption or a marker. Six is the limit.

## Drawn onto a picture

A page alone is a slide. He marks it up while he talks, and the marks land one after the other: every picture takes up to 4 `notes`, placed as shares of the picture like a region.

| `note` | Draws | Reach for it when |
| --- | --- | --- |
| `arrow` | a white arrow that draws itself from `from` to `to`, with a few handwritten words at its tail | one line or one number on a busy page is the point |
| `box` | a red outline around a region | a table cell, a line of code, a name in a list |
| `sticker` | a coloured label at an angle (`red`, `yellow`, `green`) | the verdict in two words: "always true", "not a hole", "4x faster" |
| `point` | a yellow pointer that lands next to a spot and nudges at it | a number or a row the sentence names |

```json
{ "image": "shots/code.png", "zoom": { "x": 0.15, "y": 0.3, "w": 0.55, "h": 0.2 },
  "notes": [
    { "note": "box", "x": 0.21, "y": 0.378, "w": 0.27, "h": 0.036 },
    { "note": "arrow", "from": { "x": 0.62, "y": 0.5 }, "to": { "x": 0.49, "y": 0.4 }, "text": "always true" } ] }
```

And four switches on a picture:

- `"in"` is how the picture comes in. Looked at frame by frame, about two of his cuts in three are hard and the third moves: the old picture slides out as the new one slides in (`"push"`, or `"rise"` upwards), a card pops in from small (`"zoom"`), is uncovered from the left (`"wipe"`), or jolts into place (`"glitch"`, rare). You do not have to set it: a report picks one for about every third picture and never the same twice in a row. Set it yourself where the movement means something: `"push"` for "and then", `"zoom"` for a logo or a number, `"glitch"` for something breaking, and `"cut"` to force a hard cut. A recording always cuts hard.
- `"header": "GPT against Fable"` is a label across the top that says which of two things this picture is. Keep the same header on every picture of that thing.
- `"dim": true` darkens the picture so the words on top carry it. For footage and for a page that is only atmosphere.
- `"punch": true` makes the picture snap in from a little too large. For the picture that lands the twist or a punchline, about one cut in six.
- `"cutoutSide": "left"` (or `"center"`) puts the cut-out on the other side. He stands a figure on the bottom edge in about one frame in ten; ours has to be an image the owner has the right to use.

## Drawn pictures

About a third of the original's pictures are not captured but drawn: a grid of numbers, a line with points, two bars, one huge number. A picture takes a `graphic` in place of a file, and it builds up while its words are spoken.

| `kind` | Draws | Reach for it when the sentence says |
| --- | --- | --- |
| `grid` | cells numbered from `from` (default 1), the ones in `lit` light up one by one, with a `label` beside | "these, out of all of those": primes below 100, 3 failing tests of 40 |
| `line` | a line from `from` to `to` with `points` on it and an optional shaded `band` | where things lie: years on a timeline, values on a scale |
| `compare` | 2 to 4 bars that grow in turn; `text` stands on each, the smallest is in the accent colour | two sizes that differ a lot: "24 years" against "41 days", 48 ms against 12 ms |
| `count` | one number counting up to `to`, with a `unit` under it and an optional `prefix` such as "$" | the number that makes the story: 17,000,000 lines |
| `logos` | one logo large, two with a `joiner` (`+`, `vs`, `to`) between them, or a wall of up to 12 that fills up one by one, with a `label` under it | a company or a tool is named for the first time, two are set against each other, "everyone uses it" |
| `quote` | what someone wrote or said, set again as a paper card, with the marker running over `mark` and the name in `by` | a post, a line from a talk or a transcript. It replaces a screenshot that is too small to read. Copy the words exactly and keep the source in `sources.md` |

```json
{ "graphic": { "kind": "compare", "bars": [
    { "label": "the expert guess", "value": 8760, "text": "24 years" },
    { "label": "what it took", "value": 41, "text": "41 days" } ] }, "on": "41" }
```

- A drawn picture states a fact, so the fact still needs its source: put the page in the picture before or after it.
- `value` is in one unit for all bars (days above); `text` is how a person says it.
- Give a drawn picture at least a second and a half of the sentence: put its `on` word early enough.
- Aim for one drawn picture in every two or three scenes. A report of screenshots alone looks like a slideshow.

## Rules of the style

- **Every claim sits on its source.** A report is about the world, so each sentence shows the page it comes from. A claim with no page you can open is cut, or said as "reportedly" over the page that reports it.
- **Numbers go on screen.** A number that is spoken is also a caption.
- **Jokes are about the situation.** The size of the file, the timing, the irony. Not about a named person's character, looks or health. A person in the story is described by what they did.
- **Your own words.** Another channel's video on the same story is a source of facts to check, never of sentences.
- **No borrowed faces or memes.** Screenshots of public pages are sources. A photo, a meme or stock footage needs the right to use it, which is the owner's call: leave a `SOURCE NEEDED` caption and say so.
- **Long setup, short punch.** His sentences average 18 to 25 words, and the limit of the format is 26. Write one long sentence that carries the facts, then one of 3 to 8 words that lands. The speed comes from the voice, the cuts and the missing pauses.
- **Something lands every two seconds.** Between two cuts, a note, a caption or a marker arrives. A picture that holds 4 seconds with nothing landing on it is a slide.
- **Sound from the source.** When the person in the story said it on camera, play it: a `clip` scene with `"sound": true` and the line as its `say`. The narration stops for it.

## The voice

Measured from the ten transcripts. These are shapes, not lines to copy.

- **The first sentence** is one breath: a time word, the actor with a credential or a jab, the event, and the twist.
- **The turn.** "But", "However" or "Unfortunately" opens every second or third sentence.
- **Lists of three** where the third breaks the pattern.
- **Deadpan.** "Thankfully" followed by bad news. "Obviously" before something that is not.
- **Translate the press release.** Quote the official phrase, then say what it means in plain words.
- **Exact numbers.** Never "a lot": the count, the dollars, the days.
- **Chronology as the spine.** Weekdays in a story of one week, years in a story of a decade.
- **"To understand X, you need to know how Y works"** opens the one calm explanation.
- **A fake reversal** near the end: the verdict, then "wait, actually".
- **What the jokes are about,** most often first: the company, the irony of the situation, the industry's hype, himself, the viewer. A joke about a named person is about what they did or said in public.

## The critic

With `"style": "report"` the critic (`packages/core/src/advice.ts`):

- counts `cuts` scenes as real material and does not ask for a recording of a demo
- warns when a picture stays for more than about 4 seconds on average
- warns when fewer than a quarter of the scenes carry a caption or a marker
- warns when no picture is drawn
- warns when the AI voice is left at its normal speed
- allows up to 6 minutes

## Check before you hand over

- [ ] `"style": "report"` is set.
- [ ] `pnpm video <name> stills` was run and **every** frame was looked at, including `out/stills/cuts/` (one frame per extra picture).
- [ ] Every marker sits on the line the sentence quotes.
- [ ] No caption covers the line it is about.
- [ ] Every claim has its source on screen, and `sources.md` lists the page for each.
