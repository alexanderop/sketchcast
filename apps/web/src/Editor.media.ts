// The sound and the files the editor hands to the browser: one voice clip played to its end, and
// the rendered video saved to the downloads. A Command captures it, so a test fakes it here.
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

export interface MediaShape {
  // Plays the clip and ends when it has played to its end. Interrupting it pauses the sound.
  readonly playVoice: (url: string) => Effect.Effect<void>;
  // Asks the browser to save the file at `url`, as a link with `download` would.
  readonly download: (url: string) => Effect.Effect<void>;
}

const playVoice = Effect.fn("Media.playVoice")((url: string) =>
  Effect.callback<void>((resume) => {
    const audio = new Audio(url);
    const done = () => resume(Effect.void);
    audio.addEventListener("ended", done, { once: true });
    // A clip that cannot play ends at once instead of holding the part back.
    audio.addEventListener("error", done, { once: true });
    audio.play().catch(done);
    return Effect.sync(() => audio.pause());
  }),
);

const download = Effect.fn("Media.download")((url: string) =>
  Effect.sync(() => {
    const link = document.createElement("a");
    link.href = url;
    link.click();
  }),
);

export class Media extends Context.Service<Media, MediaShape>()("@sketchcast/web/Editor/Media") {
  static readonly layerBrowser = Layer.succeed(Media, Media.of({ playVoice, download }));

  // A fake that plays every clip to its end at once and records what it played and saved.
  static readonly layerTest = (record: { played: Array<string>; downloaded: Array<string> }) =>
    Layer.succeed(
      Media,
      Media.of({
        playVoice: (url) => Effect.sync(() => void record.played.push(url)),
        download: (url) => Effect.sync(() => void record.downloaded.push(url)),
      }),
    );
}
