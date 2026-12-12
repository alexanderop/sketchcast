# Making a video in Sketchcast

Use the brief, audience and subject to decide what to say and show. You choose the opening, sequence, pace, level of detail and ending. A linked video can supply background on the subject.

## The picture

Sketchcast uses a charcoal background (#13171d), light lettering (#f4f5f7), pink accents (#ff6bed) and muted grey for secondary text. Green and red can show success and failure. Nunito is the display face, JetBrains Mono carries code, and Excalifont gives sketches their handwritten look. The renderer applies the theme.

The wide frame is 1920 × 1080. Shorts use a separate 1080 × 1920 layout with space for captions. Check legibility, contrast and overlap in the formats you’re making.

## What you can build

Run `pnpm video schema` for current limits and working JSON examples. The script lives in `videos/<name>/script.json`. Its parts group scenes for recording. Narration in `say` drives timing. Multi-step scenes can keep objects on screen while the voice continues.

- Cards can display words, statements or highlighted code.
- Sketches and diagrams show relationships. Blocks arrange material in layouts. Canvas lets you position items directly. Moves can reveal, highlight, reposition or morph items.
- Shots can focus on a region of a page. Clips play recordings. Cuts can combine pictures, graphics and annotations under one spoken line.
- `pnpm video <name> capture <url> <file> --text <words>` saves a screenshot in `shots/` and measures the focus region. Use verified sources for factual claims and credit material you use.
- `pnpm video <name> reference <address>` can extract a transcript, contact sheets and measurements for research.

## Checking the result

Run `pnpm video <name> check` for validation and visual advice. Use `pnpm video <name> stills` to inspect frames in `out/stills/`. In editor chat, use the script tools for changes so the owner can undo them.

## Directing a shot

Select **Storyboard** in the workspace menu. The cards show rough layouts. You can move a shot earlier or later, add a visual direction, ask for visual ideas or approve a shot. **Edit selected shot** opens Timing. Select a beat in the timeline to see its motion inspector.

For canvas scenes, choose a layer as the camera target. Set zoom, duration and delay, then pick a spoken word or use the playhead. Whole frame pulls back. Keep previous framing removes that beat’s camera instruction. The inspector also shows layer poses and easing curves. For a recording, draw a focus region in the clip controls.

Approval protects the whole scene in editor chat. A layer lock protects the layer definition. Timing remains editable. You can still change either by hand.

## Authoring in TypeScript

Create a project with `pnpm video my-demo motion`. The [tour source](../videos/studio-tour/motion.ts) shows how the [motion helpers](../packages/core/src/motion.ts) and [director helpers](../packages/core/src/director.ts) combine. For example, this scene follows a word in the recorded narration.

```ts
import { canvas, card, say } from "../../packages/core/src/motion.ts";
import { camera, frame, row } from "../../packages/core/src/director.ts";

const items = row([
  card("request", "Request", [0, 0, 0.3, 0.16], "blue"),
  card("worker", "Worker", [0, 0, 0.3, 0.16], "accent"),
]);
const scene = {
  ...canvas(items,
    frame(say("The worker receives the request."), camera.focus("worker", 1.8, "worker")),
    frame(say("Both sides can now see the result."), camera.reset()),
  ),
  sceneId: "delivery",
};
```

- Arrange nested groups with `grid`, `column`, `row`, `stack` and `fit`. Connect technical nodes with `connect`. Use `queue` for a collection of jobs.
- `travel` moves an item along waypoints. `follow` frames each waypoint with its own sentence. `continuation` carries matching items’ final geometry into a new canvas scene.
- `refactor` animates revisions of a code sample. `tokenLine` gives individual tokens their own layers. `extract` selects a line by content. `highlight` targets a blocks scene. `codeWalk` pairs source lines with values you supply.

Run `node videos/my-demo/motion.ts` to validate and preview. Use `--apply` once for a new project. Keep the resulting `motion.base.json` alongside the source. After editing visually, use `--merge`. Keep part names, scene IDs and layer IDs stable. Conflicts leave the current script untouched and produce a preview for comparison. Resolve the conflicting field in the source or editor and retry. A successful write keeps one backup as `motion.previous.json`. Using `--apply` again replaces all edits including approvals and locks.

## Capturing and inspecting

```sh
pnpm capture-demo videos/studio-tour/actions.json videos/studio-tour/clips/theme.mp4
pnpm inspect-video studio-tour 17.9 23.8 6
```

The [example](../videos/studio-tour/actions.json) clicks a control, reloads the page and checks the result in a fresh browser. The recorder animates the pointer and zoom between settled page states. Set `mask` to an array of selectors to obscure regions. Use disposable data because the actions run against the specified page. A timing file is written next to the MP4.

Inspection takes a project name, start and end in seconds, sample count and optional `tall`. In `out/inspection`, check the frame sheet, previous comparison and JSON report. Overlap flags include intentional layering. When an export exists, the range clip and audio measurements come from that export. Render again after edits to compare the same version.

## Illustrated diagrams

Open a canvas shot in **Timing → Illustrations**. Click a drawing to insert it, then drag or resize it in the monitor. You can change its accent color like any other layer. The astronaut and agent have facial expressions. The machines have status lights. Use separate layers for different states and swap them on a word. The internal vector strokes stay together as one object.

For code, [Following a build](../videos/job-queue/motion.ts) turns two or three named stages into editable illustrations, labels, curved connections and moving envelopes. The layout and paths are calculated when you generate the script. Re-run the generator to recompute them after changing the source.

```ts
import { handoff } from "../../packages/core/src/director.ts";

const scene = handoff("Where does the job go?", [
  { id: "client", kind: "browser", label: "Browser" },
  { id: "jobs", kind: "queue", label: "Jobs", cue: "queue" },
  { id: "worker", kind: "worker", label: "Worker", cue: "worker" },
], "The browser submits a job to the queue. A worker picks it up.");
```

[The last seat](../videos/last-seat/motion.ts) shows custom composition with `art`, `note` and `relay` from [ink.ts](../packages/core/src/ink.ts). Coordinates use frame fractions. Pass the center and height to `art`. A `relay` returns the wire and envelope as `items` and their animation as `moves`. The [score](../videos/last-seat/score.mjs) can be regenerated with `node videos/last-seat/score.mjs`.
