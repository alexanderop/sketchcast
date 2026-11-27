# How LearnVue talks

Taken from the transcripts of 15 of the channel's most viewed videos (2021 to 2025), read on 2026-11-25. The quotes are his, cleaned of auto-caption errors. Use this to write every `say`. Copy the moves, not the lines.

The moves are not about Vue. They work for any topic: a database, a CLI, a CSS property, a workflow.

## The numbers

| Measure | Value |
| --- | --- |
| Speed | 188 to 236 words per minute, 210 to 225 in the videos since 2023 |
| Sentence length | median 17 words; 87% have 26 or fewer |
| Sentences that start with "And", "So" or "But" | 38% |
| Time until the topic is named | 5 to 15 seconds |
| Jokes | one, in the first 20 seconds, at his own expense |

His normal sentence already fits a sketchcast scene. Nothing has to be compressed, only split.

## 1. The first sentence

He never opens with "in this video" or a greeting. The first sentence is one of these seven:

| Hook | His line | Use it when |
| --- | --- | --- |
| **Shared pain** | "If you're like me, you have three ways of writing regular expressions: Copilot, Google, and spending a ton of time on a tool like RegExr." | a tool removes a chore |
| **Result first** | "What if I told you that this animation, this one, and even this one were all made with a single directive?" | the result is visible |
| **Quiz** | "Let's start off with a little quiz to see if you're one of them." … "I hate to do it to you, but it's a trick question." | most people get it wrong |
| **Old wish** | "For as long as I've been coding in Vue, I haven't found that perfect styled UI library." / "There's really been one thing that made me jealous of React." | something long missing arrived |
| **Misconception** | "A common misconception is that we want to use ref for primitives and reactive for objects." | the common advice is wrong |
| **News** | "Vue 3.3 released today, and I've been waiting to make this video for a while." | a release |
| **Your situation** | "So your project looks like this. You just ran the init command and now you have a blank canvas." | a list of tools or steps |

The picture under the hook is the real thing: the ugly regex, the three animations playing, the four code options of the quiz.

## 2. The bridge

One sentence takes the viewer from the hook to the topic, and it names the thing and who made it:

- "And that's why I love the magic-regexp tool from Daniel Roe."
- "So let's learn about it. But first, why would we use Motion when there's already ways to animate things in Vue?"
- "I did the deep dive on the code so you don't have to."
- "Honestly, I can't believe I didn't learn about this sooner, so let's take a look."

The bridge also says where the video is going, in one sentence of two or three parts. He does this in most videos, at any length, as questions or as "let's look at", never as "in this video I will":

- "But how exactly does it work, what benefits will this give us, and what's the current state of development?"
- "So in this video, let's look at how it works, how we can make it better, and then see some realistic use cases."
- "So I split them into three categories: things I view as essential, modules that help me build with best practices, and then just things I like."

The parts of the video are those questions, in that order.

## 3. Inside the video

**An example starts with "let's say".** 11 of the 15 videos use it or "for example"; he rarely explains in the abstract. "Let's say we have this list of strings and we want to get the ID out of each one." "Let's say you want to change the padding on a button."

**"We" writes the code, "I" has the opinion, "you" has the problem.** "We can just add a layout prop." "I prefer Motion's syntax." "If you've tried to build this in CSS, you know how messy it can get."

**Sentences lean on the one before.** They start with "So", "And", "But", "Now", "Then". That is what makes separate cards sound like one person talking.

**He asks the viewer's question, then answers it.** "So what exactly can be animated?" "Now, how does this work under the hood?" "So now you might be wondering: what promise are we actually awaiting?" "But what about actually changing the look of our button?"

**He marks the turn.** "And this is where this library really shines." "But there's one case where this doesn't work." "And this is where we get to the other half."

**The payoff is short.** "And just like that, we have a clean way to add scroll-based interactions." "And that's it." "And it just works." "So with that one line, we can click and drag it around."

**The stakes are a number or a week from now.** "If this list had hundreds or thousands of elements…" "If I come back to this in a week, I'm going to have no clue what it's saying." "It'll be 3 seconds before that navigation actually happens."

**He says what it compiles to or calls underneath, in one sentence.** "Under the hood, this will set up a prop called modelValue and an emit called update:modelValue."

**The old way gets one honest sentence.** "I really didn't like how you had to set default values by wrapping everything in withDefaults." "The way I would do this in the past is have some absolutely positioned background."

**When there is too much, he says so and speeds up.** "I like to keep these videos short, so I'm going to rapid-fire a few other popular ways." "I feel like this could be an hour-long video, so I'm going to speed-run through this."

## 4. Opinion and downsides

Opinion is always marked as his, and it is specific:

- "The one that I'm most excited about is props destructuring."
- "And this is probably the thing that really drew me to this library."
- "And I think this is the best way to work with useFetch."
- "This next part is a hundred percent my own opinion."
- "For me, this is a good level of giving you a design system while still having the flexibility to opt out."

Downsides are one flat sentence, then what softens them:

- "It's kind of magic, but it's intentionally not very customizable."
- "One downside is that the component will fetch the icon data when it is mounted."
- "I'm going to be honest: for the longest time, testing a Nuxt 3 app kind of sucked."
- "Luckily, there's two good things about this. First, this isn't a regression. And second, Vue has a solution."

## 5. The one joke

One line, early, against himself. Never against the viewer or another tool's users.

- "And if I don't have VueUse, people will find out that I can't actually code."
- "But completely unbiased opinion, it's been my favorite way to access thousands of icons."

Leave it out if nothing comes naturally. A forced joke is worse than none.

## 6. The last 15 seconds

The same three beats every time:

1. **"So while…"**: the whole video in one sentence, with the catch in the first half. "So while useFetch and useAsyncData are super powerful, they have some details that can make them a little bit confusing." "So while Vue keeps giving us better performance out of the box, with this technique you can make your app even more efficient."
2. **His take**, in the first person, as a rule with a condition in it when the video explains how something works: "A solid rule of thumb is that if you have an expensive calculation that relies on a simple computed property, then we can use an eagerly computed value." "But for me, Motion is flexible enough to build highly custom animations, but still has a very Vue-like developer experience."
3. **A question back.** "Let me know if you've been using this in your projects." "Let me know what about this release you're most excited about."

Then a sign-off of one line. That one is the owner's to choose; do not write "like and subscribe" for him.

## How to use this in a script

- One sentence is one scene. Where he would run on, cut at "and", "so" or "but", and **start the next `say` with that word**.
- Write the hook first and pick it from the table. If none of the seven fits, the idea is not sharp yet.
- The sentence after the hook names two or three questions. They become the parts.
- Every example opens with "let's say", and every part holds one question the viewer would ask.
- At least one sentence in three starts with "So", "And", "But", "Now" or "Then". Not every one.
- The last part ends with the three beats above. `CLAUDE.md` asks for an opinion at the end: that is beat 2.
- Keep `CLAUDE.md`'s rule on hype. He says "pretty sick", "insane", "crazy helpful"; the owner does not. Write the plain version of the same feeling: "I like this", "this surprised me", "this is the part I use most".
- Do not copy his sponsor lines, his sign-off or his jokes.

## Before and after

The topic is `git bisect`, to show the moves work outside Vue.

Flat, the way a generated script sounds:

```
"Git bisect is a command that uses binary search to find a bad commit."
"You mark one commit as good and one as bad."
"Git then checks out commits until the faulty one is found."
```

His way, one `say` per scene:

```
"If you're like me, you find a broken commit by checking out old ones and hoping."
"And with two hundred commits since the last release, that's your afternoon."
"That's why I like git bisect."
"Let's say the tests passed on Monday's tag, and they fail today."
"We give it those two commits, and it checks out the one in the middle."
"So we run the tests, say good or bad, and it halves the list again."
"And after about eight rounds, it names the commit that broke things."
```

What changed: a shared pain instead of a definition, a number for the stakes, "let's say" for the example, connectors that carry one card into the next, and a payoff with a count in it.
