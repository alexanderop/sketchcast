import { describe, expect, it } from "vite-plus/test";

import { DraftPhase, Job } from "./Editor.def.ts";
import { opened, programOf, stateOf } from "./Editor.fixtures.ts";
import {
  agentEditOf,
  addedNotice,
  clampTime,
  copySceneIn,
  exportedNotice,
  insertSceneIn,
  jumpTarget,
  keyRowsOf,
  keyRows,
  locateScene,
  moveSceneIn,
  nextToRecord,
  noticeOf,
  partViews,
  phaseOfStored,
  pickerOptionsOf,
  placeSceneIn,
  placedUpload,
  removeSceneIn,
  sceneEditTime,
  sceneEndTime,
  sceneIndexAt,
  stepTime,
  storedPhase,
  tallOf,
  toggledFocus,
} from "./Editor.logic.ts";
import { actionsOfModel } from "./Editor.logic.ts";
import { draftOf, type DraftVideo } from "./domain/Draft.ts";
import type { Notice } from "./domain/Editor.ts";
import type { LineState } from "./domain/State.ts";

const program = programOf(stateOf());

describe("the playhead", () => {
  it("stays inside the video", () => {
    expect(clampTime(program, -1)).toBe(0);
    expect(clampTime(program, 99)).toBe(16);
    expect(clampTime(null, 5)).toBe(0);
  });

  it("steps by whole frames", () => {
    expect(stepTime(program, 1.01, 1)).toBe(31 / 30);
    expect(stepTime(program, 0, -10)).toBe(0);
  });

  it("knows the scene under it and where each scene is complete", () => {
    expect(sceneIndexAt(program, 0)).toBe(0);
    expect(sceneIndexAt(program, 8.5)).toBe(2);
    expect(sceneEndTime(program, 1)).toBeCloseTo(7.95);
    expect(sceneEndTime(program, 9)).toBeUndefined();
  });

  it("works on a whiteboard just after it came in, and on any other scene where it is complete", () => {
    const board = { type: "canvas", items: [], steps: [] };
    // Scene 1 starts at 4 s; a hard cut is in at once, a push takes 0.4 s.
    expect(sceneEditTime(program, 1, board)).toBeCloseTo(4 + 1 / 30);
    expect(sceneEditTime(program, 1, { ...board, into: "push" })).toBeCloseTo(4.4 + 1 / 30);
    expect(sceneEditTime(program, 1, { ...board, type: "blocks", into: "wipe" })).toBeCloseTo(
      4.5 + 1 / 30,
    );
    expect(sceneEditTime(program, 1, { type: "statement", text: "A.", say: "A." })).toBe(
      sceneEndTime(program, 1),
    );
    expect(sceneEditTime(program, 9, board)).toBeUndefined();
  });

  it("jumps within the scenes there are", () => {
    expect(jumpTarget(program, 5, 1)).toBe(2);
    expect(jumpTarget(program, 5, -5)).toBe(0);
    expect(jumpTarget(program, 5, 5)).toBe(3);
    expect(jumpTarget(null, 5, 1)).toBeUndefined();
  });
});

describe("the video picker", () => {
  it("names each video by its title, and by its folder while it has none", () => {
    const summaries = [
      { name: "showcase", title: "A walkthrough of sketchcast" },
      { name: "blank", title: "  " },
    ];
    expect(pickerOptionsOf(["showcase", "blank", "new"], summaries)).toEqual([
      { name: "showcase", label: "A walkthrough of sketchcast" },
      { name: "blank", label: "blank" },
      { name: "new", label: "new" },
    ]);
  });

  it("takes the open video's title over the library's", () => {
    const options = pickerOptionsOf(["showcase"], [{ name: "showcase", title: "Old" }], {
      name: "showcase",
      title: "New",
    });
    expect(options).toEqual([{ name: "showcase", label: "New" }]);
  });
});

describe("the outline on an immutable draft", () => {
  const draft = draftOf(stateOf().video);
  const titles = (parts: typeof draft.parts) => parts.map((part) => part.scenes.map((s) => s.text));

  it("never changes the draft it is given", () => {
    const before = structuredClone(draft);
    removeSceneIn(draft, 0);
    moveSceneIn(draft, 1, 1);
    placeSceneIn(draft, 0, 4);
    expect(draft).toEqual(before);
  });

  it("moves inside a part, and stops at the edges of the video", () => {
    expect(titles(moveSceneIn(draft, 0, 1).draft.parts)).toEqual([
      ["Scene 1.2", "Scene 1.1"],
      ["Scene 2.1", "Scene 2.2"],
    ]);
    expect(moveSceneIn(draft, 0, -1)).toEqual({ draft, selected: 0 });
  });

  it("drops a scene at the very end into the last part", () => {
    const placed = placeSceneIn(draft, 0, 4);
    expect(titles(placed.draft.parts)).toEqual([
      ["Scene 1.2"],
      ["Scene 2.1", "Scene 2.2", "Scene 1.1"],
    ]);
    expect(placed.selected).toBe(3);
    expect(placeSceneIn(draft, 2, 2).draft).toBe(draft);
  });
});

describe("the outline, scene by scene", () => {
  const scene = (text: string) => ({ type: "statement", text, say: text });
  // Two parts: [a, b] and [c].
  const outline: DraftVideo = {
    title: "Outline",
    parts: [
      { name: "One", scenes: [scene("a"), scene("b")] },
      { name: "Two", scenes: [scene("c")] },
    ],
  };
  const order = (draft: DraftVideo) =>
    draft.parts.map((part) => part.scenes.map((each) => each.text));

  it.each([
    { index: 0, place: { part: 0, at: 0 } },
    { index: 2, place: { part: 1, at: 0 } },
    { index: 9, place: { part: 1, at: 0 } },
  ])("scene $index lives at $place", ({ index, place }) => {
    expect(locateScene(outline.parts, index)).toEqual(place);
  });

  it("inserts a scene and selects it", () => {
    const { draft, selected } = insertSceneIn(outline, 1, 1, scene("new"));
    expect(selected).toBe(3);
    expect(order(draft)).toEqual([
      ["a", "b"],
      ["c", "new"],
    ]);
  });

  it("removes a scene and selects the one before it", () => {
    const once = removeSceneIn(outline, 1);
    expect(once.selected).toBe(0);
    const twice = removeSceneIn(once.draft, 0);
    expect(twice.selected).toBe(0);
    expect(order(twice.draft)).toEqual([[], ["c"]]);
  });

  it("copies a scene as its own object, right after the original", () => {
    const { draft, selected } = copySceneIn(outline, 0);
    expect(selected).toBe(1);
    expect(order(draft)).toEqual([["a", "a", "b"], ["c"]]);
    expect(draft.parts[0]?.scenes[1]).not.toBe(draft.parts[0]?.scenes[0]);
  });

  it.each([
    { name: "down inside a part", index: 0, by: 1, after: [["b", "a"], ["c"]], selected: 1 },
    { name: "down across a part edge", index: 1, by: 1, after: [["a"], ["b", "c"]], selected: 1 },
    { name: "up across a part edge", index: 2, by: -1, after: [["a", "b", "c"], []], selected: 2 },
    { name: "up at the very start", index: 0, by: -1, after: [["a", "b"], ["c"]], selected: 0 },
    { name: "down at the very end", index: 2, by: 1, after: [["a", "b"], ["c"]], selected: 2 },
  ])("moves a scene $name", ({ index, by, after, selected }) => {
    const moved = moveSceneIn(outline, index, by);
    expect(moved.selected).toBe(selected);
    expect(order(moved.draft)).toEqual(after);
  });

  it.each([
    {
      name: "in front of another scene",
      from: 2,
      before: 0,
      after: [["c", "a", "b"], []],
      selected: 0,
    },
    { name: "to the very end", from: 0, before: 3, after: [["b"], ["c", "a"]], selected: 2 },
    { name: "onto itself", from: 1, before: 1, after: [["a", "b"], ["c"]], selected: 1 },
  ])("places a scene $name", ({ from, before, after, selected }) => {
    const placed = placeSceneIn(outline, from, before);
    expect(placed.selected).toBe(selected);
    expect(order(placed.draft)).toEqual(after);
  });

  const line = (part: number, source: LineState["source"], seconds: number): LineState => ({
    index: 0,
    part,
    scene: 0,
    say: "",
    source,
    seconds,
    start: 0,
    hasAi: true,
    hasRecorded: source === "recorded",
  });
  const views = partViews(outline.parts, [
    line(0, "recorded", 2),
    line(0, "recorded", 3),
    line(1, "ai", 4),
  ]);

  it("sums each part's sentences and says where its scenes start", () => {
    expect(views.map(({ first, recorded, seconds }) => ({ first, recorded, seconds }))).toEqual([
      { first: 0, recorded: 2, seconds: 5 },
      { first: 2, recorded: 0, seconds: 4 },
    ]);
  });

  it("the next part to record is the first one with an unrecorded sentence", () => {
    expect(nextToRecord(views)).toBe(1);
  });
});

describe("a scene and a file", () => {
  it("puts a screenshot into a shot scene and drops its old zoom", () => {
    const shot = { type: "shot", image: "", focus: { x: 0 } };
    expect(placedUpload(shot, { image: "shots/a.png" })).toEqual({
      type: "shot",
      image: "shots/a.png",
    });
    expect(placedUpload(shot, { image: "clips/a.webm" })).toBeUndefined();
  });

  it("takes what filmed footage says as the caption, at most 26 words", () => {
    const clip = { type: "clip", video: "", sound: true, say: "" };
    const said = Array.from({ length: 30 }, (_, i) => `w${i}`).join(" ");
    expect(placedUpload(clip, { image: "clips/me.webm", said })?.say?.split(" ")).toHaveLength(26);
  });

  it("keeps a line of code bright, or lets it dim", () => {
    const code = { type: "code", focus: [3] };
    expect(toggledFocus(code, 1)).toEqual({ type: "code", focus: [1, 3] });
    expect(toggledFocus(code, 3)).toEqual({ type: "code" });
  });
});

describe("the note for each job", () => {
  const ok = { _tag: "Done" } as const;
  const broke = { _tag: "Failed", message: "broke" } as const;
  const jobs: ReadonlyArray<[Job, string | undefined, string]> = [
    [Job.Load({ name: "a" }), undefined, "Could not open the video"],
    [Job.Voice(), "The AI voice is ready", "The AI voice failed"],
    [Job.Render({ thenExport: false }), "The render is ready", "The render failed"],
    [Job.Render({ thenExport: true }), undefined, "The render failed"],
    [Job.Thumbnail(), "The thumbnail is ready", "The thumbnail failed"],
    [Job.Short({ part: 0 }), "The Short is ready", "The Short failed"],
    [Job.Short({ part: 3 }), "The Short of part 3 is ready", "The Short failed"],
    [Job.Discard({ part: 1 }), undefined, "Could not remove your recording"],
    [Job.Undo(), "Change undone", "Could not undo"],
    [Job.Redo(), "Change restored", "Could not redo"],
    [Job.Use({ line: 1, source: "ai" }), undefined, "Could not switch the voice"],
    [Job.RemoveTake({ line: 1 }), undefined, "Could not delete your recording"],
    [Job.Create({ name: "a", title: "A", idea: "" }), undefined, "Could not create the video"],
  ];

  it.each(jobs)("%j: done %s, failed %s", (job, doneTitle, failedTitle) => {
    expect(noticeOf(job, ok)?.title).toBe(doneTitle);
    expect(noticeOf(job, ok)?.tone ?? "done").toBe("done");
    expect(noticeOf(job, broke)).toMatchObject({
      tone: "failed",
      title: failedTitle,
      description: "broke",
    });
  });

  it("marks the tab only for the jobs that take minutes", () => {
    const slow = jobs.filter(([job]) => noticeOf(job, broke)?.inTab).map(([job]) => job._tag);
    expect([...new Set(slow)]).toEqual(["Voice", "Render", "Thumbnail", "Short"]);
  });

  it("names the file in the note of an export, also without a path", () => {
    expect(exportedNotice("Intro", "").description).toBe("Intro.mp4 is in your downloads");
  });

  it("keeps the newest three notes", () => {
    const note = (title: string): Notice => ({ tone: "done", title, inTab: false });
    const shown = [1, 2, 3].map((id) => ({ id, notice: note(`${id}`) }));
    expect(addedNotice(shown, 4, note("4")).map(({ id }) => id)).toEqual([2, 3, 4]);
  });
});

describe("the phase kept in the browser", () => {
  const brainstorm = (answered: boolean) => DraftPhase.Brainstorm({ style: "explainer", answered });

  it("reads every phase back as it was stored", () => {
    for (const phase of [
      DraftPhase.None(),
      DraftPhase.Waiting(),
      brainstorm(false),
      brainstorm(true),
    ])
      expect(phaseOfStored(storedPhase(phase) ?? null)).toEqual(phase);
  });

  it("reads a draft stored before brainstorms as waiting, and anything else as nothing", () => {
    expect(storedPhase(DraftPhase.Waiting())).toBe("1");
    expect(phaseOfStored("1")).toEqual(DraftPhase.Waiting());
    expect(phaseOfStored(null)).toEqual(DraftPhase.None());
    expect(phaseOfStored(undefined)).toEqual(DraftPhase.None());
    expect(phaseOfStored("{broken")).toEqual(DraftPhase.None());
    expect(phaseOfStored('{"_tag":"Brainstorm","style":"poem"}')).toEqual(DraftPhase.None());
  });
});

describe("the keys", () => {
  it("turn the editor's key names into shortcut rows", () => {
    expect(keyRowsOf("play", ["space"], false)).toEqual([
      { id: "play", key: " ", mod: false, alt: false, shift: false, whileTyping: false },
    ]);
    expect(
      keyRowsOf("redo", ["shift", "meta", "z"], false).map((row) => [row.key, row.shift, row.mod]),
    ).toEqual([
      ["z", true, true],
      ["Z", true, true],
    ]);
    expect(keyRowsOf("moveSceneUp", ["alt", "arrowup"], false)[0]).toMatchObject({
      key: "ArrowUp",
      alt: true,
      shift: false,
    });
    // "?" is typed with Shift on some layouts and without on others.
    expect(keyRowsOf("shortcuts", ["?"], false)[0]?.shift).toBeUndefined();
  });

  it("bind only the actions that can run now, and the palette also in fields", () => {
    const rows = keyRows(actionsOfModel(opened()));
    expect(rows.find((row) => row.id === "palette")?.whileTyping).toBe(true);
    expect(rows.find((row) => row.id === "play")?.whileTyping).toBe(false);
    // Nothing to undo yet, so the key is not bound.
    expect(rows.some((row) => row.id === "undo")).toBe(false);
    // Deleting the scene is no key of the page: a key on the picture must never delete one.
    expect(rows.some((row) => row.id === "deleteScene")).toBe(false);
    expect(rows.some((row) => row.key === "Backspace" || row.key === "Delete")).toBe(false);
  });
});

describe("the shape of the picture", () => {
  const made = (format?: "full" | "short") => {
    const state = stateOf();
    const video = format === undefined ? state.video : { ...state.video, format };
    return opened({ ...state, video }, { tallView: true });
  };

  it("follows the switch for a video made both ways, and is fixed for one made in one shape", () => {
    expect(tallOf(made())).toBe(true);
    expect(tallOf(made("full"))).toBe(false);
    expect(tallOf(made("short"))).toBe(true);
    const shape = actionsOfModel(made("short")).find((action) => action.id === "shape");
    expect(shape?.disabled).toBe(true);
  });
});

describe("agentEditOf", () => {
  it("outlines the first scene the agent changed, with the things that show its fields", () => {
    expect(
      agentEditOf([
        { path: "title", before: '"A"', after: '"B"' },
        { scene: 2, path: "items[a].text", mark: "item:a", after: '"x"' },
        { scene: 2, path: "steps[0].moves[0].after", mark: "item:a", after: "1" },
        { scene: 2, path: "say", after: '"One."' },
        { scene: 4, path: "text", mark: "text", after: '"y"' },
      ]),
    ).toEqual({ scene: 2, marks: ["item:a"] });
  });

  it("shows nothing for a change to the whole video only", () => {
    expect(agentEditOf([{ path: "title", before: '"A"', after: '"B"' }])).toBeNull();
  });
});
