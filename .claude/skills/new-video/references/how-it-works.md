# How LearnVue explains how something works

Taken from the transcripts of 10 videos, read on 2026-11-27: "Vapor Mode is the Future of Vue", "Does Vue v-for really need a key?", "When You SHOULDN'T Use Computed in Vue", "Vue is getting EVEN FASTER?", "You're Probably Using Nuxt Wrong", "The Problem with This Vue Feature", "Server Components Keep Getting Better", "Why is Nuxt 3.16 Even Faster?", "Better Rendering Performance with Virtual Lists" and "Why Vercel Acquired NuxtLabs". They run 2 to 6 minutes at 200 to 225 words per minute.

`top-videos.md` holds one skeleton for this kind, the quiz video. This file holds the other one, which he uses more often, and the moves that go with it. Read it for every "How it works" video, and for any video whose idea is "how does X work", "under the hood" or "why is X built this way".

## The shape: baseline first

The viewer cannot value a mechanism before he has felt what it replaces. So the name of the mechanism comes late, after the old way and its cost.

| Beat | What it does | His line |
| --- | --- | --- |
| **Hook** | A question the viewer cannot answer yet | "What if you can make your app more performant and use less memory without having to change your code?" |
| **Roadmap** | Two or three questions, said as questions | "But how exactly does it work, what benefits will this give us, and what's the current state of development?" |
| **Baseline** | How it works today, in order, one step per sentence | "To understand Vapor mode we should first understand how Vue currently works." |
| **The cost** | What the baseline makes you pay, named plainly | "But even with the compiler-informed virtual DOM, there's still some overhead. It has to be stored in memory somewhere." |
| **The pivot** | "But what if" | "But what if, when reactive data changes, we know exactly what parts of the DOM are affected?" |
| **The name** | One short sentence | "And bam, this is Vue Vapor mode." |
| **Walk-through** | The smallest example, with the proof on screen | "Let's first take a look at the build code with Vapor mode off." |
| **The take** | Honest, in the first person, then a rule of thumb | "So even though it's still in development and not ready to use yet, I think this is the future of Vue." |

The same shape in the other videos:

- **`v-for` key:** the virtual DOM and the in-place patch · an input that does not move with its row · "and this is a case where we need key".
- **Computed:** cached and lazy, "most of the time this is a great optimization" · "but one case where lazy evaluation can hurt" · eager computed.
- **Lazy hydration:** what hydration is, in two steps · one thick JavaScript file · the new strategies.
- **provide and inject:** prop drilling with three components · the textbook fix · "but I'm going to be real, I don't use provide and inject like this" · the better pattern.

Do not give the answer away in the first sentence. "Most people think X is a chat app. It's actually a server." has no tension left. Ask what is running, and let the baseline lead there.

## The roadmap is allowed, and expected

Eight of the ten videos say where the video is going in the first 20 seconds, in one sentence of two or three parts. It is never "in this video I will". It is questions, or "let's look at":

- "But why do we do this, and do we always have to add a key?"
- "So in this video, let's look at how it works, how we can make it better, and then see some realistic use cases."
- "So in this video, let's learn exactly what happened, what Vercel gets out of it, why I think it's actually good for Nuxt, and then some of my other takeaways."

The parts of the video are then those questions, in that order. A video that cannot be said as two or three questions holds more than one video.

## One video, one question

Each of the ten answers one question. None of them tours the tech stack, and none adds "and how to build your own". If the title needs "and", it is two videos: propose both and let the owner pick.

A list of what something is built with (the framework, the router, the UI library) is not an explanation. It goes in only where the walk-through needs it, one name at a time.

## Proof the viewer can repeat

Every claim gets something on screen that the viewer could check himself. He never says "trust me, it works":

| Claim | The proof |
| --- | --- |
| Only the visible rows are rendered | "If we inspect element we can see that we're not rendering all 50 divs." |
| The code is not loaded | "If we run our app in dev and filter our network requests, we can see that it's not being loaded." |
| The row does not move | "Inspect element and notice that whenever we hit reorder, all the elements actually stay." |
| Navigation is blocked | An endpoint that waits 3 seconds, so the wait can be seen |
| The compiler output changed | The playground with the mode off, then on |

So for each part, write down the check before the sentences: a devtools panel, a terminal command, or a demo built to exaggerate the effect. A thought experiment ("say the server crashes here") is not a proof. Run it, or record it.

He also admits what he does not know, and that makes the rest believable: "Even looking at this code, even if I don't know exactly what it does, it makes a lot of sense." "This could just be I'm using it wrong."

## The ending answers "should I use it?"

The catch is the viewer's problem, not the maintainer's. "Every saved event has to stay readable forever" matters to the people who build the tool. "This is a lot of machinery for a chat app" matters to the person deciding whether to use it.

After the catch comes a rule with a condition in it, or a decision tree:

- "A solid rule of thumb is that if you have an expensive calculation that relies on a simple computed property that doesn't change too often, then we can use an eagerly computed value."
- "If you have single components that are shipping a lot of code to the browser that doesn't need to be shipped, I'd feel pretty confident shipping that as a server component."
- "So here's the decision tree of options. First: do you need that data in your initial HTML?"

Then the question back to the viewer, and the sign-off.

## Write it as one voice, then cut

His videos are one person talking for three minutes without a gap. A script written card by card comes out as cards. So write the narration first as plain text, one paragraph per part, 450 to 600 words in all, and read it top to bottom. Only then cut it into scenes at "so", "and" and "but", and give every sentence its picture. A sentence that gets no picture is cut.

## A worked example

The topic is T3 Code, an app that controls coding agents. It is not about Vue, to show the shape carries over.

Flat, the way a generated draft opened:

```
"Most people think T3 Code is a chat app for Claude Code. It's actually a server."
"So how's it built? Here's the repo: a few apps and lots of small packages."
"The server is the heart. It runs on Effect and Node, with node-pty for real terminals."
"The web app is React 19 with TanStack Router and Base UI."
```

The answer is in sentence one, and then comes a list of parts.

Baseline first, as one voice, before it is cut into scenes:

```
T3 Code lets you run Claude Code, Codex and Cursor from one app, even from your
phone. But there's no AI inside it. So what is actually running when you hit send?
I did the deep dive on the code so you don't have to. Let's look at where your code
really runs, how one app talks to six different agents, and what happens between
hitting send and seeing the first word.

To understand T3 Code, we first have to understand how these agents normally work.
Claude Code is a process on your machine. It has your files, your Git repo and your
login. And that's the problem. The UI and the agent are the same thing. Close the
terminal and it's gone. And every agent has its own UI.

But what if the UI and the agent were two separate things? A server on your machine
owns the files, Git, the terminals and the logins. The UI is just a client that
connects over a WebSocket. And bam, this is T3 Code. If we filter the network tab
by WS, we can see it. Everything on screen is coming through that socket.

Next problem. Every agent speaks a different protocol. So T3 Code puts each one
behind the same interface. Even if I don't know exactly what every method does, the
names make a lot of sense. Start a turn, steer it, interrupt it, roll it back.

Now this is where the real magic is happening. When you hit send, the server doesn't
call the agent right away. First, it decides what should happen, with no side
effects. Second, it writes that down in one transaction. Third, a worker picks it up
and actually talks to the agent. Why do it this way? Let's turn off wifi on the
phone mid-turn. When it reconnects, it asks for everything after the last event it
saw. And it just catches up.

I'm going to be real, an event log is a lot of machinery for a chat app. But it's
the reason the phone thing works at all. So a solid rule of thumb: if you only ever
use one agent on one machine, the CLI is fine. If you switch agents or leave your
desk, this is what you want. Let me know if you want more videos like this.
```

What changed: a question instead of the answer, a roadmap of three, the old way and its cost before the name, one check per claim (the network tab, the wifi), an admission, and a rule of thumb with a condition in it. The stack tour is gone, because the question did not need it.
