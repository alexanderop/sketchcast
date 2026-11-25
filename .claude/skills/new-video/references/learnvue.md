# How LearnVue makes a video

This is what a frame-by-frame look at LearnVue videos showed: one frame every two seconds of "I LOVE this new Nuxt Feature" (2:28, about Nuxt Scripts), plus the transcript of "Why You Should Start Using useNuxtData" (5:30) and sampled frames from five more. Use it as the model, and copy the format, not the brand.

## The order of a video

Timestamps are from the 2:28 video.

| Time | Step | What happens |
| --- | --- | --- |
| 0:00 | The problem | A real line of code is on screen. Logos pop in as he lists what goes wrong. The feature is not named yet |
| 0:12 | The release | The announcement itself, as a screenshot |
| 0:15 | Name it | One sentence: "it makes working with third-party scripts more Nuxty" |
| 0:20 | What it does | Three quick facts, each a crop of the real homepage or a short list |
| 0:45 | Old way, new way | He pastes the old embed code in a real editor, then shows the new component |
| 1:05 | Proof | Both versions side by side, then the browser's network tab: one side makes requests, the other does not |
| 1:30 | More reasons | Each reason is a docs page and a tiny story ("say their server gets hacked") |
| 2:02 | How it works | One hand-drawn diagram, built up over 20 seconds. The longest single sequence |
| 2:15 | Call to action | The tutorial page, "let me know what you think" |

The longer video adds, before the call to action:

- a roadmap at 0:15: "we'll cover how it works, how to make it type-safe, and optimistic updates"
- the downside, said plainly: "the one thing I didn't like", "I'm not sure if this is cursed"
- what is coming next, then his own take in the first person

## What the screen is made of

| Material | Share of the video |
| --- | --- |
| Real pages: the site, the docs, the announcement | about 42% |
| Screen recordings: an editor, a browser, developer tools | about 25% |
| A hand-drawn diagram | about 13% |
| Typed cards: a line of code, a list of words | about 12% |
| Logos, a meme, a benchmark crop | the rest |

Two thirds is real material. Typed cards are the minority.

## Pace

- 210 to 225 words per minute after editing, measured over 15 videos (see [top-videos.md](top-videos.md)). The pauses between sentences are cut out.
- The picture changes at least every 7 seconds, usually sooner.
- The feature is named within 15 seconds.
- One thing per screen: one snippet, one word, one claim, one page.

## Techniques worth copying

1. **Open on a real line of code**, not a title.
2. **Show the release as a screenshot**, so the viewer sees it is real.
3. **Dim and lift.** The page dims, and the one line that matters is cut out, enlarged and laid on top. This is what `focus` does on a `shot` scene.
4. **Words over a dimmed page.** A short loud label across a screenshot. This is `label` on a `shot`.
5. **Screenshots never fill the frame.** They sit inside it with a dark margin.
6. **A verdict under code**: a green check or a red cross with four words.
7. **The diagram uses few boxes.** Mostly labels joined by lines, built one step per sentence.
8. **The proof is something running.** A network tab, a rendered page, a terminal. Never a sentence saying it works.

## The look

- One flat dark background in every scene, `#13171d`. No gradients, no face camera.
- Code floats on the background with no editor window: three to five lines, very large, pastel colors.
- A heavy rounded white font with a black outline for verdicts and statements.
- Hand-drawn diagrams in white, with one accent color.

## Screen recordings

LearnVue spends a quarter of a video on screen recordings. In sketchcast that is the `clip` scene. Use it for the proof, and build the demo so the effect is easy to see (they once made an endpoint wait 3 seconds to show blocked navigation).

## What they publish, and which kind covers it

Titles taken from the channel's Videos and Shorts tabs on 2026-11-25. The kinds are the ones in `CLAUDE.md`.

| Kind | Their videos |
| --- | --- |
| New feature | What's New In Vue 3.5? · What's New in Vue 3.4? · Vue animations just got WAY better · Why is Nuxt 3.16 Even Faster? · Why I Love Vue's Newest Feature · I LOVE this new Nuxt Feature · Vue is getting EVEN FASTER? · They Just Fixed VUE ROUTER · Vue just got SO MUCH better · I Wanted This Nuxt Feature for Years and It's Finally Here · Why You Should Start Using useNuxtData |
| Tips list | 8 libraries I use on EVERY project · 3 Ways to Build Better Vue Transitions |
| The mistake | One Mistake I Always Make In My Vue Apps · The Problem with This Vue Feature (and how to fix it) · I Didn't Know This Vue Best Practice... · You're Probably Using Nuxt Wrong · Catch Mistakes BEFORE You Make Them |
| Library pick | My New Favorite UI Library · My Favorite Vue Form Library · NuxtHub Simplified · Nuxt + Redis in 2 Minutes?? |
| Build it | Recreating This BEAUTIFUL Nuxt Effect · Customizing Images in Nuxt · The Secret to Reusable Components in Vue |
| How it works | Vapor Mode is the Future of Vue · Server Components Keep Getting Better |
| News and opinion | Why Vercel Acquired NuxtLabs · why im NOT hyped for nuxt 4 · I was wrong about defineModel... |

Their Shorts fall into two groups:

- **One thing shown in code or on a page** (a tip, a mistake, a tool, a CSS property): "please stop making this css mistake", "The Easiest Way to Use Custom Fonts", "Adding a Dark Mode in 10 Lines of Code", "Add Undo/Redo Functionality with VueUse", "How to Setup Tailwind in a Vue 3 Project". These are the Short kind, or one part of a longer video cut with `--part`.
- **A person talking to the camera or asking a question**: "roast my dev workflow", "a question for the web devs", "vue is the best web js framework, change my mind". These are filmed. The owner records himself; the footage goes in as a `clip` with `"sound": true`, which keeps its sound and gets captions, and code scenes can follow it.
