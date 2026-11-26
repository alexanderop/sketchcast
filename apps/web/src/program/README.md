# Programs: how state with side effects is written in the editor

A **program** is one slice of the editor's behaviour written as the Elm Architecture, the way Effect UI does it: the state is one Model, the only way to change it is to send a Message, and one pure function decides what happens. Vue only draws the Model.

This folder holds the runtime. It is about 120 lines and has no dependency. Effect UI itself is not installed: it is in public preview and not on npm. `Audition.program.ts` is the real example, `player.test.ts` the smallest one.

The programs of the editor, each with its story test beside it:

| Program | Slice |
| --- | --- |
| `Audition` | Listening to a part or one version of a sentence |
| `Work` | Saving the draft, the slow jobs one at a time, and uploads |
| `Drafting` | The New video dialog and the requests the editor sends to the agent |
| `Sync` | The first video to open, a change on disk, the waveforms, the agent steering the editor |
| `Chat` | The agent's runs and the conversation |
| `Monitor` | Building and playing the picture |
| `Recording`, `Filming` | Recording a take and filming yourself |

## When a slice becomes a program

Write a program when at least one of these is true:

- the state is changed from more than one place (a click and a timer, a click and a server answer)
- there is a timer, a request, audio, a recorder or a stream
- two runs can overlap, and only the newest one should count
- there are flags that can never be true together (`playing` and `auditioning`)

Keep plain refs when none of them is true:

- a form that edits the draft in place (`SceneForm.vue`, `BlocksForm.vue`)
- selection and view state with no side effect (`selectedScene`, `tab`)
- pointer and layout work that only a browser test can check (`Timeline.vue`)

## The loop

```
Template --Message--> update --next Model--> Model --> Template draws it
                        |
                        +--Command--> Runner --Message when it ends--> update
```

| Piece | What it is | Where it lives |
| --- | --- | --- |
| **Model** | Every state the slice can be in. Plain, immutable data | `<Name>.program.ts` |
| **Message** | Something that happened: a click, a clip that ended, an answer from the server | `<Name>.program.ts` |
| **update** | `(model, message, props) => [nextModel, ...commands]`. The only place state changes | `<Name>.program.ts` |
| **Command** | A side effect written down as data: `{ _tag: "PlayClip", line: 3 }` | `<Name>.program.ts` |
| **Runner** | The function that carries a Command out and answers with a Message | the component, or `rpc/` for server calls |
| **props** | What `update` needs from outside and does not own | passed by the component |

## The rules

1. **State changes only in `update`.** No other code assigns to the Model.
2. **`update` is pure.** No `api.*`, no timers, no `Date.now()`, no `Math.random()`, no `localStorage`, no DOM, no refs. The same Model, Message and props give the same answer. Whatever it needs from outside comes in through `props` or inside the Message.
3. **The Model is immutable.** Return a new value. It is held in a `shallowRef`, so a change made in place is not drawn.
4. **States that exclude each other are one tagged union**, not several flags: `{ _tag: "Silent" } | { _tag: "Part"; part; position } | { _tag: "Take"; source }`.
5. **A side effect is a Command.** `update` returns it; it never runs it. A Command is plain data that `JSON.stringify` can print, so a test can compare it.
6. **A runner is the only place with a side effect.** It gets the Command, an `AbortSignal` and `send` for Messages while it runs, and resolves with the Message to send, or with `undefined` for none.
7. **A runner never rejects for something that can happen.** A failed request is a Message (`FailedSave`), so `update` decides what the user sees.
8. **A runner honours its signal.** On abort it stops the effect (pauses the audio, cancels the request) and resolves with `undefined`. The runtime drops a Message from an aborted run anyway.
9. **The template reads `model` and calls `send`.** Nothing else.

## Names

| Thing | Name | Example |
| --- | --- | --- |
| File | `<Name>.program.ts`, test beside it | `Audition.program.ts`, `Audition.program.test.ts` |
| Program | a noun | `Audition`, `Player` |
| Message from the user | `Clicked…`, `Typed…`, `Dropped…` | `ClickedListen` |
| Message from a runner | past tense of what ended | `EndedClip`, `Saved`, `FailedSave` |
| Command | what to do | `PlayClip`, `SaveScript` |
| Tag field | `_tag`, as in Effect | `{ _tag: "ClickedListen", part: 0 }` |

A Message says what happened, never what should happen. `ClickedListen`, not `StartPlaying`: the decision belongs to `update`.

## Write one, step by step

The example is a button that plays one clip and stops it again. It is `player.test.ts`.

**1. The Model: every state.**

```ts
type Model = "idle" | "playing";
```

**2. The Messages: everything that can happen.**

```ts
type Message = { readonly _tag: "Clicked" } | { readonly _tag: "Ended" };
```

**3. The Commands: every side effect.**

```ts
interface Play {
  readonly _tag: "Play";
}
const play: Play = { _tag: "Play" };
const stop = interrupt("Play");
```

**4. `update`: the next Model first, then the Commands.**

```ts
function update(model: Model, msg: Message): Step<Model, Play> {
  if (msg._tag === "Ended") return ["idle"];
  if (model !== "idle") return ["idle", stop];
  return ["playing", play];
}
```

**5. The program.**

```ts
export const Player = defineProgram<Model, Message, Play, void>({
  init: () => "idle",
  update,
  latestOnly: ["Play"],
});
```

**6. The runner and the wiring, in the component.**

```ts
const playClip: Runner<Message, Play> = (_command, signal) =>
  new Promise((resolve) => {
    const audio = new Audio(url);
    audio.addEventListener("ended", () => resolve({ _tag: "Ended" }), { once: true });
    signal.addEventListener(
      "abort",
      () => {
        audio.pause();
        resolve(undefined);
      },
      { once: true },
    );
    void audio.play();
  });

const { model, send } = useProgram(Player, {
  props: () => undefined,
  runners: { Play: playClip },
});
```

```vue
<button @click="send({ _tag: 'Clicked' })">
  {{ model === "playing" ? "Stop" : "Play" }}
</button>
```

**7. The test.**

```ts
const player = story(Player, undefined);
player.send({ _tag: "Clicked" });
expect(player.model).toBe("playing");

player.resolve(play, { _tag: "Ended" });
expect(player.model).toBe("idle");
```

## Runs that overlap

A Command runs side by side with earlier runs of itself unless the program says otherwise.

| Need | Write |
| --- | --- |
| Only the newest run counts (a search, a save, a clip) | `latestOnly: ["PlayClip"]` on the program. Starting one aborts the run before it |
| Stop it on purpose | return `interrupt("PlayClip")` from `update` |
| Wait before acting (a debounce) | a `Wait` Command whose runner sleeps, with `latestOnly`, that answers `WaitedLongEnough` |

`latestOnly` replaces a counter like `const mine = ++saves; … if (mine !== saves) return`. Do not write that guard by hand.

When the component goes away, `useProgram` aborts every run.

## Runs that report while they go

A stream, like the agent's events in the chat, is one Command whose runner stays pending until the stream ends. The runner gets a third argument, `send`, and hands over each event as a Message while it runs. It still resolves once, with the Message for the end.

```ts
const chat: Runner<ChatMessage, Chat> = async (command, signal, send) => {
  try {
    await api.chat(name, body, (event) => send({ _tag: "Streamed", event }), signal);
    return { _tag: "Finished" };
  } catch (error) {
    return signal.aborted ? undefined : { _tag: "Failed", message: (error as Error).message };
  }
};
```

`send` does nothing once the run was interrupted or has ended, so a late event cannot reach `update`. In a story, `emit(command, message)` hands over such a Message and leaves the Command pending; `resolve` ends it.

## props

`props` is what `update` reads and does not own: the lines of the open video, the selected scene. The component passes a function, and `update` gets the current value with each Message.

```ts
useProgram(Audition, { props: () => ({ parts: parts.value }), runners });
```

Do not copy props into the Model. If `update` needs a value that changes, it reads it from `props` at that moment.

## Tests

| Test | Tool | For |
| --- | --- | --- |
| **Story** | `story(program, props)` from `apps/web/test/story.ts` | The logic. Nothing runs. You send Messages and end each Command yourself with `resolve` |
| **Runtime** | `launch(program, { props, runners })` and `await runtime.idle()` | A runner you wrote, with a fake effect |
| **Browser** | `*.browser.test.ts` | Only layout, pointer and focus |

A story gives you `model`, `pending` (Commands started and not ended), `interrupted`, and the steps `given(model)`, `withProps(props)`, `send(message)`, `emit(command, message)` and `resolve(command, message?)`.

Every program has a story test for: each Message from each state that matters, each Command it starts, each interruption, and what happens when a runner's answer arrives late.

Tests never sleep, poll or read the clock. A story needs none of that, because the test decides when a Command ends.

## What this runtime does not have

Effect UI has these and this folder does not. Add one only when a slice needs it, with a test.

- **Subscriptions**: a stream that the runtime starts and stops on its own as the Model changes. Long-lived Commands cover the same ground: a stream is a runner that uses `send` and stays pending, with `latestOnly` so the next one replaces it (`WatchView` in `Sync`), and an interval is a `Tick` Command that `update` starts again on each `Ticked` (the version poll in `Sync`). Either one is started by a Message, such as `Mounted` or `OpenedVideo`, that the component sends.
- **Providers**: state shared with components further down. Use props and events, or an atom.
- **A query cache**: server state that several components read stays in atoms (`rpc/queries.ts`).
- **A Message log, replay and DevTools.**
- **`queue` mode** for Commands. There is side by side, and newest only.

## Checklist before you finish

- [ ] The slice is in `<Name>.program.ts` with `<Name>.program.test.ts` beside it.
- [ ] `update` has no side effect and reads nothing but its three arguments.
- [ ] States that exclude each other are one tagged union.
- [ ] Every side effect is a Command with a runner.
- [ ] Every runner resolves on abort, and turns a failure into a Message.
- [ ] A Command that must not overlap is in `latestOnly`.
- [ ] The template only reads `model` and calls `send`.
- [ ] `pnpm check` passes.
