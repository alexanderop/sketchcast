// A tear model test of MediaLibrary.add: uploads from the editor and the finish page against the
// real service on a real folder, in seeded orders, up to three at a time. ffmpeg and the caption
// job are fakes that act on the file the way the real ones do, so a trial takes milliseconds.
import { assert, choice, host, test, type Choice } from "@anomaly/tear/mbt";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as ManagedRuntime from "effect/ManagedRuntime";
import * as Path from "effect/Path";
import { type ChildProcess, ChildProcessSpawner } from "effect/process";

import * as ServerConfig from "../config.ts";
import * as PipelineJobs from "../pipeline/PipelineJobs.ts";
import * as VideoLibrary from "../video/VideoLibrary.ts";
import { MediaLibrary, layer } from "./MediaLibrary.ts";

const NAME = "v";
const FOLDERS = ["shots", "clips", "music"];
// Names that sanitize to the same file, a recording that gets captioned, and a picture.
const NAMES = ["my clip.webm", "my-clip.webm", "camera-1.webm", "a b.png", "a-b.png", "song.mp3"];

type Act = {
  readonly op: "upload";
  // The editor queues its uploads; the finish page uploads on its own.
  readonly from: "editor" | "finish";
  readonly fileName: string;
  readonly id: number;
};
type Reply = { readonly image: string; readonly said?: string } | { readonly died: string };

const bytesOf = (id: number) => `upload-${id}`;
// The fake ffmpeg marks what it rewrote, so a check tells a fixed recording from a raw one.
const FIXED = "+length";

// ffmpeg -i <in> ... <out>: reads the recording, yields, writes it back with its length.
const fakeSpawner = Layer.effect(
  ChildProcessSpawner.ChildProcessSpawner,
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const real = ChildProcessSpawner.make(() => Effect.die("only exitCode is faked"));
    const exitCode = Effect.fn("MediaLibraryTear.ffmpeg")(function* (
      command: ChildProcess.Command,
    ) {
      if (command._tag !== "StandardCommand" || command.command !== "ffmpeg") {
        return yield* Effect.die("unexpected command");
      }
      const { args } = command;
      const input = String(args[args.indexOf("-i") + 1]);
      const output = String(args.at(-1));
      const text = yield* fs.readFileString(input);
      yield* Effect.yieldNow;
      yield* fs.writeFileString(output, `${text}${FIXED}`);
      return ChildProcessSpawner.ExitCode(0);
    });
    return ChildProcessSpawner.ChildProcessSpawner.of({ ...real, exitCode });
  }),
);

// The caption job hears what the recording holds.
const fakeJobs = Layer.effect(
  PipelineJobs.PipelineJobs,
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const unused = () => Effect.die("unused job");
    return PipelineJobs.PipelineJobs.of({
      voice: unused,
      voiceLine: unused,
      render: unused,
      thumbnail: unused,
      take: unused,
      caption: Effect.fn("MediaLibraryTear.caption")(function* (file: string) {
        return `heard ${yield* fs.readFileString(file).pipe(Effect.orDie)}`;
      }),
    });
  }),
);

const servicesOn = (root: string) =>
  layer.pipe(
    Layer.provideMerge(VideoLibrary.layer),
    Layer.provide(Layer.mergeAll(fakeSpawner, fakeJobs)),
    Layer.provide(ServerConfig.layerRoot(root)),
    Layer.provideMerge(NodeServices.layer),
  );

const run = Effect.fn("MediaLibraryTear.run")(function* (act: Act) {
  const media = yield* MediaLibrary;
  return yield* media.add({
    video: NAME,
    fileName: act.fileName,
    bytes: new TextEncoder().encode(bytesOf(act.id)),
  });
});

const replyOf = (
  exit: Exit.Exit<{ readonly image: string; readonly said?: string }, unknown>,
): Reply =>
  Exit.isSuccess(exit)
    ? exit.value
    : { died: Cause.pretty(exit.cause).split("\n")[0] ?? "unknown" };

// Every file in the upload folders, hidden ones too, with what it holds.
const observed = Effect.fn("MediaLibraryTear.observed")(function* (video: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const files: Record<string, string> = {};
  for (const folder of FOLDERS) {
    const names = yield* fs
      .readDirectory(path.join(video, folder))
      .pipe(Effect.orElseSucceed((): ReadonlyArray<string> => []));
    for (const name of names.toSorted()) {
      files[`${folder}/${name}`] = yield* fs.readFileString(path.join(video, folder, name));
    }
  }
  return files;
});

const media = host({
  open: async (ctx) => {
    const root = await Effect.runPromise(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const dir = yield* fs.makeTempDirectory({ directory: ctx.dataDir, prefix: "library-" });
        yield* fs.makeDirectory(`${dir}/videos`);
        return dir;
      }).pipe(Effect.provide(NodeServices.layer)),
    );
    const runtime = ManagedRuntime.make(servicesOn(root));
    const video = await runtime.runPromise(
      Effect.gen(function* () {
        const library = yield* VideoLibrary.VideoLibrary;
        yield* library.create({ name: NAME, title: "V" });
        return yield* library.dirOf(NAME);
      }),
    );
    return { video, runtime };
  },
  act: async (app, action: Act): Promise<Reply> =>
    replyOf(await app.runtime.runPromiseExit(run(action))),
  // Each page's uploads in order, the two pages at once.
  round: async (app, actions: Act[]) => {
    const replies: Reply[] = Array.from({ length: actions.length });
    const queues = Map.groupBy(actions.keys(), (i) => actions[i]!.from);
    await Promise.all(
      [...queues.values()].map(async (indexes) => {
        for (const i of indexes) {
          replies[i] = replyOf(await app.runtime.runPromiseExit(run(actions[i]!)));
        }
      }),
    );
    return replies;
  },
  observe: (app): Promise<Record<string, string>> => app.runtime.runPromise(observed(app.video)),
  close: (app) => app.runtime.dispose(),
});

interface State {
  next: number;
  // Each path an upload got back, with the bytes it must keep.
  owned: Record<string, string>;
}

const expectedOf = (act: Act, image: string) =>
  image.startsWith("clips/") && image.endsWith(".webm")
    ? `${bytesOf(act.id)}${FIXED}`
    : bytesOf(act.id);

export default test<Act, State, { media: typeof media }>({
  id: "media-library",
  description:
    "Uploads from two pages, some with names that land on the same file, up to three at a time.",
  maxSteps: 8,
  concurrency: 3,
  hosts: { media },
  state: () => ({ next: 0, owned: {} }),
  choices(w): Choice<Act>[] {
    const id = w.state.next;
    return NAMES.flatMap((fileName) => [
      choice<Act>({ op: "upload", from: "editor", fileName, id }),
      choice<Act>({ op: "upload", from: "finish", fileName, id }),
    ]);
  },
  act(w, action) {
    w.state.next += 1;
    w.hosts.media.send({ ...action, id: w.state.next });
  },
  reply(w, sent, reply) {
    const r = reply as Reply;
    const act = sent.action as Act;
    assert("image" in r, "no-request-dies", `${act.fileName}: ${"died" in r ? r.died : ""}`);
    if (!("image" in r)) return;
    assert(!(r.image in w.state.owned), "distinct-uploads-distinct-files", r.image);
    const expected = expectedOf(act, r.image);
    w.state.owned[r.image] = expected;
    if (act.fileName.startsWith("camera-")) {
      assert(r.said === `heard ${expected}`, "caption-hears-its-own-recording", r.said);
    }
  },
  check(w) {
    const files = w.snapshots.media;
    for (const [image, expected] of Object.entries(w.state.owned)) {
      assert(
        files[image] === expected,
        "upload-keeps-its-bytes",
        `${image}: ${files[image]}, not ${expected}`,
      );
    }
    const strays = Object.keys(files).filter((file) => !(file in w.state.owned));
    assert(strays.length === 0, "no-stray-files", strays.join(", "));
  },
});
