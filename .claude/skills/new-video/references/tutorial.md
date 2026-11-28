# The tutorial style

A tutorial teaches one pattern by building one small example, step by step, the way Matt Pocock teaches TypeScript. The viewer should be able to write it again afterwards without the video.

**Where this comes from.** Unlike the other references, this one is not measured from transcripts. It is the structure of a tutorial on the Elm architecture in Vue, which the owner asked for "the way Matt Pocock would explain it" and accepted (that video is no longer in the repo, so this page is the record of it), plus what is widely known about how he teaches: a small problem first, one change at a time, and the name of the idea after the viewer has seen it work. If the owner wants this reference to be as exact as `voice.md`, the next step is to read ten of his transcripts and replace this paragraph.

## When to pick it

| Pick the tutorial style when | Pick the explainer style when |
| --- | --- |
| the viewer should be able to **write** it afterwards | the viewer should **know about** it afterwards |
| the topic is a pattern, a technique or a mental model | the topic is a release, a library or a piece of news |
| one small example can carry the whole idea | the real pages and the demo are the story |
| each step only makes sense after the one before | the parts could be watched in any order |

## How the two styles differ

| | Explainer (LearnVue) | Tutorial (Matt Pocock) |
| --- | --- | --- |
| Length | 1 to 3 minutes | 3 to 5 minutes |
| Scenes | 10 to 20 | 20 to 28 |
| Made of | two thirds real pages and recordings | mostly code that grows; real pages for where the idea comes from |
| Example | the real feature, shown working | one small made-up example, the smallest that needs the pattern |
| Order | by the kind of video (`CLAUDE.md`) | problem, plan, numbered steps, whole picture, proof, recap |
| Opens on | the result or the news | the code with the problem in it |
| The name of the idea | within 15 seconds | after the problem, before the steps |
| Proof | a recording of the feature | the test passing, and the same pattern in a real app |
| Set in the script | nothing (the default) | `"style": "tutorial"` |

The limits of the format are the same for both: one sentence per scene, five lines of code, 26 words.

## The order of a tutorial

The times are estimates for that Elm architecture tutorial (about 4 minutes by word count). It never had a voice, so they are not measured.

| Time | Part | What happens |
| --- | --- | --- |
| 0:00 | **The problem** | The naive code, small enough to read at once. Then the one thing that is wrong with it, shown in the code with a red verdict, and said as a question: "Who changed the state?" |
| 0:30 | **The pattern** | One or two real pages that show the idea is not made up, and its name. Then the plan as a card: "Four small steps." |
| 0:50 | **Step 1, Step 2, …** | One part per step, or two short steps in one part. Each step is one `blocks` scene with a handwritten title, "Step 2: the Messages", above code that changes with a `morph` |
| 1:50 | **The turn** | Before the hardest step, a card with the question the viewer now has: "So who plays the audio?" The next step answers it |
| 2:20 | **The whole picture** | A `sketch` of how the pieces connect, drawn one piece per sentence. It comes after the steps, so every box is something the viewer has already written |
| 2:50 | **Wire it up** | The few lines that connect it to the real framework, and a `clip` of the same pattern in a real app |
| 3:20 | **Test it** | The test, then a `terminal` block with its real output |
| 3:40 | **Recap and my take** | A `list` with one line per step, revealed while each is said again in one sentence. Then the catch, the owner's take, and a question back |

## The rules of a step

1. **A step starts from what the last one left open.** Step 3 exists because step 2 gave us Messages and nothing that reads them. If a step could move elsewhere, the order is wrong.
2. **One step changes one thing.** One new type, one new line, one new return value. If a step needs two sentences to say what changed, it is two steps.
3. **The code grows, it is not replaced.** A `blocks` scene with `morph` moves, so the lines that stay slide to their new place. The scene of the next step starts with the code the last one ended on.
4. **Say what we gained.** A step ends on the payoff, in one sentence, often with a green verdict: "Now state changes in exactly one place."
5. **Say what is gone.** When a step removes something, point at it: "Notice what's gone. The audio element isn't state."
6. **Number the steps and keep the count small.** Three to five. Say the number when it starts ("Step two.") and show it in the title.
7. **One example for the whole video.** Never switch to a second example to make a second point. A second point is a second video.
8. **The example is the smallest one that needs the pattern.** A counter is too small for a pattern about side effects; a whole app is too big to read. A button that plays one clip was right for the Elm Architecture.
9. **The code on screen is real.** Put the example in the repo as a test, so the terminal card shows numbers from a run and the video cannot drift from what works.

## The voice

The sentence rules of `voice.md` still hold: short words, contractions, connectors, "we" writes the code and "I" has the opinion. A tutorial adds these moves:

| Move | The line | Where |
| --- | --- | --- |
| Start with the code | "Let's start with a play button in Vue." | the first sentence |
| Name the problem as a question | "Who changed the state?" | end of the problem |
| Give the plan | "So let's rebuild it that way, in four small steps." | before step 1 |
| Count | "Step one." "Step two." | start of each step |
| Point | "Notice what's gone." "Here there are only two." | inside a step |
| Raise the viewer's objection | "But wait. If update is pure, who plays the audio?" | before the hardest step |
| Mark the key idea | "This is the last idea. Update doesn't play audio. It asks for it." | the hardest step |
| Recap | "So let's recap." | start of the last part |

Do not imitate his phrases or his jokes. Copy the order of the thoughts.

## What the critic does with it

With `"style": "tutorial"` at the top of the script, the critic (`packages/core/src/advice.ts`):

- does not ask for a third of the scenes to be real material
- still asks for something shown running: a tutorial needs its `clip`
- asks for code that grows, when no `blocks` scene has a `morph`
- accepts up to about five and a half minutes, and says so above that

## Before you hand it over

- [ ] The first scene is the code with the problem in it.
- [ ] The plan card says how many steps there are, and that many steps follow.
- [ ] Every step has a handwritten title and code that morphs from the step before.
- [ ] The diagram comes after the steps.
- [ ] One example, from the first scene to the test.
- [ ] The example exists in the repo as a test, and the terminal card shows its real output.
- [ ] The recap names each step in one line.
- [ ] `"style": "tutorial"` is set.
