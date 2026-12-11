import { Component } from "@effect/ui";
import { Story } from "@effect/ui/testing";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import type { DraftVideo } from "./domain/Draft.ts";
import type { Program } from "./domain/State.ts";
import { carriedOf } from "./Media.logic.ts";
import { Preference, WritePreference, writePreference } from "./services/Preferences.ts";
import { FIT, postsFor, type FrameState } from "./Monitor.logic.ts";
import {
  BuildProgram,
  draftKey,
  MonitorEvents,
  MonitorMessage,
  type MonitorModel,
  MonitorNoDeps,
  type MonitorProps,
  shapeKey,
  WaitBeforeBuild,
} from "./Monitor.ts";

const version = (html: string, total = 10): Program => ({
  html,
  total,
  scenes: [
    { start: 0, duration: 4, type: "shot" },
    { start: 4, duration: total - 4, type: "statement" },
  ],
  clips: [],
});
const OLD = version("old", 8);
const NEW = version("new", 12);

const video: DraftVideo = {
  title: "Fixture",
  parts: [
    {
      name: "Part",
      scenes: [
        { type: "shot", say: "One.", label: "Docs" },
        { type: "code", say: "Two.", code: "const a = 1\nconst b = 2" },
      ],
    },
  ],
};
const edit = (n: number): DraftVideo => ({ ...video, title: `Fixture ${n}` });

const props: MonitorProps = {
  name: "intro",
  video,
  time: 4,
  playing: false,
  selectedScene: 0,
  tall: false,
  voice: "",
};

const built = (program: Program) => MonitorMessage.SucceededBuildProgram({ program });
const loaded = (frame: 0 | 1) => MonitorMessage.LoadedPage({ frame });
const edited = (n: number) =>
  MonitorMessage.ChangedDraft({
    key: draftKey({ ...props, video: edit(n) }),
    shape: shapeKey(props),
  });
const waited = MonitorMessage.CompletedWaitBeforeBuild();

// OLD is on screen in frame 0, and nothing newer is on the way.
const showingOld: MonitorModel = {
  shown: OLD,
  front: 0,
  version: 1,
  pages: ["old", ""],
  next: null,
  failed: "",
  asked: draftKey(props),
  shape: shapeKey(props),
  field: null,
  zooming: null,
  tip: null,
  tool: "select",
  keying: false,
  refused: { count: 0, places: [] },
  also: { scene: -1, primary: "", places: [] },
  clipboard: [],
  copiedFrom: -1,
  nudged: { count: 0, scene: -1, places: [], dx: 0, dy: 0 },
  nudging: null,
  arrowsTaken: false,
  menu: null,
  menuOpen: false,
  view: FIT,
  aligning: false,
  coloring: false,
  guides: "off",
  trail: null,
  snap: true,
  snaps: null,
  building: false,
  flash: null,
  flashWaiting: null,
};

// The frames' state for a model and props, as the view passes it to `DriveFrames`.
const frames = (model: MonitorModel, at: Partial<FrameState> = {}): FrameState => ({
  front: model.front,
  version: model.version,
  total: model.shown?.total ?? 0,
  time: props.time,
  playing: props.playing,
  picked: null,
  also: [],
  tool: "select",
  refused: model.refused,
  nudged: model.nudged,
  view: model.view,
  record: null,
  snap: "on",
  flash: model.flash,
  ...at,
});

describe("the first picture", () => {
  it.effect("builds at once, loads it in the back frame and shows it when it is ready", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, props);
      s.expectExact(BuildProgram.make({ name: "intro", draft: video, format: "wide" }));
      const before = s.model;

      s.resolve(BuildProgram, built(NEW));
      assert.deepStrictEqual(s.model.pages, ["", "new"]);
      assert.isNull(s.model.shown);

      s.send(loaded(1)).emitted(MonitorEvents.Built({ program: NEW }));
      assert.deepStrictEqual(s.model.shown, NEW);
      assert.strictEqual(s.model.front, 1);
      assert.isNull(s.model.next);
      // The old front frame stops; the new one picks up at the playhead.
      assert.deepStrictEqual(postsFor(frames(before), frames(s.model), []), [
        { frame: 0, message: { type: "pause" } },
        { frame: 1, message: { type: "seek", time: 4 } },
      ]);
    }),
  );

  it.effect("builds the tall Short when the picture is tall", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, { ...props, tall: true });
      s.expectExact(BuildProgram.make({ name: "intro", draft: video, format: "tall" }));
      s.resolve(BuildProgram, built(NEW));
    }),
  );
});

describe("the outline of the agent's change", () => {
  const flash = { id: 1, scene: 1, marks: ["code"] };

  it.effect("waits for the picture that shows the change, then is told to its frame", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, props);
      const changed = { ...props, video: edit(1), flash };
      s.given(showingOld).props(changed);
      s.send(MonitorMessage.ReceivedFlash());
      s.send(
        MonitorMessage.ChangedDraft({ key: draftKey(changed), shape: shapeKey(changed) }),
      ).expectExact(WaitBeforeBuild);
      assert.isNull(s.model.flash);
      assert.deepStrictEqual(s.model.flashWaiting, flash);

      s.resolve(WaitBeforeBuild, waited).resolve(BuildProgram, built(NEW));
      const before = s.model;
      s.send(loaded(1)).emitted(MonitorEvents.Built({ program: NEW }));
      assert.deepStrictEqual(s.model.flash, flash);
      assert.isNull(s.model.flashWaiting);
      assert.deepStrictEqual(
        postsFor(frames(before), frames(s.model), []).map(({ message }) => message.type),
        ["pause", "seek", "flash"],
      );
    }),
  );

  it.effect("is outlined at once when the picture already shows the change", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, props);
      s.given(showingOld).props({ ...props, flash });
      s.send(MonitorMessage.ReceivedFlash());
      assert.deepStrictEqual(s.model.flash, flash);
    }),
  );
});

describe("building after an edit", () => {
  it.effect("listens for the draft by a key of the draft and the shape", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, props);
      s.resolve(BuildProgram, built(NEW));
      const drafts = () => s.subscriptions.filter((key) => key.startsWith("draft:"));
      assert.deepStrictEqual(drafts(), [`draft:${JSON.stringify(draftKey(props))}`]);
      s.props({ ...props, video: edit(1) });
      assert.deepStrictEqual(drafts(), [
        `draft:${JSON.stringify(draftKey({ ...props, video: edit(1) }))}`,
      ]);
    }),
  );

  it.effect("builds again when the voice changed, though the script did not", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, props);
      s.resolve(BuildProgram, built(NEW));
      // A take was recorded: the same script, another voice.
      const recorded = { ...props, voice: "vapor:recorded4truetrue" };
      s.props(recorded);
      assert.notStrictEqual(draftKey(recorded), draftKey(props));
      assert.deepStrictEqual(
        s.subscriptions.filter((key) => key.startsWith("draft:")),
        [`draft:${JSON.stringify(draftKey(recorded))}`],
      );
    }),
  );

  it.effect("waits for a pause before it builds", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, props);
      s.given(showingOld).send(edited(1)).expectExact(WaitBeforeBuild);
      s.resolve(WaitBeforeBuild, waited).expectExact(BuildProgram);
      s.resolve(BuildProgram, built(NEW));
    }),
  );

  it.effect("does nothing for the draft it already asked for", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, props);
      s.given(showingOld)
        .send(MonitorMessage.ChangedDraft({ key: draftKey(props), shape: shapeKey(props) }))
        .expectNone();
    }),
  );

  it.effect("starts the pause again on each edit, so typing is one build", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, props);
      s.given(showingOld).send(edited(1)).send(edited(2)).send(edited(3));
      assert.deepStrictEqual(
        s.interrupted.map(({ name }) => name),
        ["WaitBeforeBuild", "WaitBeforeBuild"],
      );
      s.expectExact(WaitBeforeBuild).resolve(WaitBeforeBuild, waited);
      s.resolve(BuildProgram, built(NEW));
    }),
  );

  it.effect("keeps the old picture until the new one is ready", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, props);
      s.given(showingOld)
        .send(edited(1))
        .resolve(WaitBeforeBuild, waited)
        .resolve(BuildProgram, built(NEW));
      assert.deepStrictEqual(s.model.shown, OLD);
      assert.strictEqual(s.model.front, 0);
      assert.deepStrictEqual(s.model.pages, ["old", "new"]);
      assert.deepStrictEqual(s.model.next, NEW);
    }),
  );

  it.effect("drops a build that is still going when a newer one starts", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, props);
      s.given(showingOld).send(edited(1)).resolve(WaitBeforeBuild, waited);
      s.send(edited(2)).resolve(WaitBeforeBuild, waited);
      assert.deepStrictEqual(
        s.interrupted.map(({ name }) => name),
        ["monitor/BuildProgram"],
      );
      s.expectExact(BuildProgram).resolve(BuildProgram, built(NEW));
    }),
  );

  it.effect("builds the draft as it is when the pause ends", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, props);
      s.given(showingOld)
        .props({ ...props, video: edit(1) })
        .send(edited(1))
        .resolve(WaitBeforeBuild, waited)
        .expectExact(BuildProgram.make({ name: "intro", draft: edit(1), format: "wide" }))
        .resolve(BuildProgram, built(NEW));
    }),
  );

  it.effect("lets a newer finished build take the place of one still loading", () =>
    Effect.gen(function* () {
      const newest = version("newest");
      const s = yield* Story.make(MonitorNoDeps, props);
      s.given({ ...showingOld, next: NEW, pages: ["old", "new"] })
        .send(built(newest))
        .send(loaded(1))
        .emitted(MonitorEvents.Built({ program: newest }));
      assert.deepStrictEqual(s.model.shown, newest);
    }),
  );
});

describe("a build that fails", () => {
  it.effect("keeps the last good picture and says why", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, props);
      s.given(showingOld)
        .send(edited(1))
        .resolve(WaitBeforeBuild, waited)
        .resolve(
          BuildProgram,
          MonitorMessage.FailedBuildProgram({ message: "line 3 is too long" }),
        );
      assert.strictEqual(s.model.failed, "line 3 is too long");
      assert.deepStrictEqual(s.model.shown, OLD);
      assert.deepStrictEqual(s.model.pages, ["old", ""]);
    }),
  );

  it.effect("clears the reason once a build works again", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, props);
      s.given({ ...showingOld, failed: "broken" }).send(built(NEW));
      assert.strictEqual(s.model.failed, "");
    }),
  );
});

describe("switching between the wide video and the tall Short", () => {
  it.effect("builds at once and drops a pause that is still waiting", () =>
    Effect.gen(function* () {
      const tall = { ...props, tall: true };
      const s = yield* Story.make(MonitorNoDeps, props);
      s.given(showingOld)
        .send(edited(1))
        .props(tall)
        .send(MonitorMessage.ChangedDraft({ key: draftKey(tall), shape: shapeKey(tall) }));
      assert.deepStrictEqual(
        s.interrupted.map(({ name }) => name),
        ["WaitBeforeBuild"],
      );
      s.expectExact(BuildProgram.make({ name: "intro", draft: video, format: "tall" }));
      s.resolve(BuildProgram, built(NEW));
    }),
  );
});

describe("a frame that reports it is ready", () => {
  it.effect("does nothing when no new version waits", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, props);
      s.given(showingOld).send(loaded(1)).expectNone();
      assert.deepStrictEqual(s.model, showingOld);
    }),
  );

  it.effect("does nothing when it is the front frame", () =>
    Effect.gen(function* () {
      const loading: MonitorModel = { ...showingOld, next: NEW, pages: ["old", "new"] };
      const s = yield* Story.make(MonitorNoDeps, props);
      s.given(loading).send(loaded(0)).expectNone();
      assert.deepStrictEqual(s.model, loading);
    }),
  );

  it.effect("keeps the playhead inside a version that got shorter", () =>
    Effect.gen(function* () {
      const short = version("short", 2);
      const s = yield* Story.make(MonitorNoDeps, props);
      s.given({ ...showingOld, next: short })
        .send(loaded(1))
        .emitted(MonitorEvents.Built({ program: short }));
      assert.deepInclude(postsFor(frames(showingOld), frames(s.model), []), {
        frame: 1,
        message: { type: "seek", time: 2 },
      });
    }),
  );

  it.effect("marks what is picked on the new version", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, props);
      s.given({ ...showingOld, next: NEW })
        .send(loaded(1))
        .emitted(MonitorEvents.Built({ program: NEW }));
      const picked = { scene: 2, edit: "text" };
      assert.deepInclude(
        postsFor(frames(showingOld, { picked }), frames(s.model, { picked }), []),
        { frame: 1, message: { type: "pick", scene: 2, edit: "text", also: [] } },
      );
    }),
  );
});

describe("playing through a rebuild", () => {
  it.effect("plays the new version on when the old one was playing", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, { ...props, playing: true });
      s.given({ ...showingOld, next: NEW })
        .send(loaded(1))
        .emitted(MonitorEvents.Built({ program: NEW }));
      const posts = postsFor(
        frames(showingOld, { playing: true }),
        frames(s.model, { playing: true }),
        [],
      );
      assert.deepStrictEqual(posts.at(-1), { frame: 1, message: { type: "play" } });
    }),
  );

  it.effect("stays paused when the old one was paused", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, props);
      s.given({ ...showingOld, next: NEW })
        .send(loaded(1))
        .emitted(MonitorEvents.Built({ program: NEW }));
      assert.notDeepInclude(postsFor(frames(showingOld), frames(s.model), []), {
        frame: 1,
        message: { type: "play" },
      });
    }),
  );
});

describe("the owner's playhead", () => {
  it.effect("reports each time the front frame reports while it plays", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, { ...props, playing: true });
      s.given(showingOld)
        .send(MonitorMessage.ReportedTime({ time: 4.02 }))
        .emitted(MonitorEvents.Advanced({ time: 4.02 }));
    }),
  );

  it.effect("says nothing about the time while it stands still", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, props);
      s.given(showingOld)
        .send(MonitorMessage.ReportedTime({ time: 4 }))
        .expectNone();
      assert.deepStrictEqual(s.current.emitted, []);
    }),
  );

  it.effect("tells the owner when playback stopped at the end", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, { ...props, playing: true });
      s.given(showingOld)
        .send(MonitorMessage.ReportedPlaying({ playing: true }))
        .send(MonitorMessage.ReportedPlaying({ playing: false }))
        .emitted(MonitorEvents.ReachedEnd());
    }),
  );

  it.effect("does not call a pause the owner asked for the end", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, props);
      s.given(showingOld).send(MonitorMessage.ReportedPlaying({ playing: false }));
      assert.deepStrictEqual(s.current.emitted, []);
    }),
  );

  it("seeks the front frame when the paused playhead moves", () => {
    assert.deepStrictEqual(postsFor(frames(showingOld), frames(showingOld, { time: 6 }), []), [
      { frame: 0, message: { type: "seek", time: 6 } },
    ]);
  });

  it("does not seek to a time the frame itself reported", () => {
    const playing = frames(showingOld, { playing: true });
    assert.deepStrictEqual(postsFor(playing, { ...playing, time: 4.5 }, [4.48, 4.5]), []);
  });

  it("starts and stops the front frame with the owner's playback", () => {
    const paused = frames(showingOld);
    assert.deepStrictEqual(postsFor(paused, { ...paused, playing: true }, []), [
      { frame: 0, message: { type: "play" } },
    ]);
    assert.deepStrictEqual(postsFor({ ...paused, playing: true }, paused, []), [
      { frame: 0, message: { type: "pause" } },
    ]);
  });
});

describe("the picture", () => {
  it.effect("reports a click as a pick", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, props);
      s.given(showingOld)
        .send(MonitorMessage.ClickedPicture({ scene: 1, edit: "code", line: 2, alt: true }))
        .emitted(MonitorEvents.Picked({ scene: 1, edit: "code", line: 2, quiet: true, alt: true }));
    }),
  );

  it.effect("types into an element and asks for the changed draft", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, { ...props, selectedScene: 1 });
      s.given(showingOld)
        .send(
          MonitorMessage.DoubleClickedPicture({
            scene: 1,
            edit: "code",
            line: 2,
            box: { left: 100, top: 50, width: 120, height: 30 },
            size: 20,
            screen: { width: 800, height: 450 },
          }),
        )
        .emitted(MonitorEvents.Picked({ scene: 1, edit: "code", line: 2, quiet: true }));
      assert.deepInclude(s.model.field, { value: "const b = 2", mono: true, top: 45, width: 260 });

      s.send(MonitorMessage.UpdatedField({ value: "const b = 3" }));
      const [changed] = s.current.emitted;
      if (changed?._tag === "RequestedChange")
        assert.strictEqual(changed.video.parts[0]?.scenes[1]?.code, "const a = 1\nconst b = 3");
      else assert.fail("expected a RequestedChange");
      s.emitted(changed);

      s.send(MonitorMessage.PressedFieldKey({ key: "Enter" }));
      assert.isNull(s.model.field);
    }),
  );

  it.effect("does not open a field for something the script does not hold as text", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, props);
      s.given(showingOld).send(
        MonitorMessage.DoubleClickedPicture({
          scene: 0,
          edit: "nothing",
          box: { left: 0, top: 0, width: 10, height: 10 },
          size: 20,
          screen: { width: 800, height: 450 },
        }),
      );
      assert.isNull(s.model.field);
    }),
  );

  it.effect(
    "zooms on a screenshot's region, drags it, and shows the scene complete when done",
    () =>
      Effect.gen(function* () {
        const s = yield* Story.make(MonitorNoDeps, props);
        s.given(showingOld)
          .send(MonitorMessage.ClickedPicture({ scene: 0, edit: "focus", alt: false }))
          .emitted(
            MonitorEvents.Picked({ scene: 0, edit: "focus", quiet: true, alt: false }),
            MonitorEvents.RequestedSeek({ time: 0.52 }),
          );
        assert.strictEqual(s.model.zooming, 0);

        const focus = { x: 0.1, y: 0.2, w: 0.3, h: 0.4 };
        s.send(MonitorMessage.DraggedRegion({ focus }));
        const [changed] = s.current.emitted;
        if (changed?._tag === "RequestedChange")
          assert.deepStrictEqual(changed.video.parts[0]?.scenes[0]?.focus, focus);
        else assert.fail("expected a RequestedChange");
        s.emitted(changed);

        s.send(MonitorMessage.ClickedDoneZooming()).emitted(
          MonitorEvents.RequestedSeek({ time: 3.95 }),
        );
        assert.isNull(s.model.zooming);
      }),
  );
});

describe("a drag on the picture", () => {
  const board: DraftVideo = {
    ...video,
    parts: [
      ...video.parts,
      {
        name: "Board",
        scenes: [
          {
            type: "canvas",
            items: [{ id: "box", is: "rect", x: 0.1, y: 0.2, w: 0.3, h: 0.3 }],
            steps: [{ say: "Three." }],
          },
        ],
      },
    ],
  };
  const onBoard = { ...props, video: board, selectedScene: 2 };
  const dragged = (dx: number) =>
    MonitorMessage.PlacedOnPicture({
      scene: 2,
      place: "item:box",
      dx,
      dy: 0,
      dw: 0,
      dh: 0,
      turn: 0,
    });

  it.effect("asks for the moved item, and the picture keeps showing it until it is built", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, onBoard);
      s.given(showingOld).send(dragged(0.2));
      const [changed] = s.current.emitted;
      if (changed?._tag === "RequestedChange")
        assert.deepInclude(changed.video.parts[1]?.scenes[0]?.items, {
          id: "box",
          is: "rect",
          x: 0.3,
          y: 0.2,
          w: 0.3,
          h: 0.3,
        });
      else assert.fail("expected a RequestedChange");
      s.emitted(changed);
      assert.deepStrictEqual(s.model.refused, showingOld.refused);
    }),
  );

  it.effect("puts a picture dropped from the media panel where it was let go, selected", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, onBoard);
      s.given(showingOld).send(
        MonitorMessage.DroppedPicture({
          scene: 2,
          x: 0.6,
          y: 0.5,
          picture: carriedOf("shots/release.png", 16 / 9),
        }),
      );
      const [changed, picked] = s.current.emitted;
      if (changed?._tag === "RequestedChange")
        assert.deepInclude(changed.video.parts[1]?.scenes[0]?.items, {
          id: "image",
          is: "image",
          x: 0.45,
          y: 0.35,
          w: 0.3,
          h: 0.3,
          image: "shots/release.png",
        });
      else assert.fail("expected a RequestedChange");
      s.emitted(changed, picked!);
      assert.deepStrictEqual(
        picked,
        MonitorEvents.Picked({ scene: 2, edit: "item:image", quiet: true }),
      );
    }),
  );

  it.effect(
    "gives an item dropped on a way in that entrance, and one dropped on a way out a leave",
    () =>
      Effect.gen(function* () {
        const dropped = Effect.fn(function* (how: string) {
          const s = yield* Story.make(MonitorNoDeps, onBoard);
          s.given(showingOld).send(
            MonitorMessage.DroppedEntrance({ scene: 2, place: "item:box", how }),
          );
          const [changed, picked] = s.current.emitted;
          assert.deepStrictEqual(
            picked,
            MonitorEvents.Picked({ scene: 2, edit: "item:box", quiet: true }),
          );
          if (changed?._tag !== "RequestedChange") return assert.fail("expected a RequestedChange");
          s.emitted(changed, picked!);
          return changed.video.parts[1]?.scenes[0]?.steps?.[0]?.moves;
        });
        assert.deepStrictEqual(yield* dropped("fade"), [{ on: "box", do: "enter", how: "fade" }]);
        // The card of a way out carries "out:" in front of its name.
        assert.deepStrictEqual(yield* dropped("out:slide"), [
          { on: "box", do: "leave", how: "slide" },
        ]);
      }),
  );

  it.effect("opens a text placed on the board for typing at once, its words selected", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, onBoard);
      s.given({ ...showingOld, tool: "text" }).send(
        MonitorMessage.DrewOnPicture({
          scene: 2,
          is: "text",
          x: 0.5,
          y: 0.5,
          w: 0,
          h: 0,
          board: { left: 0, top: 0, width: 800, height: 450 },
          screen: { width: 800, height: 450 },
        }),
      );
      const [changed, picked] = s.current.emitted;
      assert.strictEqual(changed?._tag, "RequestedChange");
      s.emitted(changed!, picked!);
      assert.deepStrictEqual(
        picked,
        MonitorEvents.Picked({ scene: 2, edit: "item:text:text", quiet: true }),
      );
      assert.deepInclude(s.model.field, { edit: "item:text:text", value: "Text", mono: false });
      assert.strictEqual(s.model.tool, "select");
    }),
  );

  it.effect("types the words of a rect that has none on a double-click", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, onBoard);
      s.given(showingOld).send(
        MonitorMessage.DoubleClickedPicture({
          scene: 2,
          edit: "item:box",
          box: { left: 80, top: 90, width: 240, height: 135 },
          size: 16,
          screen: { width: 800, height: 450 },
        }),
      );
      assert.deepInclude(s.model.field, { edit: "item:box:text", value: "" });
      s.emitted(MonitorEvents.Picked({ scene: 2, edit: "item:box:text", quiet: true }));
      s.send(MonitorMessage.UpdatedField({ value: "Cache" }));
      const [changed] = s.current.emitted;
      if (changed?._tag !== "RequestedChange") return assert.fail("expected a RequestedChange");
      s.emitted(changed);
      assert.deepInclude(changed.video.parts[1]?.scenes[0]?.items, {
        id: "box",
        is: "rect",
        x: 0.1,
        y: 0.2,
        w: 0.3,
        h: 0.3,
        text: "Cache",
      });
    }),
  );

  it.effect("opens the media panel for the image tool, and draws nothing with it", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, onBoard);
      s.given(showingOld)
        .send(MonitorMessage.PressedToolKey({ tool: "image" }))
        .emitted(MonitorEvents.RequestedMediaTab());
      assert.strictEqual(s.model.tool, "select");
    }),
  );

  it.effect("undoes on the picture a drag too small to change the script", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, onBoard);
      s.given(showingOld).send(dragged(0.00001));
      assert.deepStrictEqual(s.current.emitted, []);
      assert.deepStrictEqual(s.model.refused, { count: 1, places: ["item:box"] });
      assert.deepStrictEqual(postsFor(frames(showingOld), frames(s.model), []), [
        { frame: 0, message: { type: "undo", places: ["item:box"] } },
      ]);
    }),
  );

  it.effect("shows the version it built though the back frame already held that page", () =>
    Effect.gen(function* () {
      // A thing dragged away and back: the build is the page the back frame still holds.
      const s = yield* Story.make(MonitorNoDeps, props);
      s.given({ ...showingOld, pages: ["old", "new"] }).send(built(NEW));
      assert.notStrictEqual(s.model.pages[1], "new");
      assert.include(s.model.pages[1], "new");
      s.send(loaded(1)).emitted(MonitorEvents.Built({ program: NEW }));
    }),
  );
});

describe("the transport bar", () => {
  it.effect("asks the owner and drops what was open on the picture when it plays", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, props);
      s.given({ ...showingOld, zooming: 0 })
        .send(MonitorMessage.ClickedToggle())
        .emitted(MonitorEvents.RequestedToggle())
        .send(MonitorMessage.ClickedStep({ frames: -1 }))
        .emitted(MonitorEvents.RequestedStep({ frames: -1 }))
        .send(MonitorMessage.ClickedJump({ by: 1 }))
        .emitted(MonitorEvents.RequestedJump({ by: 1 }));
      assert.isNull(s.model.zooming);
    }),
  );
});

describe("several things on a canvas", () => {
  const items = [
    { id: "box", is: "rect", x: 0.1, y: 0.2, w: 0.3, h: 0.3 },
    { id: "dot", is: "ellipse", x: 0.6, y: 0.2, w: 0.1, h: 0.1 },
    { id: "word", is: "text", x: 0.5, y: 0.7, w: 0.2, h: 0.07, text: "Hi" },
  ];
  const board: DraftVideo = {
    ...video,
    parts: [
      ...video.parts,
      { name: "Board", scenes: [{ type: "canvas", items, steps: [{ say: "Three." }] }] },
    ],
  };
  const picking = (edit?: string): MonitorProps => ({
    ...props,
    video: board,
    selectedScene: 2,
    ...(edit === undefined ? {} : { picked: { scene: 2, edit, quiet: true } }),
  });
  const shiftClick = (edit: string) =>
    MonitorMessage.ClickedPicture({ scene: 2, edit, alt: false, shift: true });
  // The items of the canvas in the change the step asked for.
  const changed = (emitted: ReadonlyArray<MonitorEvents>) => {
    const change = emitted.find((event) => event._tag === "RequestedChange");
    if (change?._tag !== "RequestedChange") return assert.fail("expected a RequestedChange");
    return change.video.parts[1]!.scenes[0]!.items as ReadonlyArray<Record<string, unknown>>;
  };
  const withBox = { ...showingOld, also: { scene: 2, primary: "item:box", places: ["item:dot"] } };

  it.effect("adds a thing with Shift, keeps the pick, and takes it out again", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, picking("item:box"));
      s.given(showingOld).send(shiftClick("item:dot"));
      assert.deepStrictEqual(s.current.emitted, []);
      assert.deepStrictEqual(s.model.also, { scene: 2, primary: "item:box", places: ["item:dot"] });
      // The picked one taken out: the next one becomes the editor's pick.
      s.send(shiftClick("item:box")).emitted(
        MonitorEvents.Picked({ scene: 2, edit: "item:dot", quiet: true }),
      );
      assert.deepStrictEqual(s.model.also, { scene: 2, primary: "item:dot", places: [] });
    }),
  );

  it.effect("starts again with a click without Shift", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, picking("item:box"));
      s.given(withBox).send(
        MonitorMessage.ClickedPicture({ scene: 2, edit: "item:word:text", alt: false }),
      );
      assert.deepStrictEqual(s.model.also.places, []);
      s.emitted(
        MonitorEvents.Picked({ scene: 2, edit: "item:word:text", alt: false, quiet: true }),
      );
    }),
  );

  it.effect("selects what a box drawn on the board touches", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, picking());
      s.given(showingOld)
        .send(
          MonitorMessage.MarqueedPicture({
            scene: 2,
            places: ["item:dot", "item:word", "item:gone"],
            shift: false,
          }),
        )
        .emitted(MonitorEvents.Picked({ scene: 2, edit: "item:dot", quiet: true }));
      assert.deepStrictEqual(s.model.also, {
        scene: 2,
        primary: "item:dot",
        places: ["item:word"],
      });
    }),
  );

  it.effect("adds what the box touches to the selection with Shift", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, picking("item:box"));
      s.given(showingOld).send(
        MonitorMessage.MarqueedPicture({ scene: 2, places: ["item:word"], shift: true }),
      );
      assert.deepStrictEqual(s.current.emitted, []);
      assert.deepStrictEqual(s.model.also.places, ["item:word"]);
    }),
  );

  it.effect("moves everything dragged together as one change", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, picking("item:box"));
      s.given(withBox).send(
        MonitorMessage.PlacedOnPicture({
          scene: 2,
          place: "item:dot",
          places: ["item:box", "item:dot"],
          dx: 0.1,
          dy: 0,
          dw: 0,
          dh: 0,
          turn: 0,
        }),
      );
      assert.strictEqual(s.current.emitted.length, 1);
      assert.deepStrictEqual(
        changed(s.current.emitted).map((item) => item["x"]),
        [0.2, 0.7, 0.5],
      );
      s.emitted(s.current.emitted[0]!, ...s.current.emitted.slice(1));
    }),
  );

  it.effect("gives every selected item that takes it a look, as one change", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, picking("item:box"));
      s.given(withBox).send(MonitorMessage.ClickedStyle({ key: "dash", value: "on" }));
      assert.strictEqual(s.current.emitted.length, 1);
      assert.deepStrictEqual(
        changed(s.current.emitted).map((item) => item["dash"]),
        [true, true, undefined],
      );
      s.emitted(s.current.emitted[0]!);
    }),
  );

  it.effect("sets the opacity of the selection, and changes nothing a look already has", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, picking("item:word"));
      s.given(showingOld).send(MonitorMessage.ChangedOpacity({ value: "0.4" }));
      assert.deepStrictEqual(
        changed(s.current.emitted).map((item) => item["opacity"]),
        [undefined, undefined, 0.4],
      );
      s.emitted(s.current.emitted[0]!);
      // The text has no fill, and a colour it already has is no change.
      s.send(MonitorMessage.ClickedStyle({ key: "fill", value: "on" }));
      assert.deepStrictEqual(s.current.emitted, []);
      s.send(MonitorMessage.ClickedStyle({ key: "color", value: "ink" }));
      assert.deepStrictEqual(s.current.emitted, []);
    }),
  );

  it.effect("removes everything selected with the delete key", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, picking("item:box"));
      s.given(withBox).send(MonitorMessage.PressedDelete());
      assert.deepStrictEqual(
        changed(s.current.emitted).map((item) => item["id"]),
        ["word"],
      );
      s.emitted(s.current.emitted[0]!, MonitorEvents.Picked({ scene: 2 }));
    }),
  );

  it.effect("pushes the selection by a pixel and shows each push on the picture", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, picking("item:box"));
      s.given(withBox).send(MonitorMessage.PressedNudge({ dx: 1, dy: 0 }));
      assert.deepStrictEqual(
        changed(s.current.emitted).map((item) => item["x"]),
        [0.1005, 0.6005, 0.5],
      );
      s.emitted(s.current.emitted[0]!, ...s.current.emitted.slice(1));
      assert.deepStrictEqual(s.model.nudged, {
        count: 1,
        scene: 2,
        places: ["item:box", "item:dot"],
        dx: 1 / 1920,
        dy: 0,
      });
    }),
  );

  it.effect("works out a run of pushes from where it started, so five pushes are five pixels", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, picking("item:box"));
      s.given(withBox);
      const push = (dx: number, dy: number) => {
        s.send(MonitorMessage.PressedNudge({ dx, dy }));
        const change = s.current.emitted.find((event) => event._tag === "RequestedChange");
        if (change?._tag !== "RequestedChange") return assert.fail("expected a RequestedChange");
        const items = changed(s.current.emitted);
        s.emitted(s.current.emitted[0]!, ...s.current.emitted.slice(1));
        // The editor takes the change, and the next push sees it.
        s.props({ ...picking("item:box"), video: change.video });
        return items;
      };
      for (let i = 0; i < 4; i++) push(1, 0);
      const box = push(1, 0).find((item) => item["id"] === "box")!;
      // Rounded once: 0.1 + 5/1920, where five rounded pushes would make 0.1025.
      assert.strictEqual(box["x"], 0.1026);
      assert.strictEqual(push(0, 10).find((item) => item["id"] === "box")!["y"], 0.2093);
      // Something else changed the scene: the next push starts a run of its own.
      const moved = picking("item:box").video;
      s.props({ ...picking("item:box"), video: moved });
      assert.strictEqual(push(1, 0).find((item) => item["id"] === "box")!["x"], 0.1005);
    }),
  );

  it.effect("copies the selection and pastes it, a little further each time", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, picking("item:box"));
      s.given(withBox).send(MonitorMessage.PressedCopy());
      assert.deepStrictEqual(
        s.model.clipboard.map((item) => item["id"]),
        ["box", "dot"],
      );
      s.send(MonitorMessage.PressedPaste());
      const pasted = changed(s.current.emitted);
      assert.deepStrictEqual(
        pasted.map((item) => [item["id"], item["x"]]),
        [
          ["box", 0.1],
          ["dot", 0.6],
          ["word", 0.5],
          ["box2", 0.14],
          ["dot2", 0.64],
        ],
      );
      assert.deepInclude(
        s.current.emitted,
        MonitorEvents.Picked({ scene: 2, edit: "item:box2", quiet: true }),
      );
      assert.deepStrictEqual(s.model.also, {
        scene: 2,
        primary: "item:box2",
        places: ["item:dot2"],
      });
      assert.deepStrictEqual(
        s.model.clipboard.map((item) => item["x"]),
        [0.14, 0.64],
      );
      s.emitted(s.current.emitted[0]!, ...s.current.emitted.slice(1));
    }),
  );

  it.effect("duplicates the selection in place, and leaves the clipboard alone", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, picking("item:word:text"));
      s.given(showingOld).send(MonitorMessage.PressedDuplicate());
      assert.deepStrictEqual(
        changed(s.current.emitted).map((item) => item["id"]),
        ["box", "dot", "word", "word2"],
      );
      assert.deepStrictEqual(s.model.clipboard, []);
      s.emitted(s.current.emitted[0]!, ...s.current.emitted.slice(1));
    }),
  );

  it.effect("picks a tool by key, and Escape goes back to selecting nothing", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, picking("item:box"));
      s.given(withBox).send(MonitorMessage.PressedToolKey({ tool: "arrow" }));
      assert.strictEqual(s.model.tool, "arrow");
      s.send(MonitorMessage.PressedEscape()).emitted(MonitorEvents.Picked({ scene: 2 }));
      assert.strictEqual(s.model.tool, "select");
      assert.deepStrictEqual(s.model.also.places, []);
    }),
  );

  it.effect("lets go of the others when another scene is selected", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, picking("item:box"));
      s.given(withBox).send(MonitorMessage.ChangedScene({ scene: 2 }));
      assert.deepStrictEqual(s.model.also.places, ["item:dot"]);
      s.send(MonitorMessage.ChangedScene({ scene: 0 }));
      assert.deepStrictEqual(s.model.also.places, []);
    }),
  );

  const rightClick = (place?: string, text?: { edit: string; line?: number }) =>
    MonitorMessage.RightClickedPicture({
      scene: 2,
      ...(place === undefined ? {} : { place }),
      ...(text === undefined
        ? {}
        : { text: { ...text, box: { left: 100, top: 80, width: 60, height: 30 }, size: 20 } }),
      screen: { width: 800, height: 450 },
    });
  const menu = (act: string, how?: string) =>
    MonitorMessage.ChoseMenuItem({
      does: { _tag: "Picture", act, ...(how === undefined ? {} : { how }) } as never,
    });

  it.effect("selects what is right-clicked, unless it is part of the selection", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, picking("item:box"));
      s.given(withBox).send(rightClick("item:dot"));
      // Part of the selection: it all stays selected, and the menu is for all of it.
      assert.deepStrictEqual(s.current.emitted, []);
      assert.deepStrictEqual(s.model.also.places, ["item:dot"]);
      s.send(rightClick("item:word")).emitted(
        MonitorEvents.Picked({ scene: 2, edit: "item:word", quiet: true }),
      );
      assert.deepStrictEqual(s.model.also.places, []);
      assert.strictEqual(s.model.menu?.place, "item:word");
      s.send(MonitorMessage.RequestedOpenMenu());
      assert.isTrue(s.model.menuOpen);
      s.send(MonitorMessage.RequestedCloseMenu());
      assert.isFalse(s.model.menuOpen);
      // The menu keeps what it was opened on while it closes.
      assert.strictEqual(s.model.menu?.place, "item:word");
    }),
  );

  it.effect("acts on everything the menu was opened for, as one change", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, picking("item:box"));
      s.given(withBox).send(rightClick("item:box")).send(menu("front"));
      assert.deepStrictEqual(
        changed(s.current.emitted).map((item) => item["id"]),
        ["word", "box", "dot"],
      );
      s.emitted(s.current.emitted[0]!);
      s.send(menu("color", "good"));
      assert.deepStrictEqual(
        changed(s.current.emitted).map((item) => item["color"]),
        ["good", "good", undefined],
      );
      s.emitted(s.current.emitted[0]!);
    }),
  );

  it.effect(
    "records a colour from the menu as a move while moves are recorded, as the strip does",
    () =>
      Effect.gen(function* () {
        // The board's second sentence starts at 11 seconds, and the playhead is a second into it.
        const twoSteps: DraftVideo = {
          ...board,
          parts: [
            board.parts[0]!,
            {
              name: "Board",
              scenes: [{ type: "canvas", items, steps: [{ say: "Three." }, { say: "Four." }] }],
            },
          ],
        };
        const voice = { src: "", length: 1, volume: 1, rate: 1 };
        const program: Program = {
          html: "board",
          total: 14,
          scenes: [
            { start: 0, duration: 4, type: "shot" },
            { start: 4, duration: 4, type: "code" },
            { start: 8, duration: 6, type: "canvas" },
          ],
          clips: [
            { ...voice, kind: "voice", start: 8.2, line: 2 },
            { ...voice, kind: "voice", start: 11, line: 3 },
          ],
        };
        const keyed = {
          ...withBox,
          shown: program,
          keying: true,
          also: { scene: 2, primary: "item:box", places: [] },
        };
        const at = { ...picking("item:box"), video: twoSteps, time: 12 };
        const recorded = (emitted: ReadonlyArray<MonitorEvents>) => {
          const change = emitted.find((event) => event._tag === "RequestedChange");
          if (change?._tag !== "RequestedChange") return assert.fail("expected a RequestedChange");
          return change.video.parts[1]!.scenes[0]!;
        };
        const strip = yield* Story.make(MonitorNoDeps, at);
        strip.given(keyed).send(MonitorMessage.ClickedStyle({ key: "color", value: "good" }));
        const byStrip = recorded(strip.current.emitted);
        strip.emitted(strip.current.emitted[0]!);
        const s = yield* Story.make(MonitorNoDeps, at);
        s.given(keyed).send(rightClick("item:box")).send(menu("color", "good"));
        const byMenu = recorded(s.current.emitted);
        s.emitted(s.current.emitted[0]!);
        // One way: the same move, and the item keeps its own colour.
        assert.deepStrictEqual(byMenu, byStrip);
        assert.isUndefined((byMenu.items as ReadonlyArray<Record<string, unknown>>)[0]!["color"]);
        assert.deepStrictEqual(byMenu.steps![1]!["moves"], [
          { on: "box", do: "move", after: 0.4, place: { color: "good" } },
        ]);
      }),
  );

  it.effect(
    "records a drag as the route the hand took, follows the playhead and fades the trail",
    () =>
      Effect.gen(function* () {
        // The board's second sentence starts at 11 seconds; the drag begins a second into it.
        const twoSteps: DraftVideo = {
          ...board,
          parts: [
            board.parts[0]!,
            {
              name: "Board",
              scenes: [{ type: "canvas", items, steps: [{ say: "Three." }, { say: "Four." }] }],
            },
          ],
        };
        const voice = { src: "", length: 1, volume: 1, rate: 1 };
        const program: Program = {
          html: "board",
          total: 14,
          scenes: [
            { start: 0, duration: 4, type: "shot" },
            { start: 4, duration: 4, type: "code" },
            { start: 8, duration: 6, type: "canvas" },
          ],
          clips: [
            { ...voice, kind: "voice", start: 8.2, line: 2 },
            { ...voice, kind: "voice", start: 11, line: 3 },
          ],
        };
        const keyed = { ...showingOld, shown: program, keying: true };
        // The playhead moved on with the picture while the box was dragged along an L.
        const s = yield* Story.make(MonitorNoDeps, {
          ...picking("item:box"),
          video: twoSteps,
          time: 14,
        });
        s.given(keyed)
          .send(MonitorMessage.RecordedPath({ time: 12.5, x: 0.25, y: 0.35 }))
          .emitted(MonitorEvents.Advanced({ time: 12.5 }))
          .send(MonitorMessage.RecordedPath({ time: 13, x: 0.55, y: 0.35 }))
          .emitted(MonitorEvents.Advanced({ time: 13 }));
        assert.deepStrictEqual(s.model.trail, {
          points: [
            [0.25, 0.35],
            [0.55, 0.35],
          ],
          live: true,
        });
        const path = [
          { t: 0, dx: 0, dy: 0 },
          { t: 0.5, dx: 0.15, dy: 0 },
          { t: 1, dx: 0.3, dy: 0 },
          { t: 1.5, dx: 0.3, dy: 0.1 },
          { t: 2, dx: 0.3, dy: 0.2 },
        ];
        s.send(
          MonitorMessage.PlacedOnPicture({
            scene: 2,
            place: "item:box",
            dx: 0.3,
            dy: 0.2,
            dw: 0,
            dh: 0,
            turn: 0,
            path,
            from: 12,
          }),
        );
        const change = s.current.emitted.find((event) => event._tag === "RequestedChange");
        if (change?._tag !== "RequestedChange") return assert.fail("expected a RequestedChange");
        assert.deepStrictEqual(change.video.parts[1]!.scenes[0]!.steps![1]!["moves"], [
          { on: "box", do: "move", after: 1, for: 1, place: { x: 0.4, y: 0.2 } },
          { on: "box", do: "move", after: 2, for: 1, place: { x: 0.4, y: 0.4 } },
        ]);
        s.emitted(change);
        // The trail stays to fade; the next recorded drag starts a new one.
        assert.deepStrictEqual(s.model.trail?.live, false);
        s.send(MonitorMessage.RecordedPath({ time: 12, x: 0.1, y: 0.1 })).emitted(
          MonitorEvents.Advanced({ time: 12 }),
        );
        assert.deepStrictEqual(s.model.trail, { points: [[0.1, 0.1]], live: true });
      }),
  );

  it.effect("gives a way in to all of them, and takes a way out away when all have it", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, picking("item:box"));
      const moves = (emitted: ReadonlyArray<MonitorEvents>) => {
        const change = emitted.find((event) => event._tag === "RequestedChange");
        if (change?._tag !== "RequestedChange") return assert.fail("expected a RequestedChange");
        return change.video.parts[1]!.scenes[0]!.steps!.flatMap(
          (step) => (step["moves"] as ReadonlyArray<unknown> | undefined) ?? [],
        );
      };
      s.given(withBox).send(rightClick("item:box")).send(menu("enter", "fade"));
      assert.deepStrictEqual(moves(s.current.emitted), [
        { on: "box", do: "enter", how: "fade" },
        { on: "dot", do: "enter", how: "fade" },
      ]);
      s.emitted(s.current.emitted[0]!);
      const leaving: DraftVideo = {
        ...board,
        parts: [
          board.parts[0]!,
          {
            name: "Board",
            scenes: [
              {
                type: "canvas",
                items,
                steps: [{ say: "Three.", moves: [{ on: "box", do: "leave", how: "fade" }] }],
              },
            ],
          },
        ],
      };
      // One of them goes out with a fade already: it keeps it, and the other gets it.
      s.props({ ...picking("item:box"), video: leaving }).send(menu("exit", "fade"));
      assert.deepStrictEqual(moves(s.current.emitted), [
        { on: "box", do: "leave", how: "fade" },
        { on: "dot", do: "leave", how: "fade" },
      ]);
      s.emitted(s.current.emitted[0]!);
    }),
  );

  it.effect("opens the field over the words of what was right-clicked", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, picking());
      s.given(showingOld)
        .send(rightClick("item:word", { edit: "item:word:text" }))
        .emitted(MonitorEvents.Picked({ scene: 2, edit: "item:word", quiet: true }))
        .send(menu("edit"))
        .emitted(MonitorEvents.Picked({ scene: 2, edit: "item:word:text", quiet: true }));
      assert.strictEqual(s.model.field?.value, "Hi");
      assert.strictEqual(s.model.field?.edit, "item:word:text");
    }),
  );

  it.effect("selects every item from an empty spot of the board", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, picking());
      s.given(showingOld).send(rightClick()).send(menu("selectAll"));
      s.emitted(MonitorEvents.Picked({ scene: 2, edit: "item:box", quiet: true }));
      assert.deepStrictEqual(s.model.also.places, ["item:dot", "item:word"]);
    }),
  );

  it.effect("brings the selection forward by key and lines it up, each as one change", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, picking("item:box"));
      // Already at the back: nothing changes.
      s.given(withBox).send(MonitorMessage.PressedOrder({ order: "back" }));
      assert.deepStrictEqual(s.current.emitted, []);
      s.send(MonitorMessage.PressedOrder({ order: "forward" }));
      assert.deepStrictEqual(
        changed(s.current.emitted).map((item) => item["id"]),
        ["word", "box", "dot"],
      );
      s.emitted(s.current.emitted[0]!);
      // The dot lines up with the bottom of the box: the box around the two.
      s.send(MonitorMessage.ClickedAlign({ align: "bottom" }));
      assert.deepStrictEqual(
        changed(s.current.emitted).map((item) => item["y"]),
        [0.2, 0.4, 0.7],
      );
      s.emitted(s.current.emitted[0]!);
      // Two items cannot be spread out.
      s.send(MonitorMessage.ClickedDistribute({ axis: "x" }));
      assert.deepStrictEqual(s.current.emitted, []);
    }),
  );

  it.effect("zooms around the pointer, closes the menu, and fits again in another scene", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, picking());
      s.given({ ...showingOld, menuOpen: true }).send(
        MonitorMessage.WheeledPicture({
          zoom: true,
          x: 0.25,
          y: 0.25,
          dx: 0,
          dy: -200 * Math.log(2),
          width: 800,
          height: 450,
        }),
      );
      assert.deepStrictEqual(s.model.view, { zoom: 2, x: 0.375, y: 0.375 });
      assert.isFalse(s.model.menuOpen);
      s.send(MonitorMessage.PannedPicture({ dx: 0.1, dy: 0 }));
      assert.strictEqual(s.model.view.x, 0.325);
      s.send(MonitorMessage.PressedZoom({ by: 1 }));
      assert.strictEqual(s.model.view.zoom, 3);
      s.send(MonitorMessage.ChangedScene({ scene: 0 }));
      assert.deepStrictEqual(s.model.view, FIT);
    }),
  );
});

describe("snapping on the picture", () => {
  it.effect("switches snapping with its button and remembers it on this machine", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, props);
      assert.strictEqual(s.model.snap, true);
      s.resolve(BuildProgram, built(NEW))
        .send(MonitorMessage.ClickedSnap())
        .expectHas(writePreference(Preference.snap, false))
        .resolve(WritePreference, Component.noop);
      assert.strictEqual(s.model.snap, false);
    }),
  );

  it.effect("shows what a drag snaps to while it lasts, and nothing once it is let go", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, props);
      const guide = { axis: "x" as const, at: 0.5, from: 0, to: 1 };
      s.resolve(BuildProgram, built(NEW)).send(
        MonitorMessage.SnappedOnPicture({ guides: [guide], gaps: [] }),
      );
      assert.deepStrictEqual(s.model.snaps, { guides: [guide], gaps: [] });
      s.send(MonitorMessage.SnappedOnPicture({ guides: [], gaps: [] }));
      assert.strictEqual(s.model.snaps, null);
    }),
  );
});

describe("the guides over the picture", () => {
  it.effect("steps the guides with G and remembers them on this machine", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, { ...props, initialGuides: "grid" });
      assert.strictEqual(s.model.guides, "grid");
      s.resolve(BuildProgram, built(NEW))
        .send(MonitorMessage.PressedGuides())
        .expectHas(writePreference(Preference.guides, "off"))
        .resolve(WritePreference, Component.noop);
      assert.strictEqual(s.model.guides, "off");
      s.send(MonitorMessage.ClickedGuides())
        .expectHas(writePreference(Preference.guides, "safe"))
        .resolve(WritePreference, Component.noop);
      assert.strictEqual(s.model.guides, "safe");
    }),
  );
});
