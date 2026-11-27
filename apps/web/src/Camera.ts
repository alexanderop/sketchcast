// Film yourself for a scene: the camera and the microphone, recorded in the browser. Nothing
// leaves this machine; the file goes into the video's folder.

// Usage, rendered only while the camera should be open (it closes when no longer rendered):
// model.filming && Camera(h, { onEmit: { Filmed: ({ file }) => Msg.FilmedCamera({ file }) } })
// It provides its own Layers, one camera per instance. Tests: `CameraNoDeps` with
// `provideCamera(CameraDevice.layerFake(...))`.
import { Command, Component, Mount, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import "./Camera.css";

export const cameraBlocked = (reason: string) =>
  `The browser did not give access to the camera and microphone (${reason}). Allow both for this page and open this again.`;
export const recorderFailed = (reason: string) =>
  `The browser could not start filming (${reason}). Close the camera and open it again.`;

// The browser refused or failed; `reason` is the name of its error, such as NotAllowedError.
class CameraFailure extends Schema.TaggedError<CameraFailure>()("CameraFailure", {
  reason: Schema.String,
}) {}

export interface CameraDeviceShape {
  // Opens the camera and the microphone and keeps them open, letting go of any opened before.
  readonly open: Effect.Effect<void, CameraFailure>;
  // Shows the open camera in `video`, or nothing when `live` is false.
  readonly show: (video: HTMLVideoElement, live: boolean) => Effect.Effect<void>;
  // Films until `stop`, then gives the footage. Interrupted, it drops the footage.
  readonly film: Effect.Effect<File, CameraFailure>;
  readonly stop: Effect.Effect<void>;
  // Closes the camera and the microphone.
  readonly release: Effect.Effect<void>;
}

const releaseStream = (stream: MediaStream) => {
  for (const track of stream.getTracks()) track.stop();
};

const browserDevice = Effect.gen(function* () {
  let stream: MediaStream | undefined;
  let recorder: MediaRecorder | undefined;
  const release = Effect.sync(() => {
    if (stream) releaseStream(stream);
    stream = undefined;
  });
  // The Layer closes when the Camera unmounts: the camera light goes off with it.
  yield* Effect.addFinalizer(() => release);
  return CameraDevice.of({
    open: Effect.tryPromise({
      // Upright, like a phone, because a filmed scene is almost always for a Short.
      try: (signal) =>
        navigator.mediaDevices
          .getUserMedia({
            video: {
              width: { ideal: 1080 },
              height: { ideal: 1920 },
              aspectRatio: { ideal: 9 / 16 },
            },
            audio: true,
          })
          .then((opened) => {
            // Asked again or closed while the browser decided: this one is not wanted.
            if (signal.aborted) releaseStream(opened);
            return opened;
          }),
      catch: (error) => new CameraFailure({ reason: (error as Error).name }),
    }).pipe(
      Effect.flatMap((opened) =>
        Effect.sync(() => {
          if (stream) releaseStream(stream);
          stream = opened;
        }),
      ),
    ),
    show: (video, live) =>
      Effect.sync(() => {
        video.srcObject = live ? (stream ?? null) : null;
      }),
    film: Effect.callback<File, CameraFailure>((resume) => {
      const chunks: Array<Blob> = [];
      let running: MediaRecorder;
      try {
        running = new MediaRecorder(stream!, {
          mimeType: MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
            ? "video/webm;codecs=vp9,opus"
            : "video/webm",
        });
        running.ondataavailable = (event) => {
          if (event.data.size) chunks.push(event.data);
        };
        running.onstop = () =>
          resume(
            Effect.succeed(new File(chunks, `camera-${Date.now()}.webm`, { type: "video/webm" })),
          );
        running.start(250);
      } catch (error) {
        resume(Effect.fail(new CameraFailure({ reason: (error as Error).name })));
        return;
      }
      recorder = running;
      return Effect.sync(() => {
        running.ondataavailable = null;
        running.onstop = null;
        if (running.state !== "inactive") running.stop();
        if (recorder === running) recorder = undefined;
      });
    }),
    stop: Effect.sync(() => {
      recorder?.stop();
      recorder = undefined;
    }),
    release,
  });
});

// What the fake was asked to do, in order, for a test to read.
export type CameraDeviceCall = "open" | "film" | "stop" | "dropped" | "release";

export class CameraDevice extends Context.Service<CameraDevice, CameraDeviceShape>()(
  "@sketchcast/web/Camera/CameraDevice",
) {
  static readonly layerBrowser = Layer.effect(CameraDevice, browserDevice);

  // No camera: `open` and `film` fail with the given reason, or succeed. `calls` records what
  // ran, closing the Layer included.
  static readonly layerFake = (
    options: {
      readonly calls?: Array<CameraDeviceCall>;
      readonly openFails?: string;
      readonly filmFails?: string;
    } = {},
  ) =>
    Layer.effect(
      CameraDevice,
      Effect.gen(function* () {
        const calls = options.calls ?? [];
        let stopped: Deferred.Deferred<void> | undefined;
        const release = Effect.sync(() => void calls.push("release"));
        yield* Effect.addFinalizer(() => release);
        return CameraDevice.of({
          open: Effect.suspend(() => {
            calls.push("open");
            return options.openFails === undefined
              ? Effect.void
              : Effect.fail(new CameraFailure({ reason: options.openFails }));
          }),
          show: () => Effect.void,
          film: Effect.suspend(() => {
            calls.push("film");
            if (options.filmFails !== undefined)
              return Effect.fail(new CameraFailure({ reason: options.filmFails }));
            const done = Deferred.makeUnsafe<void>();
            stopped = done;
            return Deferred.await(done).pipe(
              Effect.as(new File(["footage"], "camera-test.webm", { type: "video/webm" })),
              Effect.onInterrupt(() => Effect.sync(() => void calls.push("dropped"))),
            );
          }),
          stop: Effect.suspend(() => {
            calls.push("stop");
            return stopped === undefined ? Effect.void : Deferred.succeed(stopped, undefined);
          }),
          release,
        });
      }),
    );
}

// Asking: the browser has not answered yet. Failed stays until the camera is closed and opened again.
export const CameraModel = UiSchema.TaggedEnum({
  Asking: {},
  Ready: {},
  Recording: { elapsed: Schema.Number },
  Failed: { message: Schema.String },
});
export type CameraModel = typeof CameraModel.Type;

export const CameraMessage = UiSchema.TaggedEnum({
  SucceededOpenCamera: {},
  // `reason` is the name of the browser's error, such as NotAllowedError.
  FailedOpenCamera: { reason: Schema.String },
  ClickedStart: {},
  SucceededFilmCamera: { file: Schema.instanceOf(File) },
  FailedFilmCamera: { reason: Schema.String },
  Ticked: { seconds: Schema.Number },
  ClickedStop: {},
});

export const CameraEvents = UiSchema.TaggedEnum({
  // The footage of a take that was stopped. The owner adds it to the scene.
  Filmed: { file: Schema.instanceOf(File) },
});
export type CameraEvents = typeof CameraEvents.Type;

export class OpenCamera extends Command.Service<OpenCamera>()("camera/OpenCamera", {
  success: CameraMessage,
  mode: "switch",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const device = yield* CameraDevice;
      return () =>
        device.open.pipe(
          Effect.match({
            onSuccess: () => CameraMessage.SucceededOpenCamera(),
            onFailure: ({ reason }) => CameraMessage.FailedOpenCamera({ reason }),
          }),
        );
    }),
  );
}

// Films until StopRecorder, then answers with the footage.
export class FilmCamera extends Command.Service<FilmCamera>()("camera/FilmCamera", {
  success: CameraMessage,
  mode: "switch",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const device = yield* CameraDevice;
      return () =>
        device.film.pipe(
          Effect.match({
            onSuccess: (file) => CameraMessage.SucceededFilmCamera({ file }),
            onFailure: ({ reason }) => CameraMessage.FailedFilmCamera({ reason }),
          }),
        );
    }),
  );
}

export class StopRecorder extends Command.Service<StopRecorder>()("camera/StopRecorder", {}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const device = yield* CameraDevice;
      return () => device.stop;
    }),
  );
}

export class ReleaseCamera extends Command.Service<ReleaseCamera>()("camera/ReleaseCamera", {}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const device = yield* CameraDevice;
      return () => device.release;
    }),
  );
}

// Shows the camera in the preview while it is open. The preview goes dark with the element.
const ShowCamera = Mount.make(
  "ShowCamera",
  { args: { live: Schema.Boolean } },
  (node: HTMLVideoElement, _args, changes) =>
    Effect.gen(function* () {
      const device = yield* CameraDevice;
      yield* Stream.runForEach(changes, ({ live }) => device.show(node, live)).pipe(
        Effect.ensuring(device.show(node, false)),
      );
      return Component.noop;
    }),
);

// The seconds that really passed, about once a second.
const ticks = Stream.fromEffectRepeat(
  Effect.gen(function* () {
    const start = yield* Clock.currentTimeMillis;
    yield* Effect.sleep("1 second");
    const end = yield* Clock.currentTimeMillis;
    return CameraMessage.Ticked({ seconds: (end - start) / 1000 });
  }),
);

export const CameraNoDeps = Html.component({
  name: "Camera",
  restore: false,
  model: CameraModel,
  message: CameraMessage,
  events: CameraEvents,
}).make({
  init: ($) => $.set(CameraModel.Asking()).run(OpenCamera.make()),
  update: {
    SucceededOpenCamera: ($) => ($.model._tag === "Asking" ? CameraModel.Ready() : $.model),
    FailedOpenCamera: ($, { reason }) =>
      $.model._tag === "Asking" ? CameraModel.Failed({ message: cameraBlocked(reason) }) : $.model,
    ClickedStart: ($) =>
      $.model._tag === "Ready"
        ? $.set(CameraModel.Recording({ elapsed: 0 })).run(FilmCamera.make())
        : $.model,
    Ticked: ($, { seconds }) =>
      $.model._tag === "Recording"
        ? CameraModel.Recording({ elapsed: $.model.elapsed + seconds })
        : $.model,
    ClickedStop: ($) =>
      $.model._tag === "Recording" ? $.set(CameraModel.Ready()).run(StopRecorder.make()) : $.model,
    // Footage that arrives once a new take has started is not handed over.
    SucceededFilmCamera: ($, { file }) =>
      $.model._tag === "Ready" ? $.emit(CameraEvents.Filmed({ file })) : $.model,
    FailedFilmCamera: ($, { reason }) =>
      $.model._tag === "Recording"
        ? $.set(CameraModel.Failed({ message: recorderFailed(reason) })).run(ReleaseCamera.make())
        : $.model,
  },
  view: (h, model) =>
    h.div.attr("data-c", "Camera").children(
      h.video
        .attrs({ autoplay: "", muted: "", playsinline: "" })
        .onMount(ShowCamera({ live: model._tag === "Ready" || model._tag === "Recording" })),
      model._tag === "Failed" && h.p.class("problem").children(model.message),
      model._tag === "Ready" &&
        h.button
          .attr("type", "button")
          .class("go")
          .on("click", CameraMessage.ClickedStart())
          .children("● Start filming"),
      model._tag === "Recording" &&
        h.button
          .attr("type", "button")
          .class("go", "on")
          .on("click", CameraMessage.ClickedStop())
          .children(`■ Stop and use it · ${Math.floor(model.elapsed)} s`),
      model._tag === "Asking"
        ? h.small("Waiting for the camera…")
        : model._tag !== "Failed" &&
            h.small(
              "Say your sentences to the camera. When you stop, the footage becomes this scene and keeps its own sound.",
            ),
    ),
  subscriptions: ({ model }) => [model._tag === "Recording" && Subscription.make("Tick", ticks)],
});

// The Commands over one device. Each Camera builds its own, so closing one lets go of its camera.
export const provideCamera = (device: Layer.Layer<CameraDevice>) =>
  Component.provide(
    Layer.mergeAll(
      OpenCamera.layer,
      FilmCamera.layer,
      StopRecorder.layer,
      ReleaseCamera.layer,
    ).pipe(Layer.provideMerge(device)),
    { local: true },
  );

export const Camera = CameraNoDeps.pipe(provideCamera(CameraDevice.layerBrowser));
