import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import type { Video } from "@sketchcast/contracts/video";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import * as ClaudeCli from "../chat/ClaudeCli.ts";
import * as ServerConfig from "../config.ts";
import { layerEditorCore } from "../server.ts";
import * as Editor from "./Editor.ts";

// The agent, replaced by whatever it would have done to the files.
const agentThat = (act: (root: string) => Effect.Effect<void, never, FileSystem.FileSystem>) =>
  Layer.effect(
    ClaudeCli.ClaudeCli,
    Effect.gen(function* () {
      const config = yield* ServerConfig.ServerConfig;
      const fs = yield* FileSystem.FileSystem;
      return ClaudeCli.ClaudeCli.of({
        run: () =>
          Stream.fromEffect(
            act(config.root).pipe(
              Effect.provideService(FileSystem.FileSystem, fs),
              Effect.as({ type: "text" as const, text: "Done." }),
            ),
          ),
      });
    }),
  );

const idleAgent = agentThat(() => Effect.void);

// An empty library in a temporary folder, removed when the test ends.
const editorWith = (
  agent: Layer.Layer<ClaudeCli.ClaudeCli, never, ServerConfig.ServerConfig | FileSystem.FileSystem>,
) =>
  layerEditorCore.pipe(
    Layer.provide(agent),
    Layer.provideMerge(
      Layer.unwrap(
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const root = yield* fs.makeTempDirectoryScoped({ prefix: "sketchcast-test-" });
          yield* fs.makeDirectory(`${root}/videos`);
          return ServerConfig.layerRoot(root);
        }),
      ),
    ),
    Layer.provideMerge(NodeServices.layer),
  );

const retitled = (video: Video, title: string): Video => ({ ...video, title });

const scriptOf = (name: string) =>
  Effect.gen(function* () {
    const config = yield* ServerConfig.ServerConfig;
    const fs = yield* FileSystem.FileSystem;
    return yield* fs.readFileString(`${config.root}/videos/${name}/script.json`);
  });

describe("Editor", () => {
  it.effect("creates a video once, under a name that is safe as a folder", () =>
    Effect.gen(function* () {
      const editor = yield* Editor.Editor;
      const state = yield* editor.createVideo({ name: "My First Video!", title: "" });
      assert.strictEqual(state.name, "my-first-video");
      assert.strictEqual(state.video.title, "my-first-video");
      assert.deepStrictEqual(state.problems, []);
      assert.strictEqual(state.lines.length, 1);
      assert.deepStrictEqual(yield* editor.listVideos, ["my-first-video"]);

      const again = yield* editor
        .createVideo({ name: "my first video", title: "" })
        .pipe(Effect.flip);
      assert.strictEqual(again._tag, "VideoNameRejected");
      const empty = yield* editor.createVideo({ name: "!!!", title: "" }).pipe(Effect.flip);
      assert.strictEqual(empty._tag, "VideoNameRejected");
    }).pipe(Effect.provide(editorWith(idleAgent))),
  );

  it.effect("writes what is made of a new video into its script", () =>
    Effect.gen(function* () {
      const editor = yield* Editor.Editor;
      const short = yield* editor.createVideo({ name: "a", title: "A", format: "short" });
      assert.strictEqual(short.video.format, "short");
      const both = yield* editor.createVideo({ name: "b", title: "B" });
      assert.isUndefined(both.video.format);
    }).pipe(Effect.provide(editorWith(idleAgent))),
  );

  it.effect("a name that is not in the library never becomes a path", () =>
    Effect.gen(function* () {
      const editor = yield* Editor.Editor;
      yield* editor.createVideo({ name: "a", title: "A" });
      const error = yield* editor.getVideo("../a").pipe(Effect.flip);
      assert.strictEqual(error._tag, "VideoNotFound");
    }).pipe(Effect.provide(editorWith(idleAgent))),
  );

  it.effect("a save can be undone and redone, and an identical save leaves no step", () =>
    Effect.gen(function* () {
      const editor = yield* Editor.Editor;
      const { video } = yield* editor.createVideo({ name: "a", title: "First" });

      const same = yield* editor.saveScript("a", video);
      assert.deepStrictEqual(same.state.history, { undo: 0, redo: 0 });

      const saved = yield* editor.saveScript("a", retitled(video, "Second"));
      assert.deepStrictEqual(saved.problems, []);
      assert.deepStrictEqual(saved.state.history, { undo: 1, redo: 0 });

      const undone = yield* editor.undoEdit("a");
      assert.strictEqual(undone.video.title, "First");
      assert.deepStrictEqual(undone.history, { undo: 0, redo: 1 });

      const redone = yield* editor.redoEdit("a");
      assert.strictEqual(redone.video.title, "Second");
      assert.deepStrictEqual(redone.history, { undo: 1, redo: 0 });

      const nothing = yield* editor.redoEdit("a").pipe(Effect.flip);
      assert.strictEqual(nothing._tag, "NothingToRestore");
    }).pipe(Effect.provide(editorWith(idleAgent))),
  );

  it.effect("a save that changes nothing keeps the step that can be redone", () =>
    Effect.gen(function* () {
      const editor = yield* Editor.Editor;
      const { video } = yield* editor.createVideo({ name: "a", title: "First" });
      yield* editor.saveScript("a", retitled(video, "Second"));
      yield* editor.saveScript("a", retitled(video, "Third"));
      yield* editor.undoEdit("a");

      const tooLong: Video = {
        ...retitled(video, "Second"),
        parts: [
          {
            name: "The problem",
            scenes: [{ type: "statement", text: "x", say: Array(40).fill("word").join(" ") }],
          },
        ],
      };
      const rejected = yield* editor.saveScript("a", tooLong);
      assert.isAbove(rejected.problems.length, 0);
      assert.deepStrictEqual(rejected.state.history, { undo: 1, redo: 1 });

      const same = yield* editor.saveScript("a", retitled(video, "Second"));
      assert.deepStrictEqual(same.state.history, { undo: 1, redo: 1 });

      const redone = yield* editor.redoEdit("a");
      assert.strictEqual(redone.video.title, "Third");
      assert.deepStrictEqual(redone.history, { undo: 2, redo: 0 });
    }).pipe(Effect.provide(editorWith(idleAgent))),
  );

  it.effect("saving a hand-written script with the same content keeps the redo step", () =>
    Effect.gen(function* () {
      const editor = yield* Editor.Editor;
      const config = yield* ServerConfig.ServerConfig;
      const fs = yield* FileSystem.FileSystem;
      const { video } = yield* editor.createVideo({ name: "a", title: "First" });
      yield* fs
        .writeFileString(`${config.root}/videos/a/script.json`, JSON.stringify(video))
        .pipe(Effect.orDie);
      yield* editor.saveScript("a", retitled(video, "Second"));
      yield* editor.undoEdit("a");

      const same = yield* editor.saveScript("a", video);
      assert.deepStrictEqual(same.state.history, { undo: 0, redo: 1 });
      assert.strictEqual((yield* editor.redoEdit("a")).video.title, "Second");
    }).pipe(Effect.provide(editorWith(idleAgent))),
  );

  it.effect("a save that changes the script drops the step that could be redone", () =>
    Effect.gen(function* () {
      const editor = yield* Editor.Editor;
      const { video } = yield* editor.createVideo({ name: "a", title: "First" });
      yield* editor.saveScript("a", retitled(video, "Second"));
      yield* editor.undoEdit("a");

      const saved = yield* editor.saveScript("a", retitled(video, "Other"));
      assert.deepStrictEqual(saved.state.history, { undo: 1, redo: 0 });
      const nothing = yield* editor.redoEdit("a").pipe(Effect.flip);
      assert.strictEqual(nothing._tag, "NothingToRestore");
    }).pipe(Effect.provide(editorWith(idleAgent))),
  );

  it.effect("a save that only changes what is said drops the step that could be redone", () =>
    Effect.gen(function* () {
      const editor = yield* Editor.Editor;
      const { video } = yield* editor.createVideo({ name: "a", title: "First" });
      yield* editor.saveScript("a", retitled(video, "Second"));
      yield* editor.undoEdit("a");

      const reworded: Video = {
        ...video,
        parts: [{ name: "The problem", scenes: [{ type: "statement", text: "x", say: "New." }] }],
      };
      const saved = yield* editor.saveScript("a", reworded);
      assert.deepStrictEqual(saved.problems, []);
      assert.deepStrictEqual(saved.state.history, { undo: 1, redo: 0 });
    }).pipe(Effect.provide(editorWith(idleAgent))),
  );

  it.live("with the most undo steps kept, a save that changes nothing keeps every step", () =>
    Effect.gen(function* () {
      const editor = yield* Editor.Editor;
      const { video } = yield* editor.createVideo({ name: "a", title: "T0" });
      for (let i = 1; i <= 52; i++) yield* editor.saveScript("a", retitled(video, `T${i}`));
      const full = { undo: 50, redo: 0 };
      assert.deepStrictEqual((yield* editor.getVideo("a")).history, full);

      const same = yield* editor.saveScript("a", retitled(video, "T52"));
      assert.deepStrictEqual(same.state.history, full);
      const tooLong: Video = {
        ...video,
        parts: [
          {
            name: "The problem",
            scenes: [{ type: "statement", text: "x", say: Array(40).fill("word").join(" ") }],
          },
        ],
      };
      const rejected = yield* editor.saveScript("a", tooLong);
      assert.deepStrictEqual(rejected.state.history, full);

      yield* editor.saveScript("a", retitled(video, "T53"));
      assert.deepStrictEqual((yield* editor.getVideo("a")).history, full);
    }).pipe(Effect.provide(editorWith(idleAgent))),
  );

  it.effect("a chat that changes nothing keeps the step that can be redone", () =>
    Effect.gen(function* () {
      const editor = yield* Editor.Editor;
      const { video } = yield* editor.createVideo({ name: "a", title: "First" });
      yield* editor.saveScript("a", retitled(video, "Second"));
      yield* editor.undoEdit("a");

      const events = yield* editor
        .chat({ name: "a", prompt: "look", model: "sonnet", level: "edit" })
        .pipe(Stream.runCollect);
      const last = events.at(-1);
      assert.isTrue(last?.type === "end" && !last.changed);
      assert.deepStrictEqual(last?.type === "end" && last.state.history, { undo: 0, redo: 1 });
      assert.strictEqual((yield* editor.redoEdit("a")).video.title, "Second");
    }).pipe(Effect.provide(editorWith(idleAgent))),
  );

  it.effect("a script that breaks a rule is reported and not written", () =>
    Effect.gen(function* () {
      const editor = yield* Editor.Editor;
      const { video } = yield* editor.createVideo({ name: "a", title: "First" });
      const tooLong: Video = {
        ...video,
        parts: [
          {
            name: "The problem",
            scenes: [{ type: "statement", text: "x", say: Array(40).fill("word").join(" ") }],
          },
        ],
      };
      const saved = yield* editor.saveScript("a", tooLong);
      assert.isAbove(saved.problems.length, 0);
      assert.deepStrictEqual(saved.state.video, video);
      assert.deepStrictEqual(saved.state.history, { undo: 0, redo: 0 });
    }).pipe(Effect.provide(editorWith(idleAgent))),
  );

  it.effect("a chat that changes the script ends with the new state and one undo step", () =>
    Effect.gen(function* () {
      const editor = yield* Editor.Editor;
      const { video } = yield* editor.createVideo({ name: "a", title: "First" });
      yield* editor.saveScript("a", retitled(video, "Second"));
      yield* editor.undoEdit("a");
      const events = yield* editor
        .chat({ name: "a", prompt: "rename it", model: "sonnet", level: "edit" })
        .pipe(Stream.runCollect);
      const last = events.at(-1);
      assert.deepStrictEqual(
        events.map((event) => event.type),
        ["text", "end"],
      );
      assert.isTrue(last?.type === "end" && last.changed);
      assert.isTrue(last?.type === "end" && last.state.video.title === "By the agent");
      assert.deepStrictEqual(last?.type === "end" && last.state.history, { undo: 1, redo: 0 });
    }).pipe(
      Effect.provide(
        editorWith(
          agentThat((root) =>
            Effect.gen(function* () {
              const fs = yield* FileSystem.FileSystem;
              const file = `${root}/videos/a/script.json`;
              const script = yield* fs.readFileString(file);
              yield* fs.writeFileString(file, script.replace('"First"', '"By the agent"'));
            }).pipe(Effect.orDie),
          ),
        ),
      ),
    ),
  );

  it.effect("a chat stopped after the agent changed the script drops the redo steps", () =>
    Effect.gen(function* () {
      const editor = yield* Editor.Editor;
      const { video } = yield* editor.createVideo({ name: "a", title: "First" });
      yield* editor.saveScript("a", retitled(video, "Second"));
      yield* editor.undoEdit("a");
      yield* editor
        .chat({ name: "a", prompt: "rename it", model: "sonnet", level: "edit" })
        .pipe(Stream.take(1), Stream.runDrain);

      const state = yield* editor.getVideo("a");
      assert.strictEqual(state.video.title, "By the agent");
      assert.deepStrictEqual(state.history, { undo: 1, redo: 0 });
    }).pipe(
      Effect.provide(
        editorWith(
          Layer.effect(
            ClaudeCli.ClaudeCli,
            Effect.gen(function* () {
              const config = yield* ServerConfig.ServerConfig;
              const fs = yield* FileSystem.FileSystem;
              const file = `${config.root}/videos/a/script.json`;
              const rename = fs.readFileString(file).pipe(
                Effect.flatMap((script) =>
                  fs.writeFileString(file, script.replace('"First"', '"By the agent"')),
                ),
                Effect.orDie,
                Effect.as({ type: "text" as const, text: "Renamed it." }),
              );
              return ClaudeCli.ClaudeCli.of({
                run: () => Stream.concat(Stream.fromEffect(rename), Stream.never),
              });
            }),
          ),
        ),
      ),
    ),
  );

  it.effect("a chat that leaves an unreadable script gets the old script back", () =>
    Effect.gen(function* () {
      const editor = yield* Editor.Editor;
      yield* editor.createVideo({ name: "a", title: "First" });
      const before = yield* scriptOf("a");
      const events = yield* editor
        .chat({ name: "a", prompt: "break it", model: "sonnet", level: "edit" })
        .pipe(Stream.runCollect);
      const last = events.at(-1);
      assert.isTrue(last?.type === "end" && !last.changed && last.reverted !== undefined);
      assert.strictEqual(yield* scriptOf("a"), before);
    }).pipe(
      Effect.provide(
        editorWith(
          agentThat((root) =>
            Effect.gen(function* () {
              const fs = yield* FileSystem.FileSystem;
              yield* fs.writeFileString(`${root}/videos/a/script.json`, "{ not json");
            }).pipe(Effect.orDie),
          ),
        ),
      ),
    ),
  );
});
