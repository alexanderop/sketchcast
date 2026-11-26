import { describe, expect, it } from "vite-plus/test";

import { story } from "../test/story";
import { Sync, type SyncCommand, type SyncModel, type SyncProps } from "./Sync.program";
import type { Peaks, VideoState } from "./types";

const props: SyncProps = {
  name: "vapor",
  version: 3,
  unreachable: false,
  unsaved: false,
  busy: false,
  agentWorking: false,
  sceneCount: 4,
  playing: false,
};
const nothingOpen: SyncProps = { ...props, name: undefined, version: undefined };
const stateNamed = (name: string) => ({ name }) as unknown as VideoState;
const peaksOf = (part: number) => ({ part }) as unknown as Peaks;

const tick: SyncCommand = { _tag: "Tick", ms: 2000 };
const ticked = { _tag: "Ticked", seconds: 2 } as const;
const check = (name = "vapor"): SyncCommand => ({ _tag: "CheckVersion", name });
const loadChange = (name = "vapor"): SyncCommand => ({ _tag: "LoadChange", name });
const watchView = (name: string): SyncCommand => ({ _tag: "WatchView", name });
const readPeaks = (name = "vapor"): SyncCommand => ({ _tag: "ReadPeaks", name });
const idle: SyncModel = { checking: false, peaks: [] };

describe("the poll", () => {
  it("starts when the editor is mounted and asks again every two seconds", () => {
    const sync = story(Sync, props).send({ _tag: "Mounted" });
    expect(sync.pending).toEqual([tick]);

    sync.resolve(tick, ticked);
    expect(sync.pending).toEqual([tick, check()]);
    expect(sync.model.checking).toBe(true);
  });

  it("loads the script again when an agent in a terminal changed it", () => {
    const changed = stateNamed("vapor");
    const sync = story(Sync, props)
      .send({ _tag: "Mounted" })
      .resolve(tick, ticked)
      .resolve(check(), { _tag: "FoundVersion", name: "vapor", version: 4 });
    expect(sync.pending).toEqual([tick, loadChange()]);

    sync.resolve(loadChange(), { _tag: "LoadedChange", state: changed });
    expect(sync.pending).toEqual([tick, { _tag: "Adopt", state: changed }]);
    expect(sync.model.checking).toBe(false);
  });

  it("does nothing more when the version is the one shown", () => {
    const sync = story(Sync, props)
      .send({ _tag: "Mounted" })
      .resolve(tick, ticked)
      .resolve(check(), { _tag: "FoundVersion", name: "vapor", version: 3 });
    expect(sync.pending).toEqual([tick]);
    expect(sync.model.checking).toBe(false);
  });

  it("tries again on the next tick when the check failed", () => {
    const sync = story(Sync, props)
      .send({ _tag: "Mounted" })
      .resolve(tick, ticked)
      .resolve(check(), { _tag: "FailedCheck" })
      .resolve(tick, ticked);
    expect(sync.pending).toEqual([tick, check()]);
  });

  it("does not start a second check while one is going", () => {
    const sync = story(Sync, props).send({ _tag: "Mounted" }).resolve(tick, ticked);
    sync.resolve(tick, ticked);
    expect(sync.pending).toEqual([check(), tick]);
  });

  it.each([
    ["you have unsaved changes", { unsaved: true }],
    ["a job runs", { busy: true }],
    ["the agent works", { agentWorking: true }],
    ["no video is open", { name: undefined }],
  ])("skips while %s", (_, changed) => {
    const sync = story(Sync, { ...props, ...changed })
      .send({ _tag: "Mounted" })
      .resolve(tick, ticked);
    expect(sync.pending).toEqual([tick]);
  });

  it("asks for the videos again while the server is unreachable", () => {
    const sync = story(Sync, { ...nothingOpen, unreachable: true })
      .send({ _tag: "Mounted" })
      .resolve(tick, ticked);
    expect(sync.pending).toEqual([tick, { _tag: "RefreshVideos" }]);
  });

  it("drops a change that arrives for a video no longer open", () => {
    const sync = story(Sync, props)
      .given({ ...idle, checking: true })
      .withProps({ ...props, name: "other" })
      .send({ _tag: "LoadedChange", state: stateNamed("vapor") });
    expect(sync.pending).toEqual([]);
    expect(sync.model.checking).toBe(false);
  });
});

describe("opening a video", () => {
  it("opens the one that was open last time once the list arrives", () => {
    const names = ["intro", "vapor"];
    const sync = story(Sync, nothingOpen).send({ _tag: "ListedVideos", names });
    expect(sync.pending).toEqual([{ _tag: "RecallVideo", names }]);

    sync.resolve(
      { _tag: "RecallVideo", names },
      { _tag: "RecalledVideo", names, remembered: "vapor" },
    );
    expect(sync.pending).toEqual([{ _tag: "OpenVideo", name: "vapor" }]);
  });

  it("opens the first video when the remembered one is gone", () => {
    const names = ["intro"];
    const sync = story(Sync, nothingOpen)
      .send({ _tag: "ListedVideos", names })
      .resolve(
        { _tag: "RecallVideo", names },
        { _tag: "RecalledVideo", names, remembered: "gone" },
      );
    expect(sync.pending).toEqual([{ _tag: "OpenVideo", name: "intro" }]);
  });

  it("opens nothing while the list is empty", () => {
    const sync = story(Sync, nothingOpen).send({ _tag: "ListedVideos", names: [] });
    sync.resolve(
      { _tag: "RecallVideo", names: [] },
      { _tag: "RecalledVideo", names: [], remembered: null },
    );
    expect(sync.pending).toEqual([]);
  });

  it.each([
    ["a video is open", props],
    ["a job runs", { ...nothingOpen, busy: true }],
  ])("leaves the open video alone when the list changes and %s", (_, given) => {
    const sync = story(Sync, given).send({ _tag: "ListedVideos", names: ["intro"] });
    expect(sync.pending).toEqual([]);
  });

  it("remembers the video and watches what the agent shows in it", () => {
    const sync = story(Sync, props).send({ _tag: "OpenedVideo", name: "vapor" });
    expect(sync.pending).toEqual([{ _tag: "Remember", name: "vapor" }, watchView("vapor")]);
  });

  it("replaces the stream and drops a running check when another video opens", () => {
    const sync = story(Sync, props)
      .send({ _tag: "OpenedVideo", name: "vapor" })
      .send({ _tag: "Mounted" })
      .resolve(tick, ticked)
      .withProps({ ...props, name: "intro" })
      .send({ _tag: "OpenedVideo", name: "intro" });
    expect(sync.interrupted).toEqual([check(), watchView("vapor")]);
    expect(sync.pending).toContainEqual(watchView("intro"));
    expect(sync.model.checking).toBe(false);
  });
});

describe("the agent steering the editor", () => {
  const stream = watchView("vapor");
  const watching = () => story(Sync, props).send({ _tag: "OpenedVideo", name: "vapor" });

  it("shows the scene the agent names, within the scenes there are", () => {
    const sync = watching().emit(stream, {
      _tag: "Viewed",
      view: { type: "showScene", scene: 9 },
    });
    expect(sync.pending).toContainEqual({ _tag: "ShowScene", scene: 3, play: false });
    expect(sync.pending).toContainEqual(stream);
  });

  it("plays from a scene unless the video already plays", () => {
    const playFrom = { _tag: "Viewed", view: { type: "playFrom", scene: 1 } } as const;
    expect(watching().emit(stream, playFrom).pending).toContainEqual({
      _tag: "ShowScene",
      scene: 1,
      play: true,
    });
    expect(
      watching()
        .withProps({ ...props, playing: true })
        .emit(stream, playFrom).pending,
    ).toContainEqual({ _tag: "ShowScene", scene: 1, play: false });
  });

  it("passes on the stage the agent reports", () => {
    const sync = watching().emit(stream, {
      _tag: "Viewed",
      view: { type: "stage", stage: "sources", note: "3 of 5" },
    });
    expect(sync.pending).toContainEqual({ _tag: "ReportStage", stage: "sources", note: "3 of 5" });
  });
});

describe("the waveforms", () => {
  it("are read again when a voice file may have changed, and the newest read counts", () => {
    const sync = story(Sync, props).send({ _tag: "ChangedVoice" }).send({ _tag: "ChangedVoice" });
    expect(sync.interrupted).toEqual([readPeaks()]);

    sync.resolve(readPeaks(), { _tag: "LoadedPeaks", name: "vapor", peaks: [peaksOf(0)] });
    expect(sync.model.peaks).toEqual([peaksOf(0)]);
  });

  it("are not read without an open video", () => {
    expect(story(Sync, nothingOpen).send({ _tag: "ChangedVoice" }).pending).toEqual([]);
  });

  it("ignore an answer for a video no longer open", () => {
    const sync = story(Sync, props)
      .send({ _tag: "ChangedVoice" })
      .withProps({ ...props, name: "intro" })
      .resolve(readPeaks(), { _tag: "LoadedPeaks", name: "vapor", peaks: [peaksOf(0)] });
    expect(sync.model.peaks).toEqual([]);
  });

  it("keep the old ones when the read failed", () => {
    const sync = story(Sync, props)
      .given({ ...idle, peaks: [peaksOf(1)] })
      .send({ _tag: "ChangedVoice" })
      .resolve(readPeaks(), { _tag: "FailedPeaks" });
    expect(sync.model.peaks).toEqual([peaksOf(1)]);
  });
});
