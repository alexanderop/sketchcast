// A tear model test of VoiceBooth: takes, undo, discarding a part and removing one recording,
// against the real service on a real folder, in seeded orders, up to three at a time. The take is
// cut by a stand-in for PipelineJobs that writes each sentence's recording the way cutTake does.
import { assert, choice, host, test, type Choice } from "@anomaly/tear/mbt";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { linesOf } from "@sketchcast/core/speech";
import type { Video } from "@sketchcast/core/types";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as ManagedRuntime from "effect/ManagedRuntime";
import * as Path from "effect/Path";

import * as ServerConfig from "../config.ts";
import * as MediaProbe from "../media/MediaProbe.ts";
import * as PipelineJobs from "../pipeline/PipelineJobs.ts";
import * as VideoLibrary from "../video/VideoLibrary.ts";
import { VoiceBooth, layer } from "./VoiceBooth.ts";

const NAME = "v";
const SCRIPT: Video = {
  title: "Booth",
  parts: [
    {
      name: "Part 1",
      scenes: [
        { type: "statement", text: "One.", say: "The first sentence." },
        { type: "statement", text: "Two.", say: "The second sentence." },
      ],
    },
  ],
};
const SCRIPT_TEXT = JSON.stringify(SCRIPT);
const HASHES = linesOf(SCRIPT).map((line) => line.sayHash);

type Act =
  | { readonly op: "take"; readonly audio: string; readonly sentence?: number }
  | { readonly op: "undo" }
  | { readonly op: "discard" }
  | { readonly op: "remove"; readonly line: number };
// `seq` counts the requests that finished before this one: the order they really ran in.
type Reply = ({ readonly ok: true } | { readonly died: string }) & { readonly seq: number };
// What each sentence of the part sounds like: its recording's bytes, or null for none.
type Sound = ReadonlyArray<string | null>;
interface Snap {
  readonly sound: Sound;
  readonly leftovers: ReadonlyArray<string>;
}
interface Model {
  sound: Sound;
  // What undo brings back, or null when there is no take to undo.
  undo: Sound | null;
  takes: number;
  sent: number;
  // A round's replies arrive together; they are applied once all are in, in the order they ran.
  finished: Array<{ seq: number; act: Act }>;
  // The last request that finished, so a wrong sound names what made it wrong.
  last: Act["op"] | null;
}

// PipelineJobs.take as cutTake does it to the files: each sentence's clip is the take's audio.
const fakeJobs = Layer.effect(
  PipelineJobs.PipelineJobs,
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const library = yield* VideoLibrary.VideoLibrary;
    const take = Effect.fn("FakeJobs.take")(function* (input: {
      readonly name: string;
      readonly part: number;
      readonly sentence?: number;
      readonly take: string;
    }) {
      const dir = yield* library.dirOf(input.name).pipe(Effect.orDie);
      const audio = yield* fs
        .readFileString(path.join(dir, "takes", input.take))
        .pipe(Effect.orDie);
      yield* fs.makeDirectory(path.join(dir, "recorded"), { recursive: true }).pipe(Effect.orDie);
      const hashes = input.sentence === undefined ? HASHES : [HASHES[input.sentence]!];
      return yield* Effect.forEach(hashes, (hash) =>
        fs
          .writeFileString(path.join(dir, "recorded", `${hash}.mp3`), audio)
          .pipe(Effect.orDie, Effect.as({ sayHash: hash, say: "", found: true, seconds: 1 })),
      );
    });
    // The booth's takes and undo never reach the other jobs.
    const unused = Effect.fn("FakeJobs.unused")(function* () {
      return yield* Effect.die("not a job the booth's takes run");
    });
    return PipelineJobs.PipelineJobs.of({
      voice: unused,
      voiceLine: unused,
      render: unused,
      thumbnail: unused,
      take,
      caption: unused,
    });
  }),
);

const servicesOn = (root: string) =>
  layer.pipe(
    Layer.provide(fakeJobs),
    Layer.provide(MediaProbe.layer),
    Layer.provideMerge(VideoLibrary.layer),
    Layer.provide(ServerConfig.layerRoot(root)),
    Layer.provideMerge(NodeServices.layer),
  );

const run = Effect.fn("VoiceBoothTear.run")(function* (act: Act) {
  const booth = yield* VoiceBooth;
  switch (act.op) {
    case "take":
      yield* booth.recordTake({
        name: NAME,
        part: 0,
        ...(act.sentence === undefined ? {} : { sentence: act.sentence }),
        audio: new TextEncoder().encode(act.audio),
        contentType: "audio/webm",
      });
      return;
    case "undo":
      return yield* booth.undoTake(NAME, 0);
    case "discard":
      return yield* booth.discardPart(NAME, 0);
    case "remove":
      return yield* booth.removeRecording(NAME, act.line);
  }
});

const replyOf = (exit: Exit.Exit<unknown, unknown>, seq: number): Reply =>
  Exit.isSuccess(exit)
    ? { ok: true, seq }
    : { died: Cause.pretty(exit.cause).split("\n")[0] ?? "", seq };

// A fresh library with one video whose first sentence is recorded already.
const libraryIn = Effect.fn("VoiceBoothTear.libraryIn")(function* (dataDir: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fs.makeTempDirectory({ directory: dataDir, prefix: "library-" });
  const video = path.join(root, "videos", NAME);
  yield* fs.makeDirectory(path.join(video, "recorded"), { recursive: true });
  yield* fs.writeFileString(path.join(video, "script.json"), SCRIPT_TEXT);
  yield* fs.writeFileString(path.join(video, "recorded", `${HASHES[0]}.mp3`), "first");
  return { root, video };
});

// Each sentence's recording, and what is left in the recorded folder besides them (a half-cut
// take's temporary files). Take files carry a clock stamp and are left out.
const observed = Effect.fn("VoiceBoothTear.observed")(function* (video: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const recorded = path.join(video, "recorded");
  const sound = yield* Effect.forEach(HASHES, (hash) =>
    fs
      .readFileString(path.join(recorded, `${hash}.mp3`))
      .pipe(Effect.orElseSucceed((): string | null => null)),
  );
  const clips = new Set(HASHES.map((hash) => `${hash}.mp3`));
  const leftovers = (yield* fs.readDirectory(recorded)).filter((file) => !clips.has(file));
  return { sound, leftovers: leftovers.toSorted() } satisfies Snap;
});

const booth = host({
  open: async (ctx) => {
    const { root, video } = await Effect.runPromise(
      libraryIn(ctx.dataDir).pipe(Effect.provide(NodeServices.layer)),
    );
    return { video, runtime: ManagedRuntime.make(servicesOn(root)), done: 0 };
  },
  act: async (app, action: Act): Promise<Reply> =>
    replyOf(await app.runtime.runPromiseExit(run(action)), app.done++),
  // Teleprompter.ts sends a take with mode "switch" (a new take does not wait for the server to
  // finish the one before) and undo with the default "concurrent"; Editor.commands.ts queues
  // discard and remove one at a time in RunJob. A round keeps that: the job queue in order,
  // every take and undo on its own, all of them at once.
  round: async (app, actions: Act[]) => {
    const queueOf = (a: Act, i: number) =>
      a.op === "discard" || a.op === "remove" ? "job" : `${a.op}-${i}`;
    const replies: Reply[] = Array.from({ length: actions.length });
    const queues = Map.groupBy(actions.keys(), (i) => queueOf(actions[i]!, i));
    await Promise.all(
      [...queues.values()].map(async (indexes) => {
        for (const i of indexes) {
          replies[i] = replyOf(await app.runtime.runPromiseExit(run(actions[i]!)), app.done++);
        }
      }),
    );
    return replies;
  },
  observe: (app): Promise<Snap> => app.runtime.runPromise(observed(app.video)),
  close: (app) => app.runtime.dispose(),
});

// What a finished request did to the part, by the model.
const apply = (m: Model, act: Act) => {
  m.last = act.op;
  switch (act.op) {
    case "take":
      m.undo = m.sound;
      m.sound = m.sound.map((value, i) =>
        act.sentence === undefined || act.sentence === i ? act.audio : value,
      );
      return;
    case "undo":
      if (m.undo !== null) m.sound = m.undo;
      m.undo = null;
      return;
    case "discard":
      m.sound = m.sound.map(() => null);
      return;
    case "remove":
      m.sound = m.sound.map((value, i) => (i === act.line ? null : value));
      return;
  }
};

const same = (a: Sound, b: Sound) => a.every((value, i) => value === b[i]);

export default test<Act, Model, { booth: typeof booth }>({
  id: "voice-booth",
  description: "Takes, undo, discard and remove on one part, up to three at a time.",
  maxSteps: 10,
  concurrency: 3,
  hosts: { booth },
  state: () => ({
    sound: ["first", null],
    undo: null,
    takes: 0,
    sent: 0,
    finished: [],
    last: null,
  }),
  choices(): Choice<Act>[] {
    // The audio is named when the take is sent, so takes sent together differ.
    const audio = "";
    return [
      choice<Act>({ op: "take", audio }, 3),
      choice<Act>({ op: "take", audio, sentence: 1 }),
      choice<Act>({ op: "undo" }, 3),
      choice<Act>({ op: "discard" }),
      choice<Act>({ op: "remove", line: 0 }),
    ];
  },
  act(w, action) {
    w.state.sent += 1;
    if (action.op !== "take") return void w.hosts.booth.send(action);
    w.state.takes += 1;
    w.hosts.booth.send({ ...action, audio: `take-${w.state.takes}` });
  },
  reply(w, sent, reply) {
    const r = reply as Reply;
    const act = sent.action as Act;
    assert("ok" in r, "no-request-dies", `${act.op}: ${"died" in r ? r.died : ""}`);
    const m = w.state;
    m.finished.push({ seq: r.seq, act });
    if (m.finished.length < m.sent) return;
    for (const { act: done } of m.finished.toSorted((x, y) => x.seq - y.seq)) apply(m, done);
    m.finished = [];
    m.sent = 0;
  },
  check(w) {
    const { sound, leftovers } = w.snapshots.booth;
    assert(
      same(sound, w.state.sound),
      w.state.last === "undo" ? "undo-restores-before-last-take" : "part-sounds-as-expected",
      `on disk ${JSON.stringify(sound)}, expected ${JSON.stringify(w.state.sound)}`,
    );
    assert(leftovers.length === 0, "no-half-copied-files", leftovers.join(", "));
  },
});
