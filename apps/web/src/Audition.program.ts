import { defineProgram, interrupt, type Step } from "./program/program";
import type { LineState } from "./types";

// Listening to the voice outside the monitor: a whole part, sentence after sentence, or one
// version of the selected sentence. Only one of them plays at a time.
export type AuditionModel =
  | { readonly _tag: "Silent" }
  | { readonly _tag: "Part"; readonly part: number; readonly position: number }
  | { readonly _tag: "Take"; readonly source: "ai" | "recorded" };

export type AuditionMessage =
  | { readonly _tag: "ClickedListen"; readonly part: number }
  | {
      readonly _tag: "ClickedAudition";
      readonly line: number;
      readonly source: "ai" | "recorded";
    }
  | { readonly _tag: "EndedClip" }
  | { readonly _tag: "StartedRecording" };

// Plays the voice of one sentence: the one the video uses, or the named version of it.
export interface PlayClip {
  readonly _tag: "PlayClip";
  readonly line: number;
  readonly source?: "ai" | "recorded";
}

export interface AuditionProps {
  readonly parts: ReadonlyArray<{
    readonly lines: ReadonlyArray<Pick<LineState, "index" | "source">>;
  }>;
}

const SILENT: AuditionModel = { _tag: "Silent" };
const silence: Step<AuditionModel, PlayClip> = [SILENT, interrupt("PlayClip")];

// A part stops at its end, and at the first sentence that has no voice yet.
const playFrom = (
  { parts }: AuditionProps,
  part: number,
  position: number,
): Step<AuditionModel, PlayClip> => {
  const line = parts[part]?.lines[position];
  if (!line || line.source === "none") return silence;
  return [
    { _tag: "Part", part, position },
    { _tag: "PlayClip", line: line.index },
  ];
};

export const Audition = defineProgram<AuditionModel, AuditionMessage, PlayClip, AuditionProps>({
  init: () => SILENT,
  latestOnly: ["PlayClip"],
  update: (model, message, props) => {
    switch (message._tag) {
      case "ClickedListen":
        return model._tag === "Part" && model.part === message.part
          ? silence
          : playFrom(props, message.part, 0);
      case "ClickedAudition":
        return model._tag === "Take" && model.source === message.source
          ? silence
          : [
              { _tag: "Take", source: message.source },
              { _tag: "PlayClip", line: message.line, source: message.source },
            ];
      case "EndedClip":
        return model._tag === "Part" ? playFrom(props, model.part, model.position + 1) : [SILENT];
      case "StartedRecording":
        return silence;
    }
  },
});
