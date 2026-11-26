import { defineProgram, interrupt, type Step } from "./program/program";
import type { Picked, Program } from "./types";

// The picture in the program monitor: build it for the draft as it is now, after a pause in the
// typing, and only from the newest build. Two frames take turns: the new version loads in the
// back one while the old picture stays, then takes over at the same time and keeps playing.

type Frame = 0 | 1;

// What the page inside a frame understands.
type FrameMessage =
  | { readonly type: "pause" }
  | { readonly type: "play" }
  | { readonly type: "seek"; readonly time: number }
  | ({ readonly type: "pick" } & Picked);

export interface MonitorModel {
  // The version in the front frame. Undefined until the first one is drawn.
  readonly shown: Program | undefined;
  readonly front: Frame;
  readonly pages: readonly [string, string];
  // A newer version that loads in the back frame and takes over once it is ready.
  readonly next: Program | undefined;
  // Why the newest draft cannot be drawn. The last good picture stays.
  readonly failed: string;
  readonly playing: boolean;
}

export type MonitorMessage =
  // The first draft arrived: draw it at once.
  | { readonly _tag: "Opened" }
  // The draft changed: draw it after a pause, so typing is one build.
  | { readonly _tag: "Edited" }
  // The picture switched between the wide video and the tall Short.
  | { readonly _tag: "Reshaped" }
  | { readonly _tag: "WaitedLongEnough" }
  | { readonly _tag: "Built"; readonly program: Program }
  | { readonly _tag: "FailedBuild"; readonly message: string }
  // The page in a frame has loaded and can be shown.
  | { readonly _tag: "LoadedPage"; readonly frame: Frame }
  | { readonly _tag: "ReportedPlaying"; readonly playing: boolean };

export type MonitorCommand =
  | { readonly _tag: "Wait"; readonly ms: number }
  // Reads the draft and the shape as they are when the build starts.
  | { readonly _tag: "Build" }
  | { readonly _tag: "Post"; readonly frame: Frame; readonly message: FrameMessage }
  // Tells the editor which version is on screen now.
  | { readonly _tag: "Announce"; readonly program: Program };

export interface MonitorProps {
  // The playhead, in seconds.
  readonly time: number;
  readonly picked: Picked | undefined;
}

type MonitorStep = Step<MonitorModel, MonitorCommand>;

const build: MonitorCommand = { _tag: "Build" };
const post = (frame: Frame, message: FrameMessage): MonitorCommand => ({
  _tag: "Post",
  frame,
  message,
});

const buildNow = (model: MonitorModel): MonitorStep => [model, interrupt("Wait"), build];

// The new version takes the place of the old one, at the playhead, and plays on if it played.
const takeOver = (
  model: MonitorModel,
  shown: Program,
  frame: Frame,
  props: MonitorProps,
): MonitorStep => [
  { ...model, shown, next: undefined, front: frame },
  post(model.front, { type: "pause" }),
  { _tag: "Announce", program: shown },
  post(frame, { type: "seek", time: Math.min(shown.total, props.time) }),
  ...(props.picked ? [post(frame, { type: "pick", ...props.picked })] : []),
  ...(model.playing ? [post(frame, { type: "play" })] : []),
];

export const Monitor = defineProgram<MonitorModel, MonitorMessage, MonitorCommand, MonitorProps>({
  init: () => ({
    shown: undefined,
    front: 0,
    pages: ["", ""],
    next: undefined,
    failed: "",
    playing: false,
  }),
  latestOnly: ["Wait", "Build"],
  update: (model, message, props) => {
    switch (message._tag) {
      case "Opened":
      case "Reshaped":
        return buildNow(model);
      case "Edited":
        return [model, { _tag: "Wait", ms: 350 }];
      case "WaitedLongEnough":
        return [model, build];
      case "Built": {
        const back: Frame = model.front === 0 ? 1 : 0;
        const pages: [string, string] = [...model.pages];
        pages[back] = message.program.html;
        return [{ ...model, next: message.program, failed: "", pages }];
      }
      case "FailedBuild":
        // Half-typed input often cannot be drawn.
        return [{ ...model, failed: message.message }];
      case "LoadedPage":
        return message.frame !== model.front && model.next
          ? takeOver(model, model.next, message.frame, props)
          : [model];
      case "ReportedPlaying":
        return [{ ...model, playing: message.playing }];
    }
  },
});
