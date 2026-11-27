# How the people who are good at this make a video

Read on 2026-11-26, to find out why a first draft from an agent reads as a flat list of facts. Everything here is marked by where it comes from:

- **own words**: the creator said it, in a video or an interview that was read as a transcript
- **measured**: counted from transcripts of their videos
- **reported**: a third party says so; not checked against the creator

Use this before you write the first sentence of any draft. `voice.md` is how the sentences sound; this is what has to exist before there are sentences.

## The one finding that matters

**None of them writes the script first.** They build the thing, know it cold, and then talk about what is on the screen.

| Creator | What comes first | Then | Source |
| --- | --- | --- | --- |
| Fireship (Jeff Delaney) | "the first thing i do is write some code", a full working project | the voice, recorded "in a bunch of small chunks almost sentence by sentence", then the pictures on top | own words, "How I Make Videos for Programmers" (2020) |
| Matt Pocock | the exercise: "I think writing the exercises was the hardest bit actually" | he talks: "I just get to skip an entire step, which is scripting, and I just get to talk" | own words, quoted in the Badass case study on Total TypeScript |
| Aaron Francis | research, merged "into a linear structure"; "you gotta start with knowing what you're gonna say" | he talks it through, reads the transcript for the path, records fresh | own words, Level Up Creators podcast (2023); the no-script detail is from a summary of the same episode |

Fireship says it outright: "a lot of people think that i write a script for every video because they sound scripted but that's actually not the case." In an older livestream he says he did write scripts when he started, and that it "is not a very good way to do things"; he writes an outline as a blog article first, then records and re-listens until it is "as refined as possible".

An agent does it the other way round: sentences first, and code to decorate them. That is where the flat list comes from. **So the draft starts with the example, not with the hook.**

## What each of them does

### Fireship

Own words, from the 2020 video unless marked:

- **Distil.** "my strategy has always been to distill content down to the most efficient possible form."
- **Pick the viewer and cut the basics.** He assumes "intermediate level developers", and "by making that assumption i can omit the very basic stuff".
- **The demo costs more than the video.** "I spend a lot more time writing the actual code that goes into a demo than I do producing the video" (older livestream).
- **The first minute gets the best pictures.** "the first 60 seconds is your best opportunity to set the tone for the video".
- **The picture changes every 1 to 5 seconds.** "when i present a graphic on the screen it typically only stays there for one to five seconds."
- **No dead air.** "keep long pauses to a minimum and give your viewer a consistent feed of useful information."
- **Code appears in pieces, not typed.** He deletes a snippet in reverse and records the undo, so each piece lands as he talks about it.
- **Label the line.** "if it's not 100 clear what line of code you're talking about i'd recommend throwing in an emoji or some other graphic that explains what that line of code is doing with text", so a viewer who pauses understands.
- **Sleep on it.** "take a long break or sleep on it and come back to the video with a fresh set of eyes tomorrow then watch it critically as if you were the end viewer."
- **Title and thumbnail** come after the video is made.

Measured, from six videos (React, TypeScript, Docker, Rust and Tailwind "in 100 Seconds", and one Code Report):

| Measure | Value |
| --- | --- |
| Words in a "100 Seconds" video | 449 to 517 |
| Length | 127 to 149 seconds |
| Speed | 193 to 222 words per minute; the Code Report 228 |
| First words | the name, then its definition: "react a javascript library for building user interfaces" |
| Time until the topic is named | zero: it is the first word |

The order of a "100 Seconds" video, as the transcripts show it:

1. **The name and one sentence of what it is.** No greeting, no "in this video".
2. **Where it comes from and why anyone cares**, in two sentences with a number or a year.
3. **The problem it answers**, as a small story: "let's imagine you built an app with cobol that runs on some weird flavor of linux. you want to share this app with your friend but he has an entirely different system."
4. **The old way and what is wrong with it**, in one sentence each.
5. **The key difference**, said as "with one key difference".
6. **The few parts**, counted ("there are three fundamental elements"), each with one picture or metaphor: "the docker file is like dna".
7. **Hands on**: the smallest real use, step by step, in code.
8. **The sign-off**: "this has been docker in 100 seconds".

About one aside in a hundred words is a joke, and it is absurd rather than clever: "it's so easy a caveman could do it"; lower-level languages "provide functions like free and allocate to shoot yourself in the foot". The owner's rule on jokes in `voice.md` still holds: one, and only if it comes naturally.

### Matt Pocock

Own words, quoted in the Badass case study:

- "Most of my content is just me talking about reacting to something or talking about something off the cuff."
- On learners trying first: "I actually say, go and look in the docs and go and pull out the information that you need in order to understand it yourself."

Reported, same case study: his lessons are a "problem-solve-solution" loop, and he plans the order of a course before he records anything.

Measured, from one video ("6 TypeScript tips", 3,465 words in 955 seconds, 218 words per minute). Every tip is built the same way:

1. **Why it matters, then its name.** "Here's something that it is incredibly important to know about if you're working with TypeScript using LLMs. That is the difference between key optional and value optional."
2. **A real file.** "In this file, we have three functions." Not a made-up `foo`.
3. **Why the code is the way it is.** "we might need to pass the trace ID in production. But if we're unit testing this code, we don't want to bother with all of the telemetry." The example has a reason to exist.
4. **Where it goes wrong, and what that costs.** "which could be real bad if that function fails and we don't know why."
5. **The fix, shown as a change to that same code.**
6. **The trade-off, honestly.** "This looks a little bit ugly, but it might be the right call for some situations."
7. **His rule of thumb, in the first person.** "in application code... I will pretty much always choose value optional."

He points while he talks: "this little question mark here", "up here", "down here". The sentence is about a place on the screen.

### Aaron Francis

Own words, from the podcast transcript:

- "I don't do long, rambly, like, intros. I just I just start."
- "I think one of the easiest things to make better is just go faster."
- "defining your audience and picking your angle are super important up front."
- "Don't have long, awkward pauses. Like, cut it down. Make it shorter."
- On what the screen shows: "Don't show the clock, and don't show the menu bar, and don't show the dock". Only what the viewer needs.

### Story structure: "but" and "therefore"

Trey Parker, at an NYU writing seminar in 2014 (own words, Speakola transcript): "What should happen between every beat that you've written down, is either the word 'therefore' or 'but'." If "and then" fits between two beats, the outline is a list and not a story.

This is the test for a flat draft. Read the parts in order: if you can only join them with "and then", it is a list of facts.

### A handbook for a different kind of video

The production handbook that leaked from MrBeast's company in 2024 is reported, not confirmed, and it is about entertainment. Three lines carry over:

- "The first minute of each video is the most important minute of each video."
- "Stop telling people what they will be watching and start showing them."
- The title and thumbnail "set the expectations for the viewer", and a video that does not meet them loses the viewer.

## What could not be verified

- George Blackman's scripting formula ("target, transformation, stakes"; "setup, tension, payoff"). Only third-party recaps could be read; his own posts that were reachable do not state it. Do not use it as a rule.
- How Fireship picks titles and thumbnails. He names it as important and does not explain it.
- Anything from Theo, ThePrimeagen, Web Dev Simplified or Kevin Powell: nothing first-hand was found.
- Matt Pocock on hooks, titles and video length: nothing first-hand was found. His structure above is measured from one video.

## What this means for a draft

Do these in order. The first three happen before any sentence is written.

1. **The example first.** Write the code, or find the real page and the demo, before the hook. It has to run or exist. If you cannot make the example, you do not understand the topic well enough to draft it: say so and stop.
2. **Give the example a reason.** One sentence on why someone would have this code: a production need, a test, a deadline. An example with no reason is `foo` and `bar`.
3. **Write the beats and join them.** One line per part. Between every two lines write "but" or "therefore". Where only "and then" fits, a beat is missing or two are in the wrong order. Fix that before writing sentences.
4. **Show it going wrong before the fix.** The broken result, and what it costs, comes before the solution in every tip and every step.
5. **Write each sentence about what is on the screen.** Talk the example through once as one text, top to bottom, so it sounds like one person. Then, for each sentence, decide the picture and rewrite the sentence so it points at it: "this question mark", "the second line". A sentence that would read the same over a black screen is narration, and the scene is decoration.
6. **Change the picture every sentence.** Fireship holds a graphic for 1 to 5 seconds. In this format that means: a `blocks` scene with a move on every step (a morph, a highlight, a reveal), or a new scene. A code scene that sits still for two sentences is two scenes or two steps.
7. **Name the line.** A `focus`, a `highlight` or a verdict tells the viewer which line the sentence is about.
8. **One picture for the core idea.** A metaphor that is said and drawn ("the docker file is like dna"), at most one per video.
9. **Assume a working developer.** Cut every sentence that explains what the viewer already knows. If a term needs explaining, it gets one sentence, once.
10. **End a part on a rule of thumb in the first person**, with the trade-off said plainly before it.
11. **Then cut.** Read only the `say` lines, as the viewer, after the draft is done. Delete every sentence that does not answer a question the one before it raised.

## Numbers to hold a draft to

| Measure | Target | From |
| --- | --- | --- |
| Speed | 190 to 225 words per minute | Fireship and Matt Pocock, measured; LearnVue, measured in `voice.md` |
| A fast explainer of one thing | 450 to 520 words | Fireship "100 Seconds", measured |
| Picture change | every 1 to 5 seconds | Fireship, own words |
| Topic named | in the first sentence, or the second | Fireship and Matt Pocock, measured |
| Greeting, "in this video I will" | none | all three |
| Where the video is going | one sentence of two or three questions, in the first 20 seconds | LearnVue, 8 of 10 videos in `how-it-works.md` |
