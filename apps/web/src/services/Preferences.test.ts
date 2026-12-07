import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import {
  Preference,
  Preferences,
  readInitialPreferences,
  WritePreference,
  writePreference,
} from "./Preferences.ts";

describe("Preferences", () => {
  it.effect("reads what an earlier version stored, and falls back on what makes no sense", () =>
    Effect.gen(function* () {
      const initial = yield* readInitialPreferences;
      assert.strictEqual(initial.tab, "chat");
      // No zoom that makes sense: the timeline fits the video to its width.
      assert.strictEqual(initial.zoom, 0);
      assert.strictEqual(initial.sceneListWidth, 280);
      assert.strictEqual(initial.inspectorWidth, null);
      assert.strictEqual(initial.tourSeen, true);
      assert.strictEqual(initial.theme, "light");
      assert.strictEqual(initial.chatModel, "opus");
      assert.deepStrictEqual(initial.chatLevels, { intro: "spend" });
      assert.deepStrictEqual(initial.draftPhases, { vapor: "1" });
    }).pipe(
      Effect.provide(
        Preferences.layerMemory({
          "sketchcast-tab": "chat",
          "sketchcast-zoom": "wide",
          "sketchcast-scene-list": "280",
          "sketchcast-tour": "1",
          "sketchcast-theme": "light",
          "sketchcast-model": "gpt",
          "sketchcast-level-intro": "spend",
          "sketchcast-level-vapor": "everything",
          "sketchcast-draft-vapor": "1",
        }),
      ),
    ),
  );

  it.effect("the editor is dark when no theme is stored, or one that makes no sense", () =>
    Effect.gen(function* () {
      assert.strictEqual(
        (yield* readInitialPreferences.pipe(Effect.provide(Preferences.layerMemory()))).theme,
        "dark",
      );
      assert.strictEqual(
        (yield* readInitialPreferences.pipe(
          Effect.provide(Preferences.layerMemory({ "sketchcast-theme": "sepia" })),
        )).theme,
        "dark",
      );
    }),
  );

  it.effect("writes an encoded value, and removes the key for a cleared flag", () =>
    Effect.gen(function* () {
      const preferences = yield* Preferences;
      yield* writePreference(Preference.zoom, 30).effect;
      assert.deepStrictEqual(yield* preferences.read("sketchcast-zoom"), Option.some("30"));
      yield* writePreference(Preference.tourSeen, false).effect;
      assert.deepStrictEqual(yield* preferences.read("sketchcast-tour"), Option.none());
      yield* writePreference(Preference.theme, "light").effect;
      assert.deepStrictEqual(yield* preferences.read("sketchcast-theme"), Option.some("light"));
    }).pipe(
      Effect.provide(
        WritePreference.layer.pipe(
          Layer.provideMerge(Preferences.layerMemory({ "sketchcast-tour": "1" })),
        ),
      ),
    ),
  );
});
