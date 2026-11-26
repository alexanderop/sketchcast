import { describe, expect, it } from "vite-plus/test";

import { story } from "../test/story";
import { launch } from "./program/program";
import {
  MIC_BLOCKED,
  MIC_LOST,
  Recording,
  type Booth,
  type RecordingCommand,
  type RecordingMessage,
  type RecordingModel,
  type RecordingProps,
} from "./Recording.program";
import type { TakeResult, VideoState } from "./types";

// `update` only passes a state on, so a stand-in with a name is enough to tell two apart.
const stateNamed = (name: string) => ({ name }) as unknown as VideoState;

// Part 0 has the sentences 0 and 1. Part 1 has sentence 2, and sentence 3 without a voice.
const props: RecordingProps = {
  start: 0,
  device: "",
  parts: [
    {
      lines: [
        { index: 0, source: "ai", say: "One two three", seconds: 2 },
        { index: 1, source: "recorded", say: "Four five six seven eight nine", seconds: 0 },
      ],
    },
    {
      lines: [
        { index: 2, source: "ai", say: "Ten", seconds: 1 },
        { index: 3, source: "none", say: "Eleven", seconds: 1 },
      ],
    },
  ],
};

const openMic: RecordingCommand = { _tag: "OpenMic", device: "" };
const holdMic: RecordingCommand = { _tag: "HoldMic" };
const resumeAudio: RecordingCommand = { _tag: "ResumeAudio" };
const countTick: RecordingCommand = { _tag: "Tick", ms: 650 };
const clockTick: RecordingCommand = { _tag: "Tick", ms: 100 };
const recordPart0: RecordingCommand = { _tag: "Record", expected: [2, 6 / 2.7] };
const stopRecorder: RecordingCommand = { _tag: "StopRecorder" };
const upload = (part: number): RecordingCommand => ({ _tag: "Upload", part });
const playLine = (line: number): RecordingCommand => ({ _tag: "PlayLine", line });
const close: RecordingCommand = { _tag: "Close" };

const microphones = [{ id: "usb", label: "USB microphone" }];
const opened: RecordingMessage = { _tag: "OpenedMic", devices: microphones };
const space: RecordingMessage = { _tag: "PressedSpace" };
const ticked = (seconds: number): RecordingMessage => ({ _tag: "Ticked", seconds });
const results: ReadonlyArray<TakeResult> = [
  { say: "One two three", found: true, seconds: 1.8 },
  { say: "Four five six seven eight nine", found: false },
];
const CUT_STATE = stateNamed("after the take");

const base: RecordingModel = {
  part: 0,
  mic: { _tag: "Open" },
  devices: microphones,
  booth: { _tag: "Ready" },
  playback: { _tag: "Silent" },
};
const inBooth = (booth: Booth, model: Partial<RecordingModel> = {}): RecordingModel => ({
  ...base,
  ...model,
  booth,
});
const review = inBooth({ _tag: "Review", results });

describe("opening the microphone", () => {
  it("asks for it when the booth opens and holds it once the browser answers", () => {
    const booth = story(Recording, props);
    expect(booth.model.mic).toEqual({ _tag: "Asking", thenRecord: false });

    booth.send({ _tag: "Mounted" });
    expect(booth.pending).toEqual([openMic]);

    booth.resolve(openMic, opened);
    expect(booth.model).toEqual(base);
    expect(booth.pending).toEqual([holdMic]);
  });

  it("starts at the part it was opened on", () => {
    expect(story(Recording, { ...props, start: 1 }).model.part).toBe(1);
  });

  it("says so when the browser has no microphone or blocks it", () => {
    const booth = story(Recording, props).send({ _tag: "Mounted" }).resolve(openMic, {
      _tag: "FailedMic",
    });
    expect(booth.model.mic).toEqual({ _tag: "Missing" });
    expect(booth.model.booth).toEqual({ _tag: "Failed", message: MIC_BLOCKED });
    expect(booth.pending).toEqual([]);
  });

  it("asks again on Space after a failure, clears the message and counts in", () => {
    const booth = story(Recording, props)
      .given(inBooth({ _tag: "Failed", message: MIC_BLOCKED }, { mic: { _tag: "Missing" } }))
      .send(space);
    expect(booth.model.mic).toEqual({ _tag: "Asking", thenRecord: true });
    expect(booth.pending).toEqual([openMic]);

    booth.resolve(openMic, opened);
    expect(booth.model.booth).toEqual({ _tag: "CountingDown", count: 3 });
    expect(booth.pending).toEqual([holdMic, resumeAudio, countTick]);
  });

  it("starts the take once the first answer arrives when Space comes too early", () => {
    const booth = story(Recording, props).send({ _tag: "Mounted" }).send(space);
    expect(booth.model.booth).toEqual({ _tag: "Ready" });
    expect(booth.pending).toEqual([openMic]);

    booth.resolve(openMic, opened);
    expect(booth.model.booth).toEqual({ _tag: "CountingDown", count: 3 });
  });

  it("releases the old microphone and opens the one you pick", () => {
    const booth = story(Recording, { ...props, device: "usb" })
      .given(base)
      .send({ _tag: "PickedMicrophone" });
    expect(booth.model.mic).toEqual({ _tag: "Asking", thenRecord: false });
    expect(booth.pending).toEqual([{ _tag: "OpenMic", device: "usb" }]);
  });

  it("interrupts the held microphone when another one is picked", () => {
    const booth = story(Recording, props)
      .send({ _tag: "Mounted" })
      .resolve(openMic, opened)
      .send({ _tag: "PickedMicrophone" });
    expect(booth.interrupted).toEqual([holdMic]);
  });

  it("keeps the result on screen while a new microphone opens", () => {
    const booth = story(Recording, props)
      .given(review)
      .send({ _tag: "PickedMicrophone" })
      .resolve(openMic, opened);
    expect(booth.model.booth).toEqual(review.booth);
  });

  it("ignores a pick while a take runs", () => {
    const booth = story(Recording, props)
      .given(inBooth({ _tag: "Recording", elapsed: 1 }))
      .send({ _tag: "PickedMicrophone" });
    expect(booth.pending).toEqual([]);
  });
});

describe("counting in", () => {
  it("counts 3, 2, 1 and then records with the draft's length of each sentence", () => {
    const booth = story(Recording, props).given(base).send(space).resolve(resumeAudio);
    expect(booth.model.booth).toEqual({ _tag: "CountingDown", count: 3 });

    booth.resolve(countTick, ticked(0.65));
    expect(booth.model.booth).toEqual({ _tag: "CountingDown", count: 2 });

    booth.resolve(countTick, ticked(0.65));
    expect(booth.model.booth).toEqual({ _tag: "CountingDown", count: 1 });

    booth.resolve(countTick, ticked(0.65));
    expect(booth.model.booth).toEqual({ _tag: "Recording", elapsed: 0 });
    expect(booth.pending).toEqual([recordPart0, clockTick]);
  });

  it("stops the voice that plays before it counts in", () => {
    const booth = story(Recording, props).given(base).send({ _tag: "ClickedHearPart" }).send(space);
    expect(booth.model.playback).toEqual({ _tag: "Silent" });
    expect(booth.interrupted).toEqual([playLine(0)]);
  });

  it("cannot be closed, moved or started again", () => {
    const counting = inBooth({ _tag: "CountingDown", count: 2 });
    for (const message of [
      { _tag: "ClickedClose" },
      { _tag: "ClickedPart", part: 1 },
      space,
      { _tag: "ClickedPlayPart" },
    ] as const) {
      const booth = story(Recording, props).given(counting).send(message);
      expect(booth.model).toEqual(counting);
      expect(booth.pending).toEqual([]);
    }
  });
});

describe("recording", () => {
  const recording = inBooth({ _tag: "Recording", elapsed: 0 });

  it("counts the seconds that passed", () => {
    const booth = story(Recording, props).given(recording).send(ticked(0.1)).send(ticked(0.25));
    expect(booth.model.booth).toEqual({ _tag: "Recording", elapsed: 0.35 });
    expect(booth.pending).toEqual([clockTick]);
  });

  it("stops on Space, then uploads the take for the part", () => {
    const booth = story(Recording, props).given(recording).send(space);
    expect(booth.model.booth).toEqual({ _tag: "Cutting" });
    expect(booth.pending).toEqual([stopRecorder]);
    expect(booth.interrupted).toEqual([]);

    booth.resolve(stopRecorder).send({ _tag: "Recorded" });
    expect(booth.pending).toEqual([upload(0)]);
  });

  it("stops the clock when the take stops", () => {
    const booth = story(Recording, props).given(base).send(space).resolve(resumeAudio);
    booth.resolve(countTick, ticked(0.65)).resolve(countTick, ticked(0.65));
    booth.resolve(countTick, ticked(0.65)).send(space);
    expect(booth.interrupted).toEqual([clockTick]);
    expect(booth.pending).toEqual([recordPart0, stopRecorder]);
  });

  it("cannot be closed or moved to another part", () => {
    for (const message of [{ _tag: "ClickedClose" }, { _tag: "ClickedPart", part: 1 }] as const) {
      const booth = story(Recording, props).given(recording).send(message);
      expect(booth.model).toEqual(recording);
      expect(booth.pending).toEqual([]);
    }
  });

  it("says so and lets go of the microphone when the recorder cannot start", () => {
    const booth = story(Recording, props)
      .send({ _tag: "Mounted" })
      .resolve(openMic, opened)
      .send(space);
    booth.resolve(countTick, ticked(0.65)).resolve(countTick, ticked(0.65));
    booth.resolve(countTick, ticked(0.65)).resolve(recordPart0, { _tag: "FailedRecorder" });
    expect(booth.model.booth).toEqual({ _tag: "Failed", message: MIC_LOST });
    expect(booth.model.mic).toEqual({ _tag: "Missing" });
    expect(booth.interrupted).toEqual([clockTick, holdMic]);
  });
});

describe("cutting the take", () => {
  const cutting = inBooth({ _tag: "Cutting" });

  it("shows the result per sentence and hands the new state on", () => {
    const booth = story(Recording, props)
      .given(cutting)
      .send({ _tag: "Cut", results, state: CUT_STATE });
    expect(booth.model.booth).toEqual({ _tag: "Review", results });
    expect(booth.pending).toEqual([{ _tag: "Announce", state: CUT_STATE }]);
  });

  it("shows why when the upload fails, and records again on Space", () => {
    const booth = story(Recording, props)
      .given(cutting)
      .send({ _tag: "FailedUpload", message: "The server is gone" });
    expect(booth.model.booth).toEqual({ _tag: "Failed", message: "The server is gone" });

    booth.send(space);
    expect(booth.model.booth).toEqual({ _tag: "CountingDown", count: 3 });
  });

  it("ignores an answer that arrives after it stopped waiting", () => {
    const booth = story(Recording, props)
      .given(base)
      .send({ _tag: "Cut", results, state: CUT_STATE })
      .send({ _tag: "FailedUpload", message: "late" })
      .send({ _tag: "Recorded" });
    expect(booth.model).toEqual(base);
    expect(booth.pending).toEqual([]);
  });
});

describe("after a take", () => {
  it("records the part again and forgets the old result", () => {
    const booth = story(Recording, props).given(review).send({ _tag: "ClickedRecord" });
    expect(booth.model.booth).toEqual({ _tag: "CountingDown", count: 3 });
    expect(booth.pending).toEqual([resumeAudio, countTick]);
  });

  it("stops a sentence that plays when the take is recorded again", () => {
    const booth = story(Recording, props)
      .given(review)
      .send({ _tag: "ClickedSentence", position: 0 })
      .send({ _tag: "ClickedRecord" });
    expect(booth.interrupted).toEqual([playLine(0)]);
  });

  it("discards the take and returns to the start", () => {
    const booth = story(Recording, props).given(review).send({ _tag: "ClickedDiscard" });
    expect(booth.pending).toEqual([{ _tag: "Undo", part: 0 }]);

    const undone = stateNamed("before the take");
    booth.resolve({ _tag: "Undo", part: 0 }, { _tag: "Undone", state: undone });
    expect(booth.model.booth).toEqual({ _tag: "Ready" });
    expect(booth.pending).toEqual([{ _tag: "Announce", state: undone }]);
  });

  it("shows why when discarding fails", () => {
    const booth = story(Recording, props)
      .given(review)
      .send({ _tag: "ClickedDiscard" })
      .resolve({ _tag: "Undo", part: 0 }, { _tag: "FailedUndo", message: "No take to undo" });
    expect(booth.model.booth).toEqual({ _tag: "Failed", message: "No take to undo" });
  });

  it("keeps the take and moves to the next part", () => {
    const booth = story(Recording, props).given(review).send({ _tag: "ClickedKeep" });
    expect(booth.model).toEqual({ ...base, part: 1 });
  });

  it("keeps the take and closes after the last part", () => {
    const booth = story(Recording, props)
      .given({ ...review, part: 1 })
      .send({ _tag: "ClickedKeep" });
    expect(booth.pending).toEqual([close]);
  });

  it("keeps and discards only from the result", () => {
    for (const message of [{ _tag: "ClickedKeep" }, { _tag: "ClickedDiscard" }] as const) {
      expect(story(Recording, props).given(base).send(message).pending).toEqual([]);
    }
  });
});

describe("moving and closing", () => {
  it("moves to another part and starts it fresh", () => {
    const booth = story(Recording, props).given(review).send({ _tag: "ClickedPart", part: 1 });
    expect(booth.model).toEqual({ ...base, part: 1 });
  });

  it("stays put past the first or the last part", () => {
    for (const part of [-1, 2]) {
      const booth = story(Recording, props).given(review).send({ _tag: "ClickedPart", part });
      expect(booth.model).toEqual(review);
    }
  });

  it("closes while it waits for you, also after a failure", () => {
    for (const booth of [base, review, inBooth({ _tag: "Failed", message: MIC_BLOCKED })]) {
      expect(story(Recording, props).given(booth).send({ _tag: "ClickedClose" }).pending).toEqual([
        close,
      ]);
    }
  });
});

describe("listening", () => {
  it("plays the part sentence after sentence and stops at the end", () => {
    const booth = story(Recording, props).given(base).send({ _tag: "ClickedHearPart" });
    expect(booth.model.playback).toEqual({ _tag: "Playing", position: 0, through: true });

    booth.resolve(playLine(0), { _tag: "EndedLine" });
    expect(booth.model.playback).toEqual({ _tag: "Playing", position: 1, through: true });

    booth.resolve(playLine(1), { _tag: "EndedLine" });
    expect(booth.model.playback).toEqual({ _tag: "Silent" });
    expect(booth.pending).toEqual([]);
  });

  it("stops at the first sentence without a voice", () => {
    const booth = story(Recording, props)
      .given({ ...base, part: 1 })
      .send({ _tag: "ClickedPlayPart" })
      .resolve(playLine(2), { _tag: "EndedLine" });
    expect(booth.model.playback).toEqual({ _tag: "Silent" });
    expect(booth.pending).toEqual([]);
  });

  it("stops the part on a second click, and starts it over on L", () => {
    const booth = story(Recording, props).given(base).send({ _tag: "ClickedHearPart" });
    booth.send({ _tag: "ClickedHearPart" });
    expect(booth.model.playback).toEqual({ _tag: "Silent" });
    expect(booth.interrupted).toEqual([playLine(0)]);

    booth.send({ _tag: "ClickedPlayPart" }).resolve(playLine(0), { _tag: "EndedLine" });
    booth.send({ _tag: "ClickedPlayPart" });
    expect(booth.model.playback).toEqual({ _tag: "Playing", position: 0, through: true });
    expect(booth.interrupted).toEqual([playLine(0), playLine(1)]);
  });

  it("plays one sentence of the take and stops it on a second click", () => {
    const booth = story(Recording, props)
      .given(review)
      .send({ _tag: "ClickedSentence", position: 1 });
    expect(booth.model.playback).toEqual({ _tag: "Playing", position: 1, through: false });
    expect(booth.pending).toEqual([playLine(1)]);

    booth.send({ _tag: "ClickedSentence", position: 1 });
    expect(booth.model.playback).toEqual({ _tag: "Silent" });
  });

  it("falls silent after one sentence", () => {
    const booth = story(Recording, props)
      .given(review)
      .send({ _tag: "ClickedSentence", position: 0 })
      .resolve(playLine(0), { _tag: "EndedLine" });
    expect(booth.model.playback).toEqual({ _tag: "Silent" });
    expect(booth.pending).toEqual([]);
  });

  it("stops the voice when you move to another part or discard", () => {
    for (const message of [{ _tag: "ClickedPart", part: 1 }, { _tag: "ClickedDiscard" }] as const) {
      const booth = story(Recording, props)
        .given(review)
        .send({ _tag: "ClickedHearPart" })
        .send(message);
      expect(booth.model.playback).toEqual({ _tag: "Silent" });
      expect(booth.interrupted).toEqual([playLine(0)]);
    }
  });
});

describe("when the booth goes away", () => {
  // What `useProgram` does on unmount: every run that is still going is aborted.
  const launchBooth = () => {
    const aborted = new Set<string>();
    const uploads: number[] = [];
    const untilAborted = (tag: string) => (_command: unknown, signal: AbortSignal) =>
      new Promise<undefined>((resolve) =>
        signal.addEventListener("abort", () => {
          aborted.add(tag);
          resolve(undefined);
        }),
      );
    const none = () => Promise.resolve(undefined);
    const runtime = launch(Recording, {
      props: () => props,
      runners: {
        OpenMic: untilAborted("OpenMic"),
        HoldMic: untilAborted("HoldMic"),
        ResumeAudio: none,
        Tick: untilAborted("Tick"),
        Record: untilAborted("Record"),
        StopRecorder: none,
        Upload: ({ part }) => {
          uploads.push(part);
          return none();
        },
        Undo: none,
        Announce: none,
        PlayLine: untilAborted("PlayLine"),
        Close: none,
      },
    });
    runtime.send(opened);
    runtime.send(space);
    return { runtime, aborted, uploads };
  };

  it("releases the microphone and stops counting when closed during the count-in", async () => {
    const { runtime, aborted } = launchBooth();
    expect(runtime.model().booth).toEqual({ _tag: "CountingDown", count: 3 });

    aborted.clear();
    runtime.stop();
    await runtime.idle();
    expect([...aborted].sort()).toEqual(["HoldMic", "Tick"]);
  });

  it("drops the take and uploads nothing when closed while recording", async () => {
    const { runtime, aborted, uploads } = launchBooth();
    runtime.send(ticked(0.65));
    runtime.send(ticked(0.65));
    runtime.send(ticked(0.65));
    expect(runtime.model().booth).toEqual({ _tag: "Recording", elapsed: 0 });

    aborted.clear();
    runtime.stop();
    await runtime.idle();
    expect([...aborted].sort()).toEqual(["HoldMic", "Record", "Tick"]);
    expect(uploads).toEqual([]);
  });
});
