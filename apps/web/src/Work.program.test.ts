import { describe, expect, it } from "vite-plus/test";

import { story } from "../test/story";
import type { VideoState } from "./types";
import {
  busyLabel,
  savedLabel,
  Work,
  type Job,
  type WorkCommand,
  type WorkModel,
  type WorkProps,
} from "./Work.program";

// `update` only passes a state on, so a stand-in with a name is enough to tell two apart.
const stateNamed = (name: string) => ({ name }) as unknown as VideoState;
const ON_DISK = stateNamed("on disk");

const props: WorkProps = { hasDraft: true, renderIsFresh: false };
const wait: WorkCommand = { _tag: "Wait", ms: 600 };
const tick: WorkCommand = { _tag: "Tick", ms: 1000 };
const saveScript: WorkCommand = { _tag: "SaveScript" };
const runJob = (job: Job): WorkCommand => ({ _tag: "RunJob", job });
const adopt = (state: VideoState, replaceDraft: boolean): WorkCommand => ({
  _tag: "Adopt",
  state,
  replaceDraft,
});

const edited = { _tag: "Edited" } as const;
const rearranged = { _tag: "Rearranged" } as const;
const waited = { _tag: "WaitedLongEnough" } as const;
const ticked = { _tag: "Ticked" } as const;
const saved = (problems: ReadonlyArray<string> = [], state = ON_DISK) =>
  ({ _tag: "Saved", problems, state }) as const;
const requested = (job: Job) => ({ _tag: "Requested", job }) as const;

const render: Job = { _tag: "Render", thenExport: false };
const undo: Job = { _tag: "Undo" };

const idle: WorkModel = {
  draft: { _tag: "Saved" },
  problems: [],
  activity: { _tag: "Idle" },
  error: "",
  notice: "",
};

describe("saving after an edit", () => {
  it("waits for a pause, then saves and shows the saved state", () => {
    const work = story(Work, props).send(edited);
    expect(savedLabel(work.model)).toBe("saving…");
    expect(work.pending).toEqual([wait]);

    work.resolve(wait, waited);
    expect(work.pending).toEqual([saveScript]);

    work.resolve(saveScript, saved());
    expect(savedLabel(work.model)).toBe("saved");
    expect(work.pending).toEqual([adopt(ON_DISK, false)]);
  });

  it("starts the pause again on each edit, so typing is one save", () => {
    const work = story(Work, props).send(edited).send(edited).send(edited);
    expect(work.interrupted).toEqual([wait, wait]);
    expect(work.pending).toEqual([wait]);
  });

  it("drops the save that is going when you edit again", () => {
    const work = story(Work, props).send(edited).resolve(wait, waited).send(edited);
    expect(work.interrupted).toEqual([saveScript]);
    expect(work.pending).toEqual([wait]);
    expect(work.model.draft._tag).toBe("Changed");
  });

  it("ignores a save that answers after a newer edit", () => {
    const work = story(Work, props).given({ ...idle, draft: { _tag: "Changed" } });
    work.send(saved([], stateNamed("old")));
    expect(work.model.draft._tag).toBe("Changed");
    expect(work.pending).toEqual([]);
  });

  it("saves at once when scenes are rearranged, and drops the pause", () => {
    const work = story(Work, props).send(edited).send(rearranged);
    expect(work.interrupted).toEqual([wait]);
    expect(work.pending).toEqual([saveScript]);
    expect(work.model.draft._tag).toBe("Saving");
  });

  it("does nothing while no video is open", () => {
    const work = story(Work, { ...props, hasDraft: false })
      .send(edited)
      .send(rearranged);
    expect(work.model).toEqual(idle);
    expect(work.pending).toEqual([]);
  });

  it("keeps a draft that breaks a rule, with the reasons", () => {
    const work = story(Work, props)
      .send(rearranged)
      .resolve(saveScript, saved(["Scene 2: too long"]));
    expect(savedLabel(work.model)).toBe("not saved: fix the marked fields");
    expect(work.model.problems).toEqual(["Scene 2: too long"]);
    expect(work.pending).toEqual([]);
  });

  it("keeps showing the problems while the fix is being saved", () => {
    const work = story(Work, props)
      .given({ ...idle, draft: { _tag: "Unsaved" }, problems: ["Scene 2: too long"] })
      .send(edited);
    expect(savedLabel(work.model)).toBe("not saved: fix the marked fields");

    work.resolve(wait, waited).resolve(saveScript, saved());
    expect(work.model.problems).toEqual([]);
    expect(savedLabel(work.model)).toBe("saved");
  });

  it("shows why a save failed and keeps the draft unsaved", () => {
    const work = story(Work, props)
      .send(rearranged)
      .resolve(saveScript, { _tag: "FailedSave", message: "The server is gone" });
    expect(work.model.error).toBe("The server is gone");
    expect(work.model.draft._tag).toBe("Unsaved");
  });
});

describe("a new state from elsewhere", () => {
  it("replaces the draft and drops a save that is still waiting", () => {
    const fromChat = stateNamed("from chat");
    const work = story(Work, props)
      .given({ ...idle, draft: { _tag: "Changed" }, problems: ["old"] })
      .send({ _tag: "Received", state: fromChat, keepDraft: false });
    expect(work.model.draft._tag).toBe("Saved");
    expect(work.model.problems).toEqual([]);
    expect(work.pending).toEqual([adopt(fromChat, true)]);
  });

  it("leaves your edits alone when it keeps the draft", () => {
    const take = stateNamed("take");
    const work = story(Work, props)
      .send(edited)
      .send({ _tag: "Received", state: take, keepDraft: true });
    expect(work.model.draft._tag).toBe("Changed");
    expect(work.pending).toEqual([wait, adopt(take, false)]);
  });

  it("replaces the draft anyway when there is none yet", () => {
    const first = stateNamed("first");
    const work = story(Work, { ...props, hasDraft: false }).send({
      _tag: "Received",
      state: first,
      keepDraft: true,
    });
    expect(work.pending).toEqual([adopt(first, true)]);
  });
});

describe("a slow job", () => {
  it("shows what it does and counts the seconds until it ends", () => {
    const work = story(Work, props).send(requested(undo));
    expect(busyLabel(work.model)).toBe("Undoing");
    expect(work.pending).toEqual([tick, runJob(undo)]);

    work.resolve(tick, ticked).resolve(tick, ticked);
    expect(work.model.activity).toEqual({ _tag: "Running", job: undo, waited: 2 });

    const undone = stateNamed("undone");
    work.resolve(runJob(undo), { _tag: "Finished", state: undone });
    expect(busyLabel(work.model)).toBe("");
    expect(work.interrupted).toEqual([tick]);
    expect(work.pending).toEqual([adopt(undone, true)]);
  });

  it("clears the last error and notice when it starts", () => {
    const work = story(Work, props)
      .given({ ...idle, error: "old error", notice: "old notice" })
      .send(requested(undo));
    expect(work.model.error).toBe("");
    expect(work.model.notice).toBe("");
  });

  it("names the version it switches to", () => {
    const toAi = story(Work, props).send(requested({ _tag: "Use", line: 3, source: "ai" }));
    expect(busyLabel(toAi.model)).toBe("Switching to the AI draft");
    const toYours = story(Work, props).send(
      requested({ _tag: "Use", line: 3, source: "recorded" }),
    );
    expect(busyLabel(toYours.model)).toBe("Switching to your recording");
  });

  it("keeps your edits when it only changes the voice of a sentence", () => {
    const job: Job = { _tag: "RemoveTake", line: 3 };
    const after = stateNamed("after");
    const work = story(Work, props)
      .send(requested(job))
      .resolve(runJob(job), { _tag: "Finished", state: after });
    expect(work.pending).toEqual([adopt(after, false)]);
  });

  it("ends without a new state, as a thumbnail does", () => {
    const short: Job = { _tag: "Short", part: 2 };
    const work = story(Work, props)
      .send(requested(short))
      .resolve(saveScript, saved())
      .resolve(runJob(short), { _tag: "Finished" });
    expect(work.model.activity).toEqual({ _tag: "Idle" });
    expect(work.pending).toEqual([adopt(ON_DISK, false)]);
  });

  it("shows why it failed", () => {
    const work = story(Work, props)
      .send(requested(undo))
      .resolve(runJob(undo), { _tag: "FailedJob", message: "Nothing to undo" });
    expect(work.model.error).toBe("Nothing to undo");
    expect(work.model.activity).toEqual({ _tag: "Idle" });
    expect(work.interrupted).toEqual([tick]);
  });

  it("does not start a second job while one runs", () => {
    const work = story(Work, props).send(requested(undo)).send(requested(render));
    expect(work.pending).toEqual([tick, runJob(undo)]);
  });

  it("ignores a tick or an answer that arrives after it ended", () => {
    const work = story(Work, props)
      .send(ticked)
      .send({ _tag: "Finished", state: stateNamed("late") })
      .send({ _tag: "FailedJob", message: "late" });
    expect(work.model).toEqual(idle);
    expect(work.pending).toEqual([]);
  });
});

describe("a job that reads the script from disk", () => {
  it("saves the draft first and renders once the save answered", () => {
    const work = story(Work, props).send(edited).send(requested(render));
    expect(busyLabel(work.model)).toBe("Rendering the video");
    expect(work.interrupted).toEqual([wait]);
    expect(work.pending).toEqual([tick, saveScript]);

    work.resolve(saveScript, saved());
    expect(work.model.activity._tag).toBe("Running");
    expect(work.pending).toEqual([tick, adopt(ON_DISK, false), runJob(render)]);
  });

  it("saves even when nothing changed, so the file is surely current", () => {
    const thumbnail: Job = { _tag: "Thumbnail" };
    const work = story(Work, props).send(requested(thumbnail));
    expect(work.pending).toEqual([tick, saveScript]);
  });

  it("waits for the newest save when you edit while it waits", () => {
    const work = story(Work, props).send(requested(render)).send(edited);
    expect(work.interrupted).toEqual([saveScript]);
    expect(work.model.activity._tag).toBe("Queued");

    work.resolve(wait, waited).resolve(saveScript, saved());
    expect(work.pending).toContainEqual(runJob(render));
  });

  it("still starts when the save failed or found problems", () => {
    const failed = story(Work, props)
      .send(requested(render))
      .resolve(saveScript, { _tag: "FailedSave", message: "offline" });
    expect(failed.pending).toContainEqual(runJob(render));
    expect(failed.model.error).toBe("offline");

    const broken = story(Work, props)
      .send(requested(render))
      .resolve(saveScript, saved(["bad"]));
    expect(broken.pending).toContainEqual(runJob(render));
  });

  it("still starts when a new state replaced the draft it waited for", () => {
    const loaded = stateNamed("loaded");
    const work = story(Work, props)
      .send(requested(render))
      .send({ _tag: "Received", state: loaded, keepDraft: false });
    expect(work.interrupted).toEqual([saveScript]);
    expect(work.pending).toEqual([tick, adopt(loaded, true), runJob(render)]);
  });
});

describe("exporting", () => {
  it("downloads at once when the render is current", () => {
    const work = story(Work, { ...props, renderIsFresh: true }).send({ _tag: "ClickedExport" });
    expect(work.pending).toEqual([{ _tag: "Download" }]);

    work.resolve({ _tag: "Download" }, { _tag: "Exported", title: "Intro", path: "/out/a.mp4" });
    expect(work.model.notice).toBe(
      'Exported "Intro.mp4" to your downloads. The file is also at /out/a.mp4',
    );
  });

  it("renders first when the render is out of date, then downloads", () => {
    const job: Job = { _tag: "Render", thenExport: true };
    const rendered = stateNamed("rendered");
    const work = story(Work, props)
      .send({ _tag: "ClickedExport" })
      .resolve(saveScript, saved())
      .resolve(runJob(job), { _tag: "Finished", state: rendered });
    expect(work.pending).toEqual([
      adopt(ON_DISK, false),
      adopt(rendered, true),
      { _tag: "Download" },
    ]);
  });

  it("does not download when the render failed", () => {
    const job: Job = { _tag: "Render", thenExport: true };
    const work = story(Work, props)
      .send({ _tag: "ClickedExport" })
      .resolve(saveScript, saved())
      .resolve(runJob(job), { _tag: "FailedJob", message: "render broke" });
    expect(work.pending).toEqual([adopt(ON_DISK, false)]);
    expect(work.model.error).toBe("render broke");
  });

  it("waits while another job runs", () => {
    const work = story(Work, { ...props, renderIsFresh: true })
      .send(requested(undo))
      .send({ _tag: "ClickedExport" });
    expect(work.pending).toEqual([tick, runJob(undo)]);
  });
});

describe("a new video", () => {
  it("hands its idea to the agent once it exists", () => {
    const job: Job = { _tag: "Create", name: "vapor", title: "Vapor", idea: "Vapor mode" };
    const created = stateNamed("vapor");
    const work = story(Work, { ...props, hasDraft: false })
      .send(requested(job))
      .resolve(runJob(job), { _tag: "Finished", state: created });
    expect(work.pending).toEqual([adopt(created, true), { _tag: "DraftIdea", idea: "Vapor mode" }]);
  });
});

describe("adding a file", () => {
  const file = new File(["png"], "release.png", { type: "image/png" });
  const outcome = { image: "shots/release.png", state: stateNamed("with the shot") };
  const upload: WorkCommand = { _tag: "Upload", file, use: "scene" };

  it("uploads it, shows the new state and puts the file into the draft", () => {
    const work = story(Work, props).send({ _tag: "PickedFile", file, use: "scene" });
    expect(work.pending).toEqual([upload]);

    work.resolve(upload, { _tag: "Uploaded", use: "scene", outcome });
    expect(work.pending).toEqual([
      adopt(outcome.state, false),
      { _tag: "PlaceUpload", use: "scene", outcome },
    ]);
  });

  it("saves at once once the file is in the draft", () => {
    const work = story(Work, props)
      .send({ _tag: "PickedFile", file, use: "music" })
      .resolve({ _tag: "Upload", file, use: "music" }, { _tag: "Uploaded", use: "music", outcome })
      .resolve({ _tag: "PlaceUpload", use: "music", outcome }, rearranged);
    expect(work.pending).toEqual([adopt(outcome.state, false), saveScript]);
  });

  it("does not wait for a job that is running", () => {
    const work = story(Work, props).send(requested(undo)).send({
      _tag: "PickedFile",
      file,
      use: "scene",
    });
    expect(work.pending).toEqual([tick, runJob(undo), upload]);
  });

  it("shows why an upload failed", () => {
    const work = story(Work, props)
      .send({ _tag: "PickedFile", file, use: "scene" })
      .resolve(upload, { _tag: "FailedUpload", message: "File too large" });
    expect(work.model.error).toBe("Could not add the file: File too large");
    expect(work.pending).toEqual([]);
  });

  it("does nothing without an open video", () => {
    const work = story(Work, { ...props, hasDraft: false }).send({
      _tag: "PickedFile",
      file,
      use: "scene",
    });
    expect(work.pending).toEqual([]);
  });
});
