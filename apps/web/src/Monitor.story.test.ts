import { Story } from "@effect/ui/testing";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import type { DraftVideo } from "./domain/Draft.ts";
import type { Program } from "./domain/State.ts";
import { postsFor, type FrameState } from "./Monitor.logic.ts";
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
};

// The frames' state for a model and props, as the view passes it to `DriveFrames`.
const frames = (model: MonitorModel, at: Partial<FrameState> = {}): FrameState => ({
  front: model.front,
  version: model.version,
  total: model.shown?.total ?? 0,
  time: props.time,
  playing: props.playing,
  picked: null,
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

describe("building after an edit", () => {
  it.effect("listens for the draft by a key of the draft and the shape", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MonitorNoDeps, props);
      s.resolve(BuildProgram, built(NEW));
      assert.deepStrictEqual(s.subscriptions, [`draft:${JSON.stringify(draftKey(props))}`]);
      s.props({ ...props, video: edit(1) });
      assert.deepStrictEqual(s.subscriptions, [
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
      assert.deepStrictEqual(s.subscriptions, [`draft:${JSON.stringify(draftKey(recorded))}`]);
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
        { frame: 1, message: { type: "pick", scene: 2, edit: "text" } },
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
        .emitted(MonitorEvents.Picked({ scene: 1, edit: "code", line: 2, alt: true }));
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
            screenWidth: 800,
          }),
        )
        .emitted(MonitorEvents.Picked({ scene: 1, edit: "code", line: 2, quiet: true }));
      assert.deepInclude(s.model.field, { value: "const b = 2", mono: true, top: 65, width: 260 });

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
          screenWidth: 800,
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
            MonitorEvents.Picked({ scene: 0, edit: "focus", alt: false }),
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
