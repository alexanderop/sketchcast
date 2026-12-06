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
| Made of | pages in a frame, code, diagrams | pages that fill the frame, cut hard, with words on top |
| Main scene | `shot`, `code`, `blocks` | `cuts` |
| Tone | a calm colleague | dry, quick, one joke every few sentences, never about a person |
| Ends on | an opinion | what it means for the viewer, then the opinion |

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

## The picture devices

`pnpm video schema` has the fields and an example of each. This is when to reach for them.

- **Two or three pictures per sentence.** One is fine when it carries a caption or a marker. The word in `on` is where the sentence starts to be about the new picture.
- **`marks`** on the quoted line, **`zoom`** when the page is busy and one paragraph matters, **`caption`** for the number, the name or the punchline (never a repeat of the sentence), **`tag`** the first time a person or a thing appears.
- **`cutout`** is a logo, a mascot or an illustration from `make_image`. Never a photo of a real person taken from somewhere.
- **`tilt`** on white pages (a PDF, a blog) shown whole. Leave it off when a zoom or a marker needs the text flat and large.
- **`notes`** are how he marks a page up while he talks: an `arrow` when one line on a busy page is the point, a `box` around a table cell or a name in a list, a `sticker` for the verdict in two words ("not a hole", "4x faster"), a `point` at a number the sentence names.
- **`in`**: about two of his cuts in three are hard. A report picks a movement for you; set it only where it means something: `push` for "and then", `zoom` for a logo or a number, `glitch` for something breaking, `cut` to force a hard cut.
- **`header`** says which of two things a picture is. Keep the same header on every picture of that thing.
- **`dim`** for footage or a page that is only atmosphere. **`punch`** for the picture that lands the twist, about one cut in six.

## Drawn pictures

About a third of the original's pictures are drawn, not captured. Pick the `graphic` by what the sentence says:

| `kind` | Reach for it when the sentence says |
| --- | --- |
| `grid` | "these, out of all of those": primes below 100, 3 failing tests of 40 |
| `line` | where things lie: years on a timeline, values on a scale |
| `compare` | two sizes that differ a lot: "24 years" against "41 days" |
| `count` | the number that makes the story: 17,000,000 lines |
| `logos` | a company or a tool named for the first time, two set against each other, "everyone uses it" |
| `quote` | a post or a line from a talk, when a screenshot would be too small to read. Copy the words exactly and keep the source in `sources.md` |

- A drawn picture states a fact, so the fact still needs its source: put the page in the picture before or after it.
- Give a drawn picture at least a second and a half of the sentence: put its `on` word early enough.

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

## Check before you hand over

- [ ] Every marker sits on the line the sentence quotes.
- [ ] No caption covers the line it is about.
- [ ] Every claim has its source on screen, and `sources.md` lists the page for each.
