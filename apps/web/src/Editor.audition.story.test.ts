// Listening to the voice outside the monitor. The clip is the `PlayClip` Command, which a new
// clip or silence interrupts.
import { Story } from "@effect/ui/testing";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { PlayClip } from "./Editor.commands.ts";
import { EditorMessage, type EditorModel } from "./Editor.def.ts";
import { opened, props, stateOf } from "./Editor.fixtures.ts";
import { auditioningOf, playingPartOf } from "./Editor.logic.ts";
import { EditorNoDeps } from "./Editor.ts";

// Part 0 has the sentences 0 and 1. Part 1 has sentence 2, and sentence 3 without a voice.
const state = stateOf("vapor", [
  ["ai", "recorded"],
  ["ai", "none"],
]);

const start = (patch: Partial<EditorModel> = {}) =>
  Effect.gen(function* () {
    const s = yield* Story.make(EditorNoDeps, props);
    // Sentence 1 is the selected one, for the versions in the inspector.
    return s.given(opened(state, { selectedLine: 1, ...patch }), {
      videos: ["vapor"],
      summaries: [],
    });
  });

const clip = (line: number, source?: "ai" | "recorded") =>
  PlayClip.make({ name: "vapor", line, ...(source ? { source } : {}) });
const ended = EditorMessage.EndedClip();
const listen = (part: number) => EditorMessage.RequestedListenOutlinePart({ part });
const audition = (source: "ai" | "recorded") => EditorMessage.ClickedAudition({ source });
const argsOf = (commands: ReadonlyArray<{ readonly args: unknown }>) =>
  commands.map((command) => command.args);

describe("listening to a part", () => {
  it.effect("plays its sentences one after the other and stops at the end", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(listen(0));
      assert.deepStrictEqual(s.model.audition, { _tag: "Part", part: 0, position: 0 });
      assert.strictEqual(playingPartOf(s.model), 0);

      s.expectExact(clip(0)).resolve(PlayClip, ended);
      assert.deepStrictEqual(s.model.audition, { _tag: "Part", part: 0, position: 1 });

      s.expectExact(clip(1)).resolve(PlayClip, ended);
      assert.deepStrictEqual(s.model.audition, { _tag: "Silent" });
      s.expectNone();
    }),
  );

  it.effect("stops at the first sentence without a voice", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(listen(1)).resolve(PlayClip, ended);
      assert.deepStrictEqual(s.model.audition, { _tag: "Silent" });
      s.expectNone();
    }),
  );

  it.effect("stops when the same part is clicked again", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(listen(0)).send(listen(0));
      assert.deepStrictEqual(s.model.audition, { _tag: "Silent" });
      assert.deepStrictEqual(argsOf(s.interrupted), [clip(0).args]);
    }),
  );

  it.effect("switches to another part and stops the first one", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(listen(0)).send(listen(1));
      assert.deepStrictEqual(s.model.audition, { _tag: "Part", part: 1, position: 0 });
      assert.deepStrictEqual(argsOf(s.interrupted), [clip(0).args]);
      s.expectExact(clip(2)).resolve(PlayClip, ended);
    }),
  );

  it.effect("starts from the outline's menu as from its button", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(
        EditorMessage.ChoseOutlineMenu({ does: { _tag: "Listen", part: 0 } }),
      );
      s.expectExact(clip(0)).send(listen(0));
    }),
  );
});

describe("comparing the versions of a sentence", () => {
  it.effect("plays one version and falls silent when it ends", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(audition("recorded"));
      assert.deepStrictEqual(s.model.audition, { _tag: "Take", source: "recorded" });
      assert.strictEqual(auditioningOf(s.model), "recorded");

      s.expectExact(clip(1, "recorded")).resolve(PlayClip, ended);
      assert.deepStrictEqual(s.model.audition, { _tag: "Silent" });
      s.expectNone();
    }),
  );

  it.effect("stops when the same version is clicked again", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(audition("ai")).send(audition("ai"));
      assert.deepStrictEqual(s.model.audition, { _tag: "Silent" });
      assert.deepStrictEqual(argsOf(s.interrupted), [clip(1, "ai").args]);
    }),
  );

  it.effect("takes over from a part that is playing", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(listen(0)).send(audition("ai"));
      assert.deepStrictEqual(s.model.audition, { _tag: "Take", source: "ai" });
      assert.deepStrictEqual(argsOf(s.interrupted), [clip(0).args]);
      s.expectExact(clip(1, "ai")).resolve(PlayClip, ended);
    }),
  );

  it.effect("plays a clip the timeline's menu names", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(
        EditorMessage.ChoseTimelineMenu({ does: { _tag: "Audition", line: 2, source: "ai" } }),
      );
      s.expectExact(clip(2, "ai")).resolve(PlayClip, ended);
    }),
  );
});

describe("recording", () => {
  it.effect("falls silent when a recording starts", () =>
    Effect.gen(function* () {
      const s = (yield* start())
        .send(listen(0))
        .send(EditorMessage.RequestedRecordOutlinePart({ part: 1 }));
      assert.deepStrictEqual(s.model.audition, { _tag: "Silent" });
      assert.strictEqual(s.model.recording, 1);
      assert.deepStrictEqual(argsOf(s.interrupted), [clip(0).args]);

      s.send(EditorMessage.RequestedCloseTeleprompter());
      assert.isNull(s.model.recording);
    }),
  );

  it.effect("records the part of the selected sentence again", () =>
    Effect.gen(function* () {
      const s = (yield* start({ selectedLine: 2 })).send(EditorMessage.ClickedRecordAgain());
      assert.strictEqual(s.model.recording, 1);
    }),
  );

  it.effect("opens the next part to record from the Record step", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(EditorMessage.ChoseStep({ id: "record" }));
      // Part 0 still has a sentence in the AI voice.
      assert.strictEqual(s.model.recording, 0);
    }),
  );
});
