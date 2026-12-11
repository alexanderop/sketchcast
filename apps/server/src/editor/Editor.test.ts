import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import type { Video } from "@sketchcast/contracts/video";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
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

      const undone = yield* editor.undoEdit("a", "you");
      assert.strictEqual(undone.state.video.title, "First");
      assert.deepStrictEqual(undone.state.history, { undo: 0, redo: 1 });
      assert.deepStrictEqual(undone.edits, [
        { path: "title", before: '"Second"', after: '"First"' },
      ]);

      const redone = yield* editor.redoEdit("a", "claude");
      assert.strictEqual(redone.state.video.title, "Second");
      assert.deepStrictEqual(redone.state.history, { undo: 1, redo: 0 });

      const nothing = yield* editor.redoEdit("a", "you").pipe(Effect.flip);
      assert.strictEqual(nothing._tag, "NothingToRestore");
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
      yield* editor.createVideo({ name: "a", title: "First" });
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
      assert.isTrue(last?.type === "end" && last.state.history.undo === 1);
      assert.deepStrictEqual(last?.type === "end" ? last.edits : undefined, [
        { path: "title", before: '"First"', after: '"By the agent"' },
      ]);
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

  it.effect(
    "a broken chat gets the script from before it back, though the owner saved meanwhile",
    () =>
      Effect.gen(function* () {
        const editor = yield* Editor.Editor;
        yield* editor.createVideo({ name: "a", title: "First" });
        const before = yield* scriptOf("a");
        const events = yield* editor
          .chat({ name: "a", prompt: "break it", model: "sonnet", level: "edit" })
          .pipe(Stream.runCollect);
        const last = events.at(-1);
        assert.isTrue(last?.type === "end" && last.reverted !== undefined);
        assert.strictEqual(yield* scriptOf("a"), before);
      }).pipe(
        Effect.provide(
          editorWith(
            agentThat((root) =>
              Effect.gen(function* () {
                const fs = yield* FileSystem.FileSystem;
                const dir = `${root}/videos/a`;
                // The owner's save during the turn leaves the newest snapshot in .history.
                const unreadable = "{ not json";
                yield* fs.writeFileString(`${dir}/script.json`, unreadable);
                yield* fs.writeFileString(`${dir}/.history/9999999999999-you.json`, unreadable);
              }).pipe(Effect.orDie),
            ),
          ),
        ),
      ),
  );

  it.effect("the editor hears every change with who made it: the agent's and the owner's", () =>
    Effect.gen(function* () {
      const editor = yield* Editor.Editor;
      const { video } = yield* editor.createVideo({ name: "a", title: "First" });
      const heard = yield* editor.watchView("a").pipe(
        Stream.filter((view) => view.type === "edited"),
        Stream.take(2),
        Stream.runCollect,
        Effect.forkChild({ startImmediately: true }),
      );
      yield* editor
        .chat({ name: "a", prompt: "rename it", model: "sonnet", level: "edit" })
        .pipe(Stream.runDrain);
      yield* editor.saveScript("a", retitled(video, "Mine"));
      const views = yield* Fiber.join(heard);
      assert.deepStrictEqual(views, [
        {
          type: "edited",
          by: "claude",
          edits: [{ path: "title", before: '"First"', after: '"By the agent"' }],
        },
        {
          type: "edited",
          by: "you",
          edits: [{ path: "title", before: '"By the agent"', after: '"Mine"' }],
        },
      ]);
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

  it.effect("the agent's edit_script refuses a text that is not a script and writes nothing", () =>
    Effect.gen(function* () {
      const editor = yield* Editor.Editor;
      yield* editor.createVideo({ name: "a", title: "First" });
      const before = yield* scriptOf("a");
      const error = yield* editor
        .reviseScript("a", "claude", (text) => Effect.succeed(text.replace("{", "")))
        .pipe(Effect.flip);
      assert.strictEqual(error._tag, "ScriptUnreadable");
      assert.strictEqual(yield* scriptOf("a"), before);
      const edits = yield* editor.reviseScript("a", "claude", (text) =>
        Effect.succeed(text.replace('"First"', '"Second"')),
      );
      assert.deepStrictEqual(edits, [{ path: "title", before: '"First"', after: '"Second"' }]);
      assert.deepStrictEqual((yield* editor.getVideo("a")).history, { undo: 1, redo: 0 });
    }).pipe(Effect.provide(editorWith(idleAgent))),
  );

  it.effect(
    "the agent's edits in a chat turn are shown as Claude's at once and undo as one step",
    () => {
      let started = () => {};
      let finish = () => {};
      const agentStarted = new Promise<void>((resolve) => (started = resolve));
      const agentDone = new Promise<void>((resolve) => (finish = resolve));
      return Effect.gen(function* () {
        const editor = yield* Editor.Editor;
        yield* editor.createVideo({ name: "a", title: "First" });
        const heard = yield* editor.watchView("a").pipe(
          Stream.filter((view) => view.type === "edited"),
          Stream.take(2),
          Stream.runCollect,
          Effect.forkChild({ startImmediately: true }),
        );
        const chat = yield* editor
          .chat({ name: "a", prompt: "rename it twice", model: "sonnet", level: "edit" })
          .pipe(Stream.runCollect, Effect.forkChild({ startImmediately: true }));
        yield* Effect.promise(() => agentStarted);
        for (const [from, to] of [
          ["First", "Second"],
          ["Second", "Third"],
        ] as const) {
          yield* editor.reviseScript("a", "claude", (text) =>
            Effect.succeed(text.replace(`"${from}"`, `"${to}"`)),
          );
        }
        finish();
        const last = (yield* Fiber.join(chat)).at(-1);
        assert.isTrue(last?.type === "end" && last.changed);
        assert.deepStrictEqual(last?.type === "end" ? last.state.history : undefined, {
          undo: 1,
          redo: 0,
        });
        assert.deepStrictEqual(
          (yield* Fiber.join(heard)).map((view) => view.type === "edited" && view.by),
          ["claude", "claude"],
        );
        assert.strictEqual((yield* editor.undoEdit("a", "you")).state.video.title, "First");
      }).pipe(
        Effect.provide(
          editorWith(
            agentThat(() =>
              Effect.promise(() => {
                started();
                return agentDone;
              }),
            ),
          ),
        ),
      );
    },
  );
});
