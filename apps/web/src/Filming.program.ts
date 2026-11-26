import { defineProgram, interrupt } from "./program/program";

// Filming yourself for a scene: open the camera and the microphone, show the preview, film, and
// hand the footage over when you stop.

// Asking: the browser has not answered yet. Failed stays until the camera is closed and opened again.
export type FilmingModel =
  | { readonly _tag: "Asking" }
  | { readonly _tag: "Ready" }
  | { readonly _tag: "Recording"; readonly elapsed: number }
  | { readonly _tag: "Failed"; readonly message: string };

export type FilmingMessage =
  | { readonly _tag: "Mounted" }
  | { readonly _tag: "OpenedCamera" }
  // `reason` is the name of the browser's error, such as NotAllowedError.
  | { readonly _tag: "FailedCamera"; readonly reason: string }
  | { readonly _tag: "ClickedStart" }
  | { readonly _tag: "FailedRecorder"; readonly reason: string }
  | { readonly _tag: "Ticked"; readonly seconds: number }
  | { readonly _tag: "ClickedStop" }
  | { readonly _tag: "Filmed" };

export type FilmingCommand =
  | { readonly _tag: "OpenCamera" }
  // Shows the opened camera in the preview and keeps it open until it is interrupted.
  | { readonly _tag: "HoldCamera" }
  // Films until StopRecorder, then answers Filmed.
  | { readonly _tag: "Record" }
  | { readonly _tag: "StopRecorder" }
  | { readonly _tag: "Tick"; readonly ms: number }
  | { readonly _tag: "HandOver" };

export const cameraBlocked = (reason: string) =>
  `The browser did not give access to the camera and microphone (${reason}). Allow both for this page and open this again.`;
export const recorderFailed = (reason: string) =>
  `The browser could not start filming (${reason}). Close the camera and open it again.`;

const READY: FilmingModel = { _tag: "Ready" };
const tick: FilmingCommand = { _tag: "Tick", ms: 1000 };

export const Filming = defineProgram<FilmingModel, FilmingMessage, FilmingCommand, void>({
  init: () => ({ _tag: "Asking" }),
  latestOnly: ["OpenCamera", "HoldCamera", "Tick"],
  update: (model, message) => {
    switch (message._tag) {
      case "Mounted":
        return [{ _tag: "Asking" }, { _tag: "OpenCamera" }];
      case "OpenedCamera":
        return model._tag === "Asking" ? [READY, { _tag: "HoldCamera" }] : [model];
      case "FailedCamera":
        if (model._tag !== "Asking") return [model];
        return [{ _tag: "Failed", message: cameraBlocked(message.reason) }];
      case "ClickedStart":
        if (model._tag !== "Ready") return [model];
        return [{ _tag: "Recording", elapsed: 0 }, { _tag: "Record" }, tick];
      case "FailedRecorder":
        if (model._tag !== "Recording") return [model];
        return [
          { _tag: "Failed", message: recorderFailed(message.reason) },
          interrupt("Tick"),
          interrupt("HoldCamera"),
        ];
      case "Ticked":
        if (model._tag !== "Recording") return [model];
        return [{ _tag: "Recording", elapsed: model.elapsed + message.seconds }, tick];
      case "ClickedStop":
        if (model._tag !== "Recording") return [model];
        return [READY, interrupt("Tick"), { _tag: "StopRecorder" }];
      case "Filmed":
        return model._tag === "Ready" ? [model, { _tag: "HandOver" }] : [model];
    }
  },
});
