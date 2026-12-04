// The devices of the recording booth: the microphone, the recorder that takes it down, the
// follower that guesses which sentence you are on, and the speaker that plays a sentence back.
// The teleprompter provides it itself, so it lives exactly as long as the booth is open: closing
// the booth stops a take that still records and lets go of the microphone.
import { createFollower, type Follower } from "@sketchcast/core/follow";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";

export const Microphone = Schema.Struct({ id: Schema.String, label: Schema.String });
export type Microphone = typeof Microphone.Type;

// The browser refused the microphone, or it went away before a take could start.
class StudioError extends Schema.TaggedError<StudioError>()("StudioError", {}) {}

export interface StudioShape {
  // Opens a microphone ("" for the system default), and the camera with it when `camera` is on,
  // and holds them until the scope closes. Answers with the microphones the browser lists.
  // A take then films you with the voice.
  readonly hold: (
    device: string,
    camera?: boolean,
  ) => Effect.Effect<ReadonlyArray<Microphone>, StudioError, Scope.Scope>;
  // Shows the held camera in `video` until the scope closes.
  readonly preview: (video: HTMLVideoElement) => Effect.Effect<void, never, Scope.Scope>;
  // A browser may start audio paused until a key is pressed; the meter then hears nothing.
  readonly resume: Effect.Effect<void>;
  // Starts recording the held microphone.
  readonly startTake: Effect.Effect<void, StudioError>;
  // Stops the take and answers with it. Empty when nothing was recorded.
  readonly stopTake: Effect.Effect<Blob>;
  // The input level, 0 to 1, once per animation frame.
  readonly levels: Stream.Stream<number>;
  // The sentence you are on, each time it changes, while it is listened to. Each sentence's
  // length in the draft voice paces the guess.
  readonly follow: (expected: ReadonlyArray<number>) => Stream.Stream<number>;
  // Moves the guess by hand. It carries on from there.
  readonly jump: (to: number) => Effect.Effect<void>;
  // Plays a clip to its end. Interrupting it stops the sound.
  readonly play: (url: string) => Effect.Effect<void>;
}

interface Held {
  readonly stream: MediaStream;
  readonly audio: AudioContext;
  readonly analyser: AnalyserNode;
  readonly samples: Uint8Array<ArrayBuffer>;
}

interface Take {
  readonly recorder: MediaRecorder;
  readonly chunks: Array<Blob>;
}

interface Frame {
  readonly level: number;
  readonly seconds: number;
}

const release = (stream: MediaStream) => stream.getTracks().forEach((track) => track.stop());

const drop = (take: Take) => {
  take.recorder.ondataavailable = null;
  take.recorder.onstop = null;
  if (take.recorder.state !== "inactive") take.recorder.stop();
};

const levelOf = (held: Held | undefined) => {
  if (held === undefined) return 0;
  held.analyser.getByteTimeDomainData(held.samples);
  let max = 0;
  for (const sample of held.samples) max = Math.max(max, Math.abs(sample - 128));
  return Math.min(1, max / 110);
};

const openStream = (device: string, camera: boolean) =>
  Effect.tryPromise({
    try: () =>
      navigator.mediaDevices.getUserMedia({
        audio: {
          ...(device ? { deviceId: { exact: device } } : {}),
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        video: camera
          ? { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" }
          : false,
      }),
    catch: () => new StudioError(),
  });

const listMicrophones = Effect.tryPromise({
  try: () => navigator.mediaDevices.enumerateDevices(),
  catch: () => new StudioError(),
}).pipe(
  Effect.map((devices) =>
    devices
      .filter((each) => each.kind === "audioinput")
      .map((each) => ({ id: each.deviceId, label: each.label })),
  ),
);

const makeBrowser = Effect.gen(function* () {
  let held: Held | undefined;
  let take: Take | undefined;
  let follower: Follower | undefined;

  // Whatever is still running when the booth closes: the take is dropped, nothing is uploaded.
  yield* Effect.addFinalizer(() =>
    Effect.sync(() => {
      if (take) drop(take);
      take = undefined;
      follower = undefined;
    }),
  );

  const frames = Stream.callback<Frame>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const loop = { frame: 0, last: performance.now() };
        const step = () => {
          const now = performance.now();
          Queue.offerUnsafe(queue, { level: levelOf(held), seconds: (now - loop.last) / 1000 });
          loop.last = now;
          loop.frame = requestAnimationFrame(step);
        };
        loop.frame = requestAnimationFrame(step);
        return loop;
      }),
      (loop) => Effect.sync(() => cancelAnimationFrame(loop.frame)),
    ),
  );

  const hold = (device: string, camera = false) =>
    Effect.gen(function* () {
      const stream = yield* Effect.acquireRelease(openStream(device, camera), (stream) =>
        Effect.sync(() => release(stream)),
      );
      const microphones = yield* listMicrophones;
      const audio = yield* Effect.acquireRelease(
        Effect.sync(() => new AudioContext()),
        (audio) => Effect.promise(() => audio.close()).pipe(Effect.ignore),
      );
      const analyser = audio.createAnalyser();
      analyser.fftSize = 1024;
      audio.createMediaStreamSource(stream).connect(analyser);
      const mine: Held = {
        stream,
        audio,
        analyser,
        samples: new Uint8Array(analyser.fftSize),
      };
      yield* Effect.acquireRelease(
        Effect.sync(() => {
          held = mine;
          void audio.resume();
        }),
        () =>
          Effect.sync(() => {
            if (held === mine) held = undefined;
          }),
      );
      return microphones;
    });

  return Studio.of({
    hold: Effect.fn("Studio.hold")(hold),
    preview: (video) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          video.srcObject = held?.stream ?? null;
          video.muted = true;
          void video.play().catch(() => {});
        }),
        () => Effect.sync(() => void (video.srcObject = null)),
      ),
    resume: Effect.sync(() => void held?.audio.resume()).pipe(Effect.withSpan("Studio.resume")),
    startTake: Effect.suspend(() => {
      if (take) drop(take);
      take = undefined;
      const stream = held?.stream;
      if (!stream) return Effect.fail(new StudioError());
      return Effect.try({
        // The microphone went away between the level check and the take, for example unplugged.
        try: () => {
          // A take with the camera is a video; the server cuts the picture with the voice.
          const filmed = stream.getVideoTracks().length > 0;
          const type = [
            "video/webm;codecs=vp9,opus",
            "video/webm;codecs=vp8,opus",
            "video/mp4",
          ].find((each) => MediaRecorder.isTypeSupported(each));
          const recorder = new MediaRecorder(
            stream,
            filmed && type ? { mimeType: type, videoBitsPerSecond: 4_000_000 } : undefined,
          );
          const chunks: Array<Blob> = [];
          recorder.ondataavailable = (event) => chunks.push(event.data);
          recorder.start();
          take = { recorder, chunks };
        },
        catch: () => new StudioError(),
      });
    }).pipe(Effect.withSpan("Studio.startTake")),
    stopTake: Effect.callback<Blob>((resume) => {
      const running = take;
      take = undefined;
      follower = undefined;
      if (!running) return resume(Effect.succeed(new Blob([])));
      running.recorder.onstop = () =>
        resume(Effect.succeed(new Blob(running.chunks, { type: running.recorder.mimeType })));
      running.recorder.stop();
      return Effect.sync(() => drop(running));
    }).pipe(Effect.withSpan("Studio.stopTake")),
    levels: Stream.map(frames, (frame) => frame.level),
    follow: (expected) =>
      Stream.unwrap(
        Effect.acquireRelease(
          Effect.sync(() => {
            const mine = createFollower([...expected]);
            follower = mine;
            return mine;
          }),
          (mine) =>
            Effect.sync(() => {
              if (follower === mine) follower = undefined;
            }),
        ).pipe(
          Effect.map((mine) =>
            frames.pipe(
              Stream.map(({ level, seconds }) => mine.step(level, Math.min(0.1, seconds))),
              Stream.changes,
            ),
          ),
        ),
      ),
    jump: Effect.fn("Studio.jump")((to: number) => Effect.sync(() => follower?.jump(to))),
    play: Effect.fn("Studio.play")((url: string) =>
      Effect.callback<void>((resume) => {
        const player = new Audio(url);
        player.addEventListener("ended", () => resume(Effect.void), { once: true });
        void player.play();
        return Effect.sync(() => player.pause());
      }),
    ),
  });
});

// A booth with no devices: every call succeeds and nothing is heard. A test passes what it needs.
const quiet: StudioShape = {
  hold: () => Effect.succeed([]),
  preview: () => Effect.void,
  resume: Effect.void,
  startTake: Effect.void,
  stopTake: Effect.sync(() => new Blob(["take"], { type: "audio/webm" })),
  levels: Stream.never,
  follow: () => Stream.never,
  jump: () => Effect.void,
  play: () => Effect.never,
};

export class Studio extends Context.Service<Studio, StudioShape>()(
  "@sketchcast/web/Teleprompter/Studio",
) {
  static readonly layerBrowser = Layer.effect(Studio, makeBrowser);

  static readonly layerTest = (methods: Partial<StudioShape> = {}) =>
    Layer.succeed(Studio, Studio.of({ ...quiet, ...methods }));
}
