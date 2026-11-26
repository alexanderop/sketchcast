import { describe, expect, it } from "vite-plus/test";

import { story } from "../test/story";
import type { Program } from "./types";
import {
  Monitor,
  type MonitorCommand,
  type MonitorModel,
  type MonitorProps,
} from "./Monitor.program";

// `update` reads only the page and the length of a version, so a stand-in carries just those.
const version = (html: string, total = 10) => ({ html, total, scenes: [] }) as unknown as Program;
const OLD = version("old", 8);
const NEW = version("new", 12);

const props: MonitorProps = { time: 4, picked: undefined };
const wait: MonitorCommand = { _tag: "Wait", ms: 350 };
const build: MonitorCommand = { _tag: "Build" };
const announce = (program: Program): MonitorCommand => ({ _tag: "Announce", program });

const opened = { _tag: "Opened" } as const;
const edited = { _tag: "Edited" } as const;
const reshaped = { _tag: "Reshaped" } as const;
const waited = { _tag: "WaitedLongEnough" } as const;
const built = (program: Program) => ({ _tag: "Built", program }) as const;
const failed = (message: string) => ({ _tag: "FailedBuild", message }) as const;
const loaded = (frame: 0 | 1) => ({ _tag: "LoadedPage", frame }) as const;
const playing = (on: boolean) => ({ _tag: "ReportedPlaying", playing: on }) as const;

// OLD is on screen in frame 0, and nothing newer is on the way.
const showingOld: MonitorModel = {
  shown: OLD,
  front: 0,
  pages: ["old", ""],
  next: undefined,
  failed: "",
  playing: false,
};

describe("the first picture", () => {
  it("builds at once, loads it in the back frame and shows it when it is ready", () => {
    const monitor = story(Monitor, props).send(opened);
    expect(monitor.pending).toEqual([build]);

    monitor.resolve(build, built(NEW));
    expect(monitor.model.pages).toEqual(["", "new"]);
    expect(monitor.model.shown).toBeUndefined();

    monitor.send(loaded(1));
    expect(monitor.model.shown).toBe(NEW);
    expect(monitor.model.front).toBe(1);
    expect(monitor.model.next).toBeUndefined();
    expect(monitor.pending).toEqual([
      { _tag: "Post", frame: 0, message: { type: "pause" } },
      announce(NEW),
      { _tag: "Post", frame: 1, message: { type: "seek", time: 4 } },
    ]);
  });
});

describe("building after an edit", () => {
  it("waits for a pause before it builds", () => {
    const monitor = story(Monitor, props).given(showingOld).send(edited);
    expect(monitor.pending).toEqual([wait]);

    monitor.resolve(wait, waited);
    expect(monitor.pending).toEqual([build]);
  });

  it("starts the pause again on each edit, so typing is one build", () => {
    const monitor = story(Monitor, props).given(showingOld).send(edited).send(edited).send(edited);
    expect(monitor.interrupted).toEqual([wait, wait]);
    expect(monitor.pending).toEqual([wait]);
  });

  it("keeps the old picture until the new one is ready", () => {
    const monitor = story(Monitor, props).given(showingOld).send(edited);
    monitor.resolve(wait, waited).resolve(build, built(NEW));
    expect(monitor.model.shown).toBe(OLD);
    expect(monitor.model.front).toBe(0);
    expect(monitor.model.pages).toEqual(["old", "new"]);
    expect(monitor.model.next).toBe(NEW);
  });

  it("drops a build that is still going when a newer one starts", () => {
    const monitor = story(Monitor, props).given(showingOld).send(edited).resolve(wait, waited);
    monitor.send(edited).resolve(wait, waited);
    expect(monitor.interrupted).toEqual([build]);
    expect(monitor.pending).toEqual([build]);
  });

  it("lets a newer finished build take the place of one still loading", () => {
    const newest = version("newest");
    const monitor = story(Monitor, props).given({
      ...showingOld,
      next: NEW,
      pages: ["old", "new"],
    });
    monitor.send(built(newest)).send(loaded(1));
    expect(monitor.model.shown).toBe(newest);
  });
});

describe("a build that fails", () => {
  it("keeps the last good picture and says why", () => {
    const monitor = story(Monitor, props).given(showingOld).send(edited);
    monitor.resolve(wait, waited).resolve(build, failed("line 3 is too long"));
    expect(monitor.model.failed).toBe("line 3 is too long");
    expect(monitor.model.shown).toBe(OLD);
    expect(monitor.model.pages).toEqual(["old", ""]);
  });

  it("clears the reason once a build works again", () => {
    const monitor = story(Monitor, props).given({ ...showingOld, failed: "broken" });
    monitor.send(built(NEW));
    expect(monitor.model.failed).toBe("");
  });
});

describe("switching between the wide video and the tall Short", () => {
  it("builds at once and drops a pause that is still waiting", () => {
    const monitor = story(Monitor, props).given(showingOld).send(edited).send(reshaped);
    expect(monitor.interrupted).toEqual([wait]);
    expect(monitor.pending).toEqual([build]);
  });
});

describe("a frame that reports it is ready", () => {
  it("does nothing when no new version waits", () => {
    const monitor = story(Monitor, props).given(showingOld).send(loaded(1));
    expect(monitor.model).toEqual(showingOld);
    expect(monitor.pending).toEqual([]);
  });

  it("does nothing when it is the front frame", () => {
    const loading = { ...showingOld, next: NEW, pages: ["old", "new"] as const };
    const monitor = story(Monitor, props).given(loading).send(loaded(0));
    expect(monitor.model).toEqual(loading);
    expect(monitor.pending).toEqual([]);
  });

  it("keeps the playhead inside a version that got shorter", () => {
    const short = version("short", 2);
    const monitor = story(Monitor, props)
      .given({ ...showingOld, next: short })
      .send(loaded(1));
    expect(monitor.pending).toContainEqual({
      _tag: "Post",
      frame: 1,
      message: { type: "seek", time: 2 },
    });
  });

  it("marks what is picked on the new version", () => {
    const monitor = story(Monitor, { ...props, picked: { scene: 2, edit: "text" } })
      .given({ ...showingOld, next: NEW })
      .send(loaded(1));
    expect(monitor.pending).toContainEqual({
      _tag: "Post",
      frame: 1,
      message: { type: "pick", scene: 2, edit: "text" },
    });
  });
});

describe("playing through a rebuild", () => {
  it("plays the new version on when the old one was playing", () => {
    const monitor = story(Monitor, props)
      .given({ ...showingOld, next: NEW })
      .send(playing(true));
    monitor.send(loaded(1));
    expect(monitor.pending.at(-1)).toEqual({ _tag: "Post", frame: 1, message: { type: "play" } });
    expect(monitor.model.playing).toBe(true);
  });

  it("stays paused when the old one was paused", () => {
    const monitor = story(Monitor, props)
      .given({ ...showingOld, next: NEW })
      .send(loaded(1));
    expect(monitor.pending).not.toContainEqual({
      _tag: "Post",
      frame: 1,
      message: { type: "play" },
    });
  });

  it("remembers what the front frame reports", () => {
    const monitor = story(Monitor, props).given(showingOld).send(playing(true));
    expect(monitor.model.playing).toBe(true);
    monitor.send(playing(false));
    expect(monitor.model.playing).toBe(false);
  });
});
