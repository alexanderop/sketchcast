import { describe, expect, it } from "vite-plus/test";

import { story } from "../test/story";
import {
  cameraBlocked,
  Filming,
  recorderFailed,
  type FilmingCommand,
  type FilmingMessage,
  type FilmingModel,
} from "./Filming.program";
import { launch } from "./program/program";

const openCamera: FilmingCommand = { _tag: "OpenCamera" };
const holdCamera: FilmingCommand = { _tag: "HoldCamera" };
const record: FilmingCommand = { _tag: "Record" };
const stopRecorder: FilmingCommand = { _tag: "StopRecorder" };
const tick: FilmingCommand = { _tag: "Tick", ms: 1000 };
const handOver: FilmingCommand = { _tag: "HandOver" };

const ticked = (seconds: number): FilmingMessage => ({ _tag: "Ticked", seconds });
const ready: FilmingModel = { _tag: "Ready" };
const recording = (elapsed: number): FilmingModel => ({ _tag: "Recording", elapsed });

describe("opening the camera", () => {
  it("asks for the camera when it opens and shows the preview once the browser answers", () => {
    const camera = story(Filming, undefined);
    expect(camera.model).toEqual({ _tag: "Asking" });

    camera.send({ _tag: "Mounted" });
    expect(camera.pending).toEqual([openCamera]);

    camera.resolve(openCamera, { _tag: "OpenedCamera" });
    expect(camera.model).toEqual(ready);
    expect(camera.pending).toEqual([holdCamera]);
  });

  it("says so when the browser has no camera or blocks it", () => {
    const camera = story(Filming, undefined)
      .send({ _tag: "Mounted" })
      .resolve(openCamera, { _tag: "FailedCamera", reason: "NotFoundError" });
    expect(camera.model).toEqual({ _tag: "Failed", message: cameraBlocked("NotFoundError") });
    expect(camera.pending).toEqual([]);
  });

  it("names the browser's reason in the message", () => {
    expect(cameraBlocked("NotAllowedError")).toContain("(NotAllowedError)");
  });

  it("cannot start filming before the camera is open or after it failed", () => {
    const failed: FilmingModel = { _tag: "Failed", message: cameraBlocked("NotFoundError") };
    for (const model of [{ _tag: "Asking" } as const, failed]) {
      const camera = story(Filming, undefined).given(model).send({ _tag: "ClickedStart" });
      expect(camera.model).toEqual(model);
      expect(camera.pending).toEqual([]);
    }
  });

  it("ignores an answer that arrives after it stopped asking", () => {
    for (const message of [
      { _tag: "OpenedCamera" },
      { _tag: "FailedCamera", reason: "NotAllowedError" },
    ] as const) {
      const camera = story(Filming, undefined).given(recording(3)).send(message);
      expect(camera.model).toEqual(recording(3));
      expect(camera.pending).toEqual([]);
    }
  });
});

describe("filming", () => {
  it("starts the recorder and the clock", () => {
    const camera = story(Filming, undefined).given(ready).send({ _tag: "ClickedStart" });
    expect(camera.model).toEqual(recording(0));
    expect(camera.pending).toEqual([record, tick]);
  });

  it("counts the seconds that really passed", () => {
    const camera = story(Filming, undefined).given(ready).send({ _tag: "ClickedStart" });
    camera.resolve(tick, ticked(1.25)).resolve(tick, ticked(1.5));
    expect(camera.model).toEqual(recording(2.75));
    expect(camera.pending).toEqual([record, tick]);
  });

  it("ignores a tick that arrives after it stopped", () => {
    const camera = story(Filming, undefined).given(ready).send(ticked(1));
    expect(camera.model).toEqual(ready);
    expect(camera.pending).toEqual([]);
  });

  it("stops the clock and the recorder on stop, then hands the footage over", () => {
    const camera = story(Filming, undefined).given(ready).send({ _tag: "ClickedStart" });
    camera.send({ _tag: "ClickedStop" });
    expect(camera.model).toEqual(ready);
    expect(camera.interrupted).toEqual([tick]);
    expect(camera.pending).toEqual([record, stopRecorder]);

    camera.resolve(stopRecorder).resolve(record, { _tag: "Filmed" });
    expect(camera.pending).toEqual([handOver]);
  });

  it("does not hand over footage that arrives once a new take has started", () => {
    const camera = story(Filming, undefined).given(recording(1)).send({ _tag: "Filmed" });
    expect(camera.model).toEqual(recording(1));
    expect(camera.pending).toEqual([]);
  });

  it("says so and lets go of the camera when the recorder cannot start", () => {
    const camera = story(Filming, undefined)
      .send({ _tag: "Mounted" })
      .resolve(openCamera, { _tag: "OpenedCamera" })
      .send({ _tag: "ClickedStart" })
      .resolve(record, { _tag: "FailedRecorder", reason: "NotSupportedError" });
    expect(camera.model).toEqual({ _tag: "Failed", message: recorderFailed("NotSupportedError") });
    expect(camera.interrupted).toEqual([tick, holdCamera]);
    expect(camera.pending).toEqual([]);
  });

  it("stops only while it films", () => {
    const camera = story(Filming, undefined).given(ready).send({ _tag: "ClickedStop" });
    expect(camera.model).toEqual(ready);
    expect(camera.pending).toEqual([]);
  });
});

describe("when the camera is closed", () => {
  // What `useProgram` does on unmount: every run that is still going is aborted.
  const launchCamera = () => {
    const aborted = new Set<string>();
    const handedOver: string[] = [];
    const untilAborted = (tag: string) => (_command: unknown, signal: AbortSignal) =>
      new Promise<undefined>((resolve) =>
        signal.addEventListener("abort", () => {
          aborted.add(tag);
          resolve(undefined);
        }),
      );
    const none = () => Promise.resolve(undefined);
    const runtime = launch(Filming, {
      props: () => undefined,
      runners: {
        OpenCamera: untilAborted("OpenCamera"),
        HoldCamera: untilAborted("HoldCamera"),
        Record: untilAborted("Record"),
        StopRecorder: none,
        Tick: untilAborted("Tick"),
        HandOver: () => {
          handedOver.push("footage");
          return none();
        },
      },
    });
    runtime.send({ _tag: "OpenedCamera" });
    return { runtime, aborted, handedOver };
  };

  it("releases the camera when closed with the preview open", async () => {
    const { runtime, aborted } = launchCamera();
    expect(runtime.model()).toEqual(ready);

    runtime.stop();
    await runtime.idle();
    expect([...aborted]).toEqual(["HoldCamera"]);
  });

  it("drops the footage and releases the camera when closed while filming", async () => {
    const { runtime, aborted, handedOver } = launchCamera();
    runtime.send({ _tag: "ClickedStart" });
    expect(runtime.model()).toEqual(recording(0));

    runtime.stop();
    await runtime.idle();
    expect([...aborted].sort()).toEqual(["HoldCamera", "Record", "Tick"]);
    expect(handedOver).toEqual([]);
  });
});
