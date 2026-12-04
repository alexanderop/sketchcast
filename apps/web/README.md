# How the editor is written

The editor is written with **Effect UI** (`@effect/ui`, `@effect/ui-kit`, pinned in the pnpm
catalog). There is no Vue, no Nuxt UI and no Tailwind here, and lint rejects an import of them.

Read `node_modules/@effect/ui/AGENTS.md` once: it is the source of truth for the API (the full repo
is at `~/Projects/opensource/effect-ui`, same commit). This file is what this repo adds to it.
`Steps.ts` is the smallest complete component: copy its shape.

## Architecture

- **`Editor` is the root.** `main.ts` reads the stored preferences once and mounts `Editor` with
  `BrowserHost`. The root is split by area, and every file is typed against one definition:
  - `Editor.def.ts`: props, Model and every message, as Schemas, and `EditorDef`.
  - `Editor.<area>.ts`: one update slice each (`selection`, `playback`, `work`, `sync`,
    `drafting`, `audition`, `overlays`). A slice maps messages to steps.
  - `Editor.steps.ts`: what a fact means, as functions from one step of `update` to the next, so
    one message does everything it means in one update.
  - `Editor.logic.ts`: pure helpers (the outline's edits on an immutable draft, playback, keys).
  - `Editor.view.ts`, `Editor.panels.ts`, `Editor.inspector.ts`: the view.
  - `Editor.commands.ts`, `Editor.media.ts`: the Commands and the browser's sound and downloads.
  - `Editor.ts`: joins it all, adds the Subscriptions, and provides the Layers.
- **Children** are components of their own (`Outline`, `Monitor`, `Timeline`, `SceneForm`,
  `BlocksForm`, `Chat`, `Teleprompter`, `Palette`, ...). They get props and report events; the root
  owns the draft and replaces it.
- **Services** (`src/services/`): `EditorClient` is the one connection to the server, `Preferences`
  is localStorage. Only these files may import the raw RPC client.

## The library

The plain address `/` is the library (`Library.ts`): a card per video with its next step, the one to continue with, filters and a search. The `Editor` root shows it whenever the route is not a video's, and the editor's panels otherwise.

- The cards come from the `ListSummaries` query, which asks the server for a short summary of every video (`VideoSummary` in the contracts). The server reads it without measuring any audio, so it stays quick: add a field there only if it is as cheap.
- `Library.logic.ts` turns a summary into what a card says. `stepOf` is the one open step, in the order of the path in the editor's header.
- A card asks to open its video, and the root answers by pushing the video's address. The name in the editor's header pushes `/` again. The open video stays loaded behind the library.

## The address

The open video and the selected scene are in the address: `/v/<name>?scene=<n>`, with scenes counted from 1 and scene 1 left out. `src/routes.ts` defines it as `AppRoute`.

- The `Editor` root keeps `selectedScene` and the open video in its Model, as before. A Subscription named `place`, keyed by both, sends `MovedPlace`, and that step writes the address: `Router.push` for another video (Back returns to the one before), `Router.replace` for another scene (Back does not walk through every click).
- An address from outside (a reload, a link, Back) arrives as `ChangedRoute`: another video is loaded, another scene is selected. The editor's own writes come back the same way and change nothing.
- A new piece of state goes into the address only if you would want it back after a reload or in a link. Add it to the search of `AppRoute` with a default, read it in `changedRoute`, and add it to the key of the `place` Subscription. Preferences of this machine (panel widths, zoom) stay in `Preferences`.
- Every component sets `restore: false`, or its own `restore`: the Router would otherwise save each Model into the browser's history and start from it on a reload, with a draft that is out of date.
- A test that mounts `Editor` provides `Router.memory({ routes: AppRoute, url: "/" })`. Pass your own `Router.memoryHistory(...)` to read the entries or go Back.

## Files

| File | What |
| --- | --- |
| `src/X.ts` | The component: `XProps`, `XMessage`, `XEvents` (Schemas, each with a type of the same name), `X`, its Commands. If it provides Layers, `X` is the provided one and `XNoDeps` the bare one |
| `src/X.css` | Its styles, imported by `X.ts` (`import "./X.css";`), see **CSS** |
| `src/X.logic.ts` | Pure helpers, with `X.logic.test.ts` |
| `src/X.cases.ts` | `Case.make(X, { ... })`: named states for the workbench and for Plays |
| `src/X.story.test.ts` | `Story`: messages in, Model and Commands out |
| `src/X.scene.test.ts` | `HtmlScene`: clicks and typing on the view, events out, Commands resolved by hand |
| `src/X.play.test.ts` | `HtmlPlay` on `TestHost`: real runtime, children and Layers, with fakes |
| `src/X.browser.test.ts` | Real Chromium, only for layout, pointer, focus, top layer. Uses `test/render.ts` |
| `src/domain/` | Schemas and pure functions: `Draft.ts` (`SceneData`, `DraftVideo`, `Picked`, helpers), `Editor.ts` (what several components pass around: `Note`, `Notice`, `PartView`, `MenuDo`, `Action`), `State.ts` (re-exports of the contracts), `Steps.ts`, `Tags.ts` (`VideosTag`) |
| `src/services/` | `EditorClient.ts` (the server), `Preferences.ts` (localStorage) |
| `src/queries/` | `ListVideos.ts` (`ListVideos`, `RefreshVideos`) |
| `src/ui/` | Shared view functions: `Tip`, `TipGroup`, `Kbd`, `Empty`, `Modal`; `Gallery.cases.ts` shows them all |

Import relatively, with the `.ts` extension. Never import a component module as a namespace.
Export what another file uses; knip reports the rest.

## A component, in short

```ts
const StepsProps = Schema.Struct({ steps: Schema.Array(Step), busy: Schema.Boolean });
export type StepsProps = typeof StepsProps.Type;
const StepsModel = Schema.Struct({ tip: Schema.NullOr(Schema.String) }); // only what nobody outside stores
export const StepsMessage = UiSchema.TaggedEnum({ ClickedStep: { id: StepId }, ... }); // facts, past tense
export const StepsEvents = UiSchema.TaggedEnum({ Chose: { id: StepId } });       // reports or requests

export const Steps = Html.component({ name: "Steps", props: StepsProps, model: StepsModel,
  message: StepsMessage, events: StepsEvents }).make({
  init: () => ({ tip: null }),
  update: { ClickedStep: ($, { id }) => $.emit(StepsEvents.Chose({ id })), ... },
  view: (h, model) => h.ol.attr("data-c", "Steps").class(h.props.busy && "busy").children(...),
});
```

Naming follows AGENTS.md "Naming": messages `ClickedX`, `UpdatedX`, `SucceededSaveScript`,
`FailedSaveScript`; a child's event becomes the verb plus your name for the child
(`RequestedOpenTip`); events report (`Saved`) or request (`RequestedClose`, `Chose({ id })`). No
`Set*`, `Update*`, no `Noop`.

How the usual needs are met:

- **Props a parent controls** (`open`, the selected scene): the owner stores them and the child
  asks with a request event (`RequestedOpen`, `RequestedClose`, `Picked({ value })`). Never keep a
  second copy in the Model.
- **A form edits a value it does not own**: it emits the new value (`RequestedChange({ scene })`,
  built with `setField`/`updateSceneAt` from `domain/Draft.ts`), and the owner replaces it.
- **DOM work** (measuring, `<video>`, canvas, a third-party widget): a `Mount` on the element.
- **Reacting to a prop**: nothing is dispatched on a prop change. Re-key the child, or a
  `Subscription.make(name, prop, build)` keyed on it, or pass it as a mount argument.
- **Keys on the window or the document**: `subscriptions` with `HtmlSubscription.shortcuts([...])`,
  `onDocument`, `onWindow`, gated on the Model.
- **A long-lived stream** (the server's view commands, audio): a `Subscription` while the Model
  says so. A stream for one request (the chat) is a Command with `stream: true`.
- **Lists**: `.map(...)` with `h.li.key(id)` for elements and `key: id` for child components.
- **Slots**: `slots: ["body"]` and `h.slots.body`, or a headless component when the parent draws
  all the markup. A component that places a slot cannot be a root (see `test/SceneFormHost.ts`).

## Data: the server, Commands and queries

- `EditorClient` (`services/EditorClient.ts`) is the one connection: WebSocket RPC that waits for a
  restarting server, HTTP for `uploadTake`/`uploadMedia`, `chat`/`watchView` as `Stream`s. Drafts are
  checked against `Video` before `saveScript`/`buildProgram`. Every failure is one `EditorError`
  whose `message` can be shown as it is (a dropped socket reads as `CONNECTION_LOST`); interrupts
  stay interrupts, so `switch` works.
- Components never call it. A Command lives in the file of the component that runs it (the
  root's are in `Editor.commands.ts`), and its body answers with that component's message:

```ts
export class SaveScript extends Command.Service<SaveScript>()("editor/SaveScript", {
  args: { name: Schema.String, draft: DraftVideo },
  success: EditorMessage,
  mode: "queue",
}) {
  static readonly layer = this.toLayer(Effect.gen(function* () {
    const client = yield* EditorClient;
    return ({ name, draft }) => client.saveScript(name, draft).pipe(Effect.match({
      onSuccess: ({ problems, state }) => EditorMessage.SucceededSaveScript({ problems, state }),
      onFailure: ({ message }) => EditorMessage.FailedSaveScript({ message }),
    }));
  }));
}
```

- `mode: "switch"` lets a new run stop the old one, `mode: "queue"` keeps saves in order, and
  `$.run(Command.interrupt(X))` stops one. No counters or flags against a late answer.
- Reads are a `Query.Service` in `queries` (`videos: { query: ListVideos, args: () => ({}) }`), and
  `$.run(RefreshVideos.make())` reads again.
- A Command that changes the library lists `invalidates: () => [VideosTag]`. Only a
  `Command.Service` invalidates; `Command.make` never does.
- The root provides `EditorClient.layerBrowser`, `Preferences.layerBrowser` and
  `Media.layerBrowser` once (`Editor.ts`), so every component below shares one socket, one store
  and one speaker. A child that runs a Command names the same Layer values in its own provides.
- `File`/`Blob` in a message or Command args: `Schema.instanceOf(File)`, never in a Model.

## Preferences

`services/Preferences.ts`: `Preferences` (a key/value service over localStorage that never throws;
`layerBrowser`, `layerMemory(seed)`), `Preference` (every stored key with its codec and fallback:
`tab`, `sceneListWidth`, `inspectorWidth`, `timelineHeight`, `zoom`, `itemsOpen`, `teleprompterSize`, `mic`,
`chatModel`, `lastVideo`, `tourSeen`, `chatLevel(video)`, `draftPhase(video)`), and the silent
`WritePreference` Command.

1. `main.ts` runs `readInitialPreferences` once and passes the result to the root as
   `initialPreferences` (Schema `InitialPreferences`).
2. Each component gets its value as an `initial*` prop and copies it in `init`. After that its
   Model owns it.
3. On a change: `$.evolve({ zoom }).run(writePreference(Preference.zoom, zoom))`.

The chat keeps each video's conversation in `sessionStorage` through its own `Conversations`
service in `Chat.ts`, with `layerBrowser` and `layerMemory`.

## Shared view functions (`src/ui/`)

- **Tip** wraps the kit `Tooltip`, which is controlled: the caller keeps `tip: Schema.NullOr(Schema.String)`
  in its Model, two messages (`RequestedOpenTip({ key })` sets it, `RequestedCloseTip({ key })` runs
  `closeTip(tip, key)`), and passes `open: model.tip === key`. The trigger must be a `button` or `a`
  builder and stays the caller's (its click is the caller's message). Delay 400 ms, below the
  trigger, keys always shown, `describes: true` when the text adds to the button's own name (it
  then has `role="tooltip"`). `TipGroup(h, content)` (kit `TooltipProvider`, 300 ms) wraps the
  root's view once. Tip wraps trigger and card in `<span class="ui-tip-anchor" style="display: contents">`:
  layout is unchanged, but `li > button` in the caller's CSS no longer matches.
- **Kbd**: `Kbd(h, "meta")`, the platform glyph (⌘ / Ctrl), in capitals.
- **Empty**: `Empty(h, { title?, description?: string | children, actions?: [buttons], size?: "small" })`.
- **Modal** wraps the kit `Dialog` (not a native `h.dialog.modal(open)`): the editor shows toasts
  while dialogs are open, and a native modal makes everything outside it inert; the kit dialog
  leaves the toasts usable and still traps focus, gives focus back, locks scroll and reports Escape
  and a press outside as `onRequestedClose`. The caller owns `open`. Initial focus: put
  `.attr("autofocus", "")` on the field. Size the panel with `panelClass` from your own CSS (the
  panel is inside your markup, so your `@scope` reaches it). `header: false` when the content
  draws its own heading, `place: "top"` and `backdrop: "dim"` for the palette.

View functions take `h: Html.H<M>` and are generic in `M`; their CSS is global with `ui-` classes.
Children options are typed `C extends View.Children<M>` (never annotate as `View.Children<M>`).
A function that wraps content takes `View.Content<M, R>` and keeps its `R`, so the requirements
reach the caller.

## CSS

Every component root carries `data-c="Name"`, and `Name.css` is one block:

```css
@scope ([data-c="Name"]) to (:scope [data-c] > *) {
  :scope { display: flex; }        /* the root itself */
  li + li::before { ... }          /* bare selectors are fine */
  :scope.busy .detail { ... }      /* a class on the root */
  > [data-c="Timeline"] { grid-area: dock; }   /* placing a child's root */
  @media (max-width: 1180px) { ... }
}
@keyframes name-pulse { ... }     /* keyframe names are document-wide: prefix them */
```

Checked in Chromium by `src/ui/cssScope.browser.test.ts`: rules reach the component's own
elements and a child component's root, and nothing inside the child; a component nested deeper is
styled from its own root again. The boundary must be `to (:scope [data-c] > *)`:
`to ([data-c]:not(:scope) > *)` matches the root of every nested component and switches its whole
stylesheet off. A child's own `:scope` rule wins over the parent's for the same property (nearer
scope), so a parent sets only what the child's root does not: margin, grid/flex placement, width.
A parent cannot put a class on a child component; it targets the child's root marker instead.
Keep bare element selectors from matching a child's root (`article { }` would hit
`<article data-c="Child">`). Global tokens, the resets and `.btn`, `kbd`, `.meta` stay in
`style.css`.

## Tests

- Story, Scene and Play tests run in the `unit` project (Node, no DOM) with `it.effect` from
  `@effect/vitest`. `Steps.scene.test.ts` is the Scene example; `queries/ListVideos.play.test.ts`
  and `Editor.play.test.ts` are Play examples with `EditorClient.layerTest({ getVideo: ... })`,
  `Preferences.layerMemory()`, the real Commands, and `X.toLayer(() => ...)` to fake one
  Command or query on its own (`BuildProgram.toLayer` in `Monitor.browser.test.ts`). Build fakes per test:
  `it.layer(layers.pipe(Layer.provideMerge(TestHost.layer())), { buildPerTest: true })`.
- A child kit component in a Scene: `s.childEmit(Tooltip, "record", TooltipEvents.RequestedOpen())`.
- Browser: `await using screen = await render(Steps, { props, layer })` from `test/render.ts`;
  `screen.emitted`, `screen.model()`, `screen.rerender(props)`, `screen.unmount()`. A part of the
  root, like the New video dialog, is tested by rendering the root with fake Layers
  (`NewVideo.browser.test.ts`). Mounting with `BrowserHost` in a browser test is a lint error.
- Tests never sleep, poll or read the clock; lint rejects those. On the test clock, move time with
  `TestClock.adjust`.
- No `@vitest-environment happy-dom` (lint), so AGENTS.md's `ssr` test is not available here.

## Checking your work

From `apps/web`: `pnpm exec vp test run --project unit src/X*` and `--project browser`,
`pnpm typecheck`. From the root: `pnpm exec vp fmt <your files>`, `pnpm lint`, `pnpm knip`,
`pnpm typecheck`, `pnpm test`, or all of them as `pnpm check`. `pnpm scenarios` drives the real
app in a browser.

Workbench: `SKETCHCAST_WEB_PORT=4199 pnpm exec vp dev` in `apps/web`, then
`http://localhost:4199/__workbench/Steps/recording`. Write a case per state worth looking at;
a case with `model:` starts there, `messages:` replays. Screenshot with `agent-browser`. Every
`*.cases.ts` file is an entry for knip, so what only a case uses is not reported.

## Gotchas

- `Query.Service` requires `staleTime`.
- `.attrs({ rows: 5 })` is a type error: attribute values are strings. `.attr(name, undefined)` removes one.
- A headless component's `view` closure returns one node: wrap with a `display: contents` element.
- `exactOptionalPropertyTypes`: pass an optional option with `...(x === undefined ? {} : { key: x })`.
- The kit's `<dialog>` portal is an empty 0x0 box: `toBeVisible()` on `role("dialog")` fails; assert
  on its content.
- agent-browser pages report `document.hidden`, so `requestAnimationFrame` stalls and a kit Dialog
  stays at opacity 0 for a while: a modal screenshot can be blank. Wait, or trust the browser test.
- A closed popover is hidden from role queries but not from `Locator.text`.
- The first browser test run after a new import can fail with "Vite unexpectedly reloaded a test"
  (dependency optimisation). Run it again.
- Lint: block comments of at most 4 lines, no divider comments, no em dashes in copy. Raw RPC
  imports are allowed only in `src/services/`.
- `Effect.fn("Service.method")` for service methods; no `async` in components; repo formatting has
  semicolons (the AGENTS.md examples do not).
- While the dev server runs, the DevTools plugin puts its inspector button in the bottom-right
  corner and starts a DevTools server on `127.0.0.1:4774` (it only warns when taken).

## Debug the editor with MCP

Run `pnpm editor`, open the editor in a browser, then start or reload your coding agent.
The repository configures the `effect-ui` MCP server for Codex and clients that read
`.mcp.json`. For other clients, use Streamable HTTP at `http://127.0.0.1:4774/mcp`.

Reproduce the issue in the editor and ask the agent to use `list_sessions`, then
`list_entries`, `diff_state`, and `get_chain` to trace the message and its commands.
Dispatch is off by default.

## If you think in Vue

| Vue | Here |
| --- | --- |
| `defineProps` / `defineEmits` | `props` and `events` Schemas; `h.props` in `view`, `$.props` and `$.emit(...)` in `update`. The parent maps every event in `onEmit` |
| `v-model:open` | A controlled prop and a request event |
| `defineExpose` and a method call | A controlled prop, or the state moves to the owner's Model |
| `ref` + `onMounted` DOM work | A `Mount` |
| `watch` | A `Subscription` keyed on the value, or a re-keyed child |
| `<style scoped>` | `X.css` with `@scope` |
| `localStorage` in a component | An `initial*` prop and `WritePreference` |
