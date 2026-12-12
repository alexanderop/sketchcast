// The root's own edits: scenes and parts on an immutable draft, the selection, the playhead the
// monitor shows, the keys, the palette, the tour and the panels.
import { Component } from "@effect/ui";
import { HtmlCommand } from "@effect/ui/html";
import { Story } from "@effect/ui/testing";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { FocusPartName, FocusRegion, RevealMove, RunJob, SaveScript } from "./Editor.commands.ts";
import { DraftPhase, EditorMessage, Job, type EditorModel } from "./Editor.def.ts";
import { closed, opened, programOf, props, stateOf, wrote } from "./Editor.fixtures.ts";
import { FPS, sceneEndTime } from "./Editor.logic.ts";
import { EditorNoDeps, initialModel } from "./Editor.ts";
import { setSetting, updateSceneAt, type DraftVideo, type SceneData } from "./domain/Draft.ts";
import { Preference, writePreference } from "./services/Preferences.ts";

const vapor = stateOf("vapor");
const program = programOf(vapor);
const KEYS = '@effect/ui/html/document:"keydown"';

const start = (patch: Partial<EditorModel> = {}, model: EditorModel = opened(vapor)) =>
  Effect.gen(function* () {
    const s = yield* Story.make(EditorNoDeps, props);
    return s.given({ ...model, program, ...patch }, { videos: ["vapor"], summaries: [] });
  });

const saved = EditorMessage.SucceededSaveScript({ problems: [], state: vapor });
const titles = (draft: DraftVideo | null) =>
  draft?.parts.map((part) => part.scenes.map((scene) => scene.text));

describe("editing scenes and parts", () => {
  it.effect("inserts a new scene of the chosen kind, selects it and saves at once", () =>
    Effect.gen(function* () {
      const s = yield* start({ tab: "chat" });
      const before = s.model.draft;
      s.send(EditorMessage.RequestedAddOutlineScene({ part: 1, at: 1, kind: 0 }));
      assert.strictEqual(s.model.draft!.parts[1]!.scenes[1]!.type, "code");
      assert.strictEqual(s.model.selectedScene, 3);
      assert.strictEqual(s.model.tab, "edit");
      // The draft before the edit is left as it was.
      assert.deepStrictEqual(titles(before), [
        ["Scene 1.1", "Scene 1.2"],
        ["Scene 2.1", "Scene 2.2"],
      ]);
      s.expectExact(SaveScript, writePreference(Preference.tab, "edit"));
      wrote(s).resolve(SaveScript, saved);
    }),
  );

  it.effect("gives a new screenshot the first shot of the video", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(
        EditorMessage.RequestedAddOutlineScene({ part: 0, at: 0, kind: 1 }),
      );
      assert.deepInclude(s.model.draft!.parts[0]!.scenes[0]!, {
        type: "shot",
        image: "shots/release.png",
      });
      s.resolve(SaveScript, saved);
    }),
  );

  it.effect("removes a scene and selects the one before", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(EditorMessage.RequestedRemoveOutlineScene({ index: 2 }));
      assert.deepStrictEqual(titles(s.model.draft), [["Scene 1.1", "Scene 1.2"], ["Scene 2.2"]]);
      assert.strictEqual(s.model.selectedScene, 1);
      s.resolve(SaveScript, saved);
    }),
  );

  it.effect("copies a scene after itself as a scene of its own", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(EditorMessage.RequestedCopyOutlineScene({ index: 1 }));
      const [first, copy] = [
        s.model.draft!.parts[0]!.scenes[1]!,
        s.model.draft!.parts[0]!.scenes[2]!,
      ];
      assert.deepStrictEqual(copy, first);
      assert.notStrictEqual(copy, first);
      assert.strictEqual(s.model.selectedScene, 2);
      s.resolve(SaveScript, saved);
    }),
  );

  it.effect("moves a scene across the edge of its part, and back", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(EditorMessage.RequestedMoveOutlineScene({ index: 1, by: 1 }));
      assert.deepStrictEqual(titles(s.model.draft), [
        ["Scene 1.1"],
        ["Scene 1.2", "Scene 2.1", "Scene 2.2"],
      ]);
      assert.strictEqual(s.model.selectedScene, 1);

      s.send(EditorMessage.RequestedMoveOutlineScene({ index: 1, by: -1 }));
      assert.deepStrictEqual(titles(s.model.draft), [
        ["Scene 1.1", "Scene 1.2"],
        ["Scene 2.1", "Scene 2.2"],
      ]);
      assert.strictEqual(s.model.selectedScene, 1);
      assert.strictEqual(s.interrupted.length, 1);
      s.resolve(SaveScript, saved);
    }),
  );

  it.effect("places a scene dropped on the timeline in front of another", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(
        EditorMessage.RequestedPlaceTimelineScene({ from: 0, before: 3 }),
      );
      assert.deepStrictEqual(titles(s.model.draft), [
        ["Scene 1.2"],
        ["Scene 2.1", "Scene 1.1", "Scene 2.2"],
      ]);
      assert.strictEqual(s.model.selectedScene, 2);
      s.resolve(SaveScript, saved);
    }),
  );

  it.effect("adds a part, renames it from the menu, and removes it", () =>
    Effect.gen(function* () {
      const s = (yield* start({ selectedScene: 3 })).send(
        EditorMessage.RequestedAddOutlinePart({ after: 0 }),
      );
      assert.deepStrictEqual(
        s.model.draft!.parts.map((part) => part.name),
        ["Part 1", "New part", "Part 2"],
      );
      // From the timeline's menu, the outline's name field takes the focus.
      s.send(EditorMessage.ChoseTimelineMenu({ does: { _tag: "RenamePart", part: 1 } }));
      s.expectHas(FocusPartName.make({ part: 1 })).resolve(FocusPartName, Component.noop);
      s.send(EditorMessage.RenamedOutlinePart({ part: 1, name: "  Intro " }));
      assert.strictEqual(s.model.draft!.parts[1]!.name, "Intro");
      s.send(EditorMessage.RenamedOutlinePart({ part: 1, name: "  " }));
      assert.strictEqual(s.model.draft!.parts[1]!.name, "Intro");

      // The last part takes the selected scene with it.
      s.send(EditorMessage.RequestedRemoveOutlinePart({ part: 2 }));
      assert.deepStrictEqual(titles(s.model.draft), [["Scene 1.1", "Scene 1.2"], []]);
      assert.strictEqual(s.model.selectedScene, 1);
      s.resolve(SaveScript, saved);
    }),
  );

  it.effect("duplicates and moves the selected scene by key", () =>
    Effect.gen(function* () {
      const s = (yield* start({ selectedScene: 1 }))
        .subscription(KEYS, EditorMessage.PressedShortcut({ id: "duplicateScene" }))
        .subscription(KEYS, EditorMessage.PressedShortcut({ id: "moveSceneDown" }));
      assert.deepStrictEqual(titles(s.model.draft), [
        ["Scene 1.1", "Scene 1.2"],
        ["Scene 1.2", "Scene 2.1", "Scene 2.2"],
      ]);
      s.resolve(SaveScript, saved);
    }),
  );

  it.effect("deletes the scene the timeline's key asks for, and from the palette", () =>
    Effect.gen(function* () {
      const s = (yield* start({ selectedScene: 2 })).send(
        EditorMessage.RequestedRemoveTimelineScene({ index: 2 }),
      );
      assert.deepStrictEqual(titles(s.model.draft), [["Scene 1.1", "Scene 1.2"], ["Scene 2.2"]]);
      assert.strictEqual(s.model.selectedScene, 1);
      s.send(EditorMessage.RanPaletteItem({ run: { _tag: "Action", id: "deleteScene" } }));
      assert.deepStrictEqual(titles(s.model.draft), [["Scene 1.1"], ["Scene 2.2"]]);
      s.resolve(SaveScript, saved);
    }),
  );

  it.effect("replaces the selected scene with what the form made, and saves after the pause", () =>
    Effect.gen(function* () {
      const scene: SceneData = { type: "keyword", text: "ref", say: "A ref." };
      const s = (yield* start({ selectedScene: 2 })).send(
        EditorMessage.RequestedChangeSceneForm({ scene }),
      );
      assert.strictEqual(s.model.draft!.parts[1]!.scenes[0], scene);
      assert.strictEqual(s.model.saving._tag, "Changed");
      s.expectNone();
    }),
  );

  it.effect("retimes a move from the timeline in the order it happens, and removes one", () =>
    Effect.gen(function* () {
      const go = (after: number, x: number) => ({ on: "box", do: "move", after, place: { x } });
      const canvas: SceneData = {
        type: "canvas",
        items: [{ id: "box", is: "rect", x: 0.1, y: 0.1, w: 0.2, h: 0.2 }],
        steps: [{ say: "One.", moves: [go(0.5, 0.2), go(1.5, 0.4)] }],
      };
      const draft = updateSceneAt(opened(vapor).draft!, 2, () => canvas);
      const movesAt = (s: { model: EditorModel }) =>
        s.model.draft!.parts[1]!.scenes[0]!.steps?.[0]?.moves;
      const s = (yield* start({ draft })).send(
        EditorMessage.RequestedMoveTimingTimeline({ scene: 2, step: 0, index: 0, after: 2 }),
      );
      assert.deepStrictEqual(movesAt(s), [go(1.5, 0.4), go(2, 0.2)]);
      s.send(EditorMessage.RequestedRemoveMoveTimeline({ scene: 2, step: 0, index: 1 }));
      assert.deepStrictEqual(movesAt(s), [go(1.5, 0.4)]);
      assert.strictEqual(s.model.saving._tag, "Changed");
    }),
  );

  it.effect("takes the scene an item bar's drag made, and selects a thing from its bar", () =>
    Effect.gen(function* () {
      const canvas: SceneData = {
        type: "canvas",
        items: [{ id: "box", is: "rect", x: 0.1, y: 0.1, w: 0.2, h: 0.2 }],
        steps: [{ say: "One.", moves: [{ on: "box", do: "enter", after: 0.5 }] }],
      };
      const s = (yield* start({ selectedScene: 2 }))
        .send(EditorMessage.RequestedChangeSceneTimeline({ scene: 2, data: canvas }))
        .send(EditorMessage.RequestedPickTimeline({ place: "item:box" }));
      assert.strictEqual(s.model.draft!.parts[1]!.scenes[0], canvas);
      assert.strictEqual(s.model.saving._tag, "Changed");
      assert.deepStrictEqual(s.model.picked, { scene: 2, edit: "item:box", quiet: true });
    }),
  );

  it.effect("saves at once when the music is removed from the settings", () =>
    Effect.gen(function* () {
      const withMusic = opened(vapor);
      const draft = { ...withMusic.draft!, music: { file: "music/bed.mp3" } };
      const s = (yield* start({ draft })).send(
        EditorMessage.RequestedChangeVideoSettings({
          draft: setSetting(draft, "music", undefined),
        }),
      );
      s.expectExact(SaveScript);
      s.resolve(SaveScript, saved);

      const titled = (yield* start()).send(
        EditorMessage.RequestedChangeVideoSettings({ draft: { ...s.model.draft!, title: "New" } }),
      );
      assert.strictEqual(titled.model.saving._tag, "Changed");
    }),
  );
});

describe("the selection", () => {
  it.effect("opens a scene in the inspector and stops where it is complete", () =>
    Effect.gen(function* () {
      const s = (yield* start({
        tab: "chat",
        selectedLine: 1,
        picked: { scene: 0, edit: "text" },
      })).send(EditorMessage.SelectedOutlineScene({ index: 2 }));
      assert.deepInclude(s.model, {
        selectedScene: 2,
        selectedLine: null,
        picked: null,
        tab: "edit",
      });
      assert.strictEqual(s.model.time, sceneEndTime(program, 2));
      wrote(s);
    }),
  );

  it.effect("stops a whiteboard just after it has come in, so what leaves later is there", () =>
    Effect.gen(function* () {
      const board: SceneData = {
        type: "canvas",
        into: "push",
        items: [{ id: "box", is: "rect", x: 0.1, y: 0.1, w: 0.2, h: 0.2 }],
        steps: [{ say: "One.", moves: [{ on: "box", do: "leave" }] }],
      };
      const draft = updateSceneAt(opened(vapor).draft!, 2, () => board);
      const s = (yield* start({ draft })).send(EditorMessage.SelectedTimelineScene({ index: 2 }));
      assert.closeTo(s.model.time, program.scenes[2]!.start + 0.4 + 1 / FPS, 1e-9);
      wrote(s);
    }),
  );

  it.effect("goes to the scene of the address once the first picture is there", () =>
    Effect.gen(function* () {
      // A link to scene 3 selected it before there was a picture to go to.
      const s = (yield* start({ program: null, selectedScene: 2, time: 0 })).send(
        EditorMessage.BuiltMonitorProgram({ program }),
      );
      assert.strictEqual(s.model.time, sceneEndTime(program, 2));
      // A picture built again after an edit leaves the playhead where it is.
      s.send(EditorMessage.RequestedSeekMonitor({ time: 1 }));
      s.send(EditorMessage.BuiltMonitorProgram({ program: { ...program } }));
      assert.strictEqual(s.model.time, 1);
      s.expectNone();
    }),
  );

  it.effect("selects a sentence and its scene, with the playhead at its start", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(EditorMessage.SelectedTimelineLine({ line: 3 }));
      assert.deepInclude(s.model, { selectedLine: 3, selectedScene: 3, time: 12 });
    }),
  );

  it.effect("brings a field clicked on the picture into view", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(
        EditorMessage.PickedMonitorTarget({ scene: 1, edit: "code", line: 2 }),
      );
      assert.deepStrictEqual(s.model.picked, { scene: 1, edit: "code", line: 2 });
      assert.strictEqual(s.model.selectedScene, 1);
      s.expectNone();

      s.send(EditorMessage.PickedMonitorTarget({ scene: 0 }));
      assert.isNull(s.model.picked);
    }),
  );

  it.effect("selects a thing from the layers list, and shows one where it is seen", () =>
    Effect.gen(function* () {
      const s = (yield* start({ selectedScene: 1, time: 1, playing: true })).send(
        EditorMessage.PickedLayer({ place: "item:box" }),
      );
      assert.deepStrictEqual(s.model.picked, { scene: 1, edit: "item:box", quiet: true });
      assert.strictEqual(s.model.time, 1);

      s.send(EditorMessage.RequestedShowLayer({ place: "item:word", time: 2.5 }));
      assert.deepStrictEqual(s.model.picked, { scene: 1, edit: "item:word", quiet: true });
      assert.strictEqual(s.model.time, 2.5);
      assert.isFalse(s.model.playing);
      s.expectNone();
    }),
  );

  it.effect("keeps the media panel open while things are selected, and opens it for the tool", () =>
    Effect.gen(function* () {
      const s = (yield* start({ tab: "edit" })).send(EditorMessage.RequestedMediaTabMonitor());
      assert.strictEqual(s.model.tab, "media");
      s.expectExact(writePreference(Preference.tab, "media"));
      wrote(s).send(EditorMessage.RequestedPickMedia({ place: "item:image" }));
      assert.deepStrictEqual(s.model.picked, { scene: 0, edit: "item:image", quiet: true });
      s.send(EditorMessage.SelectedOutlineScene({ index: 1 }));
      assert.strictEqual(s.model.tab, "media");
      s.expectNone();
    }),
  );

  it.effect("keeps a line of code bright on Option-click, and lets it dim again", () =>
    Effect.gen(function* () {
      const code: SceneData = { type: "code", lang: "ts", code: "a\nb\nc", say: "Code." };
      const model = opened(vapor);
      const draft = {
        ...model.draft!,
        parts: [{ ...model.draft!.parts[0]!, scenes: [code] }, ...model.draft!.parts.slice(1)],
      };
      const altClick = EditorMessage.PickedMonitorTarget({
        scene: 0,
        edit: "code",
        line: 2,
        alt: true,
      });
      const s = (yield* start({ draft })).send(altClick);
      assert.deepStrictEqual(s.model.draft!.parts[0]!.scenes[0]!.focus, [2]);
      assert.strictEqual(s.model.saving._tag, "Changed");

      s.send(altClick);
      assert.notProperty(s.model.draft!.parts[0]!.scenes[0]!, "focus");
    }),
  );

  it.effect("goes to the next scene with a problem or a tip, wrapping around", () =>
    Effect.gen(function* () {
      const advised = stateOf("vapor", undefined, { advice: ["Scene 1: a card"] });
      const s = (yield* start(
        { selectedScene: 1, problems: ["Scene 3: too long"] },
        opened(advised),
      )).send(EditorMessage.ClickedNextToFix());
      assert.strictEqual(s.model.selectedScene, 2);
      s.send(EditorMessage.ClickedNextToFix());
      assert.strictEqual(s.model.selectedScene, 0);
    }),
  );

  it.effect("switches the panel from the tabs and by key", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(EditorMessage.ClickedChatTab());
      assert.strictEqual(s.model.tab, "chat");
      wrote(s).subscription(KEYS, EditorMessage.PressedShortcut({ id: "switchPanel" }));
      assert.strictEqual(s.model.tab, "edit");
      wrote(s);
    }),
  );

  it.effect("opens the tab an arrow moves to on the tabs, and moves the focus to it", () =>
    Effect.gen(function* () {
      const s = (yield* start({ tab: "edit" })).send(
        EditorMessage.PressedTabsKey({ tab: "transitions" }),
      );
      assert.strictEqual(s.model.tab, "transitions");
      s.expectExact(writePreference(Preference.tab, "transitions"), HtmlCommand.Focus);
      wrote(s).resolve(HtmlCommand.Focus, { found: true });
    }),
  );

  it.effect("moves the focus to the next or the previous region on F6 and Shift+F6", () =>
    Effect.gen(function* () {
      const s = (yield* start()).subscription(
        KEYS,
        EditorMessage.PressedShortcut({ id: "nextRegion" }),
      );
      s.expectExact(FocusRegion.make({ by: 1 })).resolve(FocusRegion, Component.noop);
      s.subscription(KEYS, EditorMessage.PressedShortcut({ id: "previousRegion" }));
      s.expectExact(FocusRegion.make({ by: -1 })).resolve(FocusRegion, Component.noop);
      assert.strictEqual(s.model.selectedScene, 0);
    }),
  );
});

describe("the playhead", () => {
  it.effect("plays, and selects the scene under the playhead when it stops", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(EditorMessage.RequestedToggleMonitor());
      assert.isTrue(s.model.playing);
      s.send(EditorMessage.AdvancedMonitor({ time: 9 })).send(
        EditorMessage.RequestedToggleMonitor(),
      );
      assert.deepInclude(s.model, { playing: false, selectedScene: 2, time: 9 });
    }),
  );

  it.effect("stops at the end on the last scene", () =>
    Effect.gen(function* () {
      const s = (yield* start({ playing: true, time: 16 })).send(EditorMessage.ReachedMonitorEnd());
      assert.deepInclude(s.model, { playing: false, selectedScene: 3 });
    }),
  );

  it.effect("steps by frames, snapped to a frame and kept inside the video", () =>
    Effect.gen(function* () {
      const s = (yield* start({ time: 1 })).send(EditorMessage.RequestedStepMonitor({ frames: 1 }));
      assert.strictEqual(s.model.time, (FPS + 1) / FPS);
      s.subscription(KEYS, EditorMessage.PressedShortcut({ id: "tenBack" }));
      assert.strictEqual(s.model.time, (FPS - 9) / FPS);
      s.send(EditorMessage.RequestedStepMonitor({ frames: -100 }));
      assert.strictEqual(s.model.time, 0);
    }),
  );

  it.effect("jumps to the next scene, where it is complete, and opens it", () =>
    Effect.gen(function* () {
      const s = (yield* start({ time: 5, tab: "chat" })).send(
        EditorMessage.RequestedJumpMonitor({ by: 1 }),
      );
      assert.deepInclude(s.model, { selectedScene: 2, tab: "edit" });
      assert.strictEqual(s.model.time, sceneEndTime(program, 2));
      wrote(s).send(EditorMessage.RequestedJumpMonitor({ by: 9 }));
      assert.strictEqual(s.model.selectedScene, 3);
    }),
  );

  it.effect("seeks within the video, to its start and to its end", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(EditorMessage.RequestedSeekTimeline({ time: 99 }));
      assert.strictEqual(s.model.time, 16);
      s.subscription(KEYS, EditorMessage.PressedShortcut({ id: "start" }));
      assert.strictEqual(s.model.time, 0);
      s.subscription(KEYS, EditorMessage.PressedShortcut({ id: "end" }));
      assert.strictEqual(s.model.time, 16);
      s.send(EditorMessage.RequestedSeekMonitor({ time: -3 }));
      assert.strictEqual(s.model.time, 0);
    }),
  );

  it.effect("stays at 0 before the picture is built, and follows the program once it is", () =>
    Effect.gen(function* () {
      const s = (yield* start({ program: null })).send(
        EditorMessage.RequestedSeekMonitor({ time: 5 }),
      );
      assert.strictEqual(s.model.time, 0);
      s.send(EditorMessage.BuiltMonitorProgram({ program })).send(
        EditorMessage.RequestedSeekMonitor({ time: 5 }),
      );
      assert.strictEqual(s.model.time, 5);
    }),
  );

  it.effect("plays from a scene the menu names", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(
        EditorMessage.ChoseOutlineMenu({ does: { _tag: "PlayFrom", scene: 2 } }),
      );
      assert.deepInclude(s.model, { playing: true, time: 8, selectedScene: 2 });
    }),
  );

  it.effect("switches the picture between the wide video and the tall Short", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(EditorMessage.ClickedTall());
      assert.isTrue(s.model.tallView);
      s.subscription(KEYS, EditorMessage.PressedShortcut({ id: "shape" }));
      assert.isFalse(s.model.tallView);
    }),
  );
});

describe("the keys", () => {
  it.effect("listen while nothing else has them", () =>
    Effect.gen(function* () {
      assert.include((yield* start()).subscriptions, KEYS);
      const busy: ReadonlyArray<Partial<EditorModel>> = [
        { recording: 0 },
        { drafting: { ...closed.drafting, creating: true } },
        { touring: true },
        {
          showRendered: true,
          state: stateOf("vapor", undefined, { rendered: 3 }),
        },
      ];
      for (const patch of busy) assert.notInclude((yield* start(patch)).subscriptions, KEYS);
    }),
  );

  it.effect("open the palette, the shortcuts and the settings, and close them again", () =>
    Effect.gen(function* () {
      const s = (yield* start())
        .subscription(KEYS, EditorMessage.PressedShortcut({ id: "palette" }))
        .subscription(KEYS, EditorMessage.PressedShortcut({ id: "shortcuts" }))
        .send(EditorMessage.PressedShortcut({ id: "settings" }));
      assert.deepInclude(s.model, { paletteOpen: true, shortcutsOpen: true, settingsOpen: true });
      s.send(EditorMessage.PressedShortcut({ id: "palette" }))
        .send(EditorMessage.RequestedCloseShortcuts())
        .send(EditorMessage.RequestedCloseVideoSettings());
      assert.deepInclude(s.model, {
        paletteOpen: false,
        shortcutsOpen: false,
        settingsOpen: false,
      });
    }),
  );

  it.effect("undo and redo as jobs", () =>
    Effect.gen(function* () {
      const s = (yield* start()).subscription(KEYS, EditorMessage.PressedShortcut({ id: "undo" }));
      s.expectExact(RunJob.make({ name: "vapor", job: Job.Undo() }));
      s.resolve(RunJob, EditorMessage.FailedRunJob({ message: "x" }));
    }),
  );
});

describe("the palette", () => {
  it.effect("opens a scene, a video or an action", () =>
    Effect.gen(function* () {
      const s = (yield* start())
        .send(EditorMessage.ClickedPaletteButton())
        .send(EditorMessage.RanPaletteItem({ run: { _tag: "Scene", index: 3 } }));
      assert.strictEqual(s.model.selectedScene, 3);
      s.send(EditorMessage.RanPaletteItem({ run: { _tag: "Action", id: "newVideo" } }));
      assert.isTrue(s.model.drafting.creating);
      s.send(EditorMessage.RanPaletteItem({ run: { _tag: "Video", name: "intro" } }));
      s.expectExact(RunJob.make({ name: "vapor", job: Job.Load({ name: "intro" }) }));
      s.resolve(RunJob, EditorMessage.FailedRunJob({ message: "x" }));
      s.send(EditorMessage.RequestedClosePalette());
      assert.isFalse(s.model.paletteOpen);
    }),
  );
});

describe("the tour", () => {
  const fresh = (patch: Partial<EditorModel> = {}) => start({ tourSeen: false, ...patch });

  it.effect("starts by itself once a video is open and nothing waits for you", () =>
    Effect.gen(function* () {
      const s = yield* fresh();
      assert.include(s.subscriptions, "tour");
      s.subscription("tour", EditorMessage.ReadyForTour());
      assert.isTrue(s.model.touring);
      assert.notInclude(s.subscriptions, "tour");

      s.send(EditorMessage.EndedTour());
      assert.deepInclude(s.model, { touring: false, tourSeen: true });
      s.expectExact(writePreference(Preference.tourSeen, true));
      wrote(s);
      assert.notInclude(s.subscriptions, "tour");
    }),
  );

  it.effect("waits while there is no video, a dialog is open or a draft waits", () =>
    Effect.gen(function* () {
      const waiting: ReadonlyArray<EditorModel> = [
        { ...closed, tourSeen: false },
        { ...opened(vapor), tourSeen: false, paletteOpen: true },
        { ...opened(vapor), tourSeen: false, recording: 1 },
        {
          ...opened(vapor),
          tourSeen: false,
          drafting: { ...closed.drafting, phase: DraftPhase.Waiting() },
        },
      ];
      for (const model of waiting)
        assert.notInclude((yield* start({}, model)).subscriptions, "tour");
    }),
  );

  it.effect("starts from the shortcuts sheet", () =>
    Effect.gen(function* () {
      const s = (yield* start({ shortcutsOpen: true })).send(
        EditorMessage.RequestedTourShortcuts(),
      );
      assert.deepInclude(s.model, { touring: true, shortcutsOpen: false });
      s.send(EditorMessage.RequestedCloseTour());
      assert.isFalse(s.model.touring);
    }),
  );
});

describe("the panels", () => {
  it("start at the remembered sizes, within their limits", () => {
    const model = initialModel({
      ...props,
      initialPreferences: {
        ...props.initialPreferences,
        sceneListWidth: 9999,
        inspectorWidth: 400,
        timelineHeight: null,
      },
    });
    assert.deepInclude(model, { sceneListWidth: 520, inspectorWidth: 400, timelineHeight: 300 });
  });

  it.effect("follow what their edges ask for", () =>
    Effect.gen(function* () {
      const s = (yield* start())
        .send(EditorMessage.RequestedSizeSceneList({ size: 360 }))
        .send(EditorMessage.RequestedSizeInspector({ size: 420 }))
        .send(EditorMessage.RequestedSizeTimeline({ size: 240 }));
      assert.deepInclude(s.model, {
        sceneListWidth: 360,
        inspectorWidth: 420,
        timelineHeight: 240,
      });
    }),
  );
});

describe("the usability fixes of the script list and the picture", () => {
  it.effect(
    "a sentence typed in the script list selects its scene and changes it as the form does",
    () =>
      Effect.gen(function* () {
        const s = (yield* start()).send(
          EditorMessage.EditedOutlineSentence({ scene: 2, sentence: 0, text: "Changed here." }),
        );
        assert.strictEqual(s.model.selectedScene, 2);
        assert.strictEqual(s.model.draft!.parts[1]!.scenes[0]!.say, "Changed here.");
        assert.notStrictEqual(s.model.saving._tag, "Saved");
      }),
  );

  it.effect("selecting the scene the playhead is in leaves the playhead where it is", () =>
    Effect.gen(function* () {
      // Scene 1 runs from 4 s to 8 s.
      const s = (yield* start({ time: 6.5 })).send(
        EditorMessage.SelectedOutlineScene({ index: 1 }),
      );
      assert.strictEqual(s.model.time, 6.5);
      assert.strictEqual(s.model.selectedScene, 1);
    }),
  );

  it.effect("an ⌥-click on a terminal says that only code and file trees highlight lines", () =>
    Effect.gen(function* () {
      const terminal: SceneData = {
        type: "blocks",
        blocks: [{ id: "t", block: "terminal", lines: ["$ ls"] }],
        steps: [{ say: "One." }],
      };
      const model = opened(vapor);
      const draft = updateSceneAt(model.draft!, 1, () => terminal);
      const s = (yield* start({ time: 5 }, { ...model, draft })).send(
        EditorMessage.PickedMonitorTarget({ scene: 1, edit: "block:t:lines", line: 1, alt: true }),
      );
      assert.strictEqual(
        s.model.notices.at(-1)?.notice.title,
        "A terminal has no lines to highlight",
      );
      assert.deepStrictEqual(s.model.draft, draft);
      assert.strictEqual(s.model.time, 5);
      assert.strictEqual(s.model.notices.at(-1)?.notice.tone, "tip");
      // It is about that scene: selecting another one takes it away.
      s.send(EditorMessage.SelectedOutlineScene({ index: 0 }));
      assert.deepStrictEqual(s.model.notices, []);
    }),
  );

  it.effect("an ⌥-click on a line of code shows it glowing, says where, and shows its move", () =>
    Effect.gen(function* () {
      const code: SceneData = {
        type: "blocks",
        blocks: [{ id: "c", block: "code", code: "a\nb\nc" }],
        steps: [{ say: "One." }],
      };
      const model = opened(vapor);
      const draft = updateSceneAt(model.draft!, 1, () => code);
      const s = (yield* start({ time: 4.1 }, { ...model, draft })).send(
        EditorMessage.PickedMonitorTarget({ scene: 1, edit: "block:c:code", line: 2, alt: true }),
      );
      assert.deepStrictEqual(s.model.draft!.parts[0]!.scenes[1]!.steps, [
        { say: "One.", moves: [{ on: "c", do: "highlight", lines: [2] }] },
      ]);
      // Scene 1 starts at 4 s: the highlight of the first sentence waits 0.6 s and takes 0.3 s.
      assert.closeTo(s.model.time, 4.9 + 1 / 30, 0.001);
      assert.deepInclude(s.model.notices.at(-1)!.notice, {
        tone: "done",
        title: "Line 2 highlighted while sentence 1 plays",
      });
      s.expectExact(RevealMove.make({ step: 0, index: 0 })).resolve(
        RevealMove.make({ step: 0, index: 0 }),
        Component.noop,
      );
    }),
  );
});

describe("focused playback", () => {
  it.effect("keeps a loop through layout changes and releases it on scrub", () =>
    Effect.gen(function* () {
      const s = (yield* start({ selectedScene: 1, time: 6 })).send(EditorMessage.ClickedLoop());
      assert.deepInclude(s.model, { playing: true, time: 4, preview: "loop" });
      s.send(EditorMessage.ChoseWorkspace({ workspace: "timing" }));
      assert.deepInclude(s.model, {
        hideScript: false,
        hideInspector: true,
        selectedScene: 1,
        preview: "loop",
        time: 4,
      });
      wrote(s).send(EditorMessage.RequestedSeekTimeline({ time: 10 }));
      assert.deepInclude(s.model, { preview: "off", time: 10 });
    }),
  );
  it.effect("replays one sentence, then releases the range", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(EditorMessage.PlayedSentence({ line: 2 }));
      assert.deepInclude(s.model, {
        selectedScene: 2,
        selectedLine: 2,
        time: 8,
        playing: true,
        preview: "once",
      });
      s.send(EditorMessage.ReachedMonitorEnd());
      assert.deepInclude(s.model, { preview: "off", playing: false });
    }),
  );
});
