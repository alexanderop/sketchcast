import { seconds as secondsOf } from "@sketchcast/core/facts";
import { peaksOf } from "@sketchcast/core/voice";
import * as Cache from "effect/Cache";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

// Facts read from media files. Lengths and waveforms cost an ffmpeg run, so they are remembered
// until the file changes.
export class MediaProbe extends Context.Service<
  MediaProbe,
  {
    // Milliseconds since the epoch, or 0 when the file does not exist.
    readonly modifiedAt: (file: string) => Effect.Effect<number>;
    readonly bytes: (file: string) => Effect.Effect<number>;
    readonly seconds: (file: string) => Effect.Effect<number>;
    readonly peaks: (file: string) => Effect.Effect<ReadonlyArray<number>>;
  }
>()("@sketchcast/server/media/MediaProbe") {}

const SEPARATOR = "\n";

const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;

  const info = (file: string) => fs.stat(file).pipe(Effect.option);

  const modifiedAt = (file: string) =>
    Effect.map(info(file), (found) =>
      found.pipe(
        Option.flatMap((stat) => stat.mtime),
        Option.match({ onNone: () => 0, onSome: (time) => time.getTime() }),
      ),
    );

  const bytes = (file: string) =>
    Effect.map(info(file), (found) =>
      Option.match(found, { onNone: () => 0, onSome: (stat) => Number(stat.size) }),
    );

  const pathOf = (key: string) => key.slice(key.indexOf(SEPARATOR) + 1);
  const keyed = (file: string) =>
    Effect.map(modifiedAt(file), (time) => `${time}${SEPARATOR}${file}`);

  const lengths = yield* Cache.make({
    capacity: 4096,
    lookup: (key: string) => Effect.sync(() => secondsOf(pathOf(key))),
  });
  const waveforms = yield* Cache.make({
    capacity: 4096,
    lookup: (key: string) => Effect.sync(() => peaksOf(pathOf(key))),
  });

  const seconds = Effect.fn("MediaProbe.seconds")(function* (file: string) {
    return yield* Cache.get(lengths, yield* keyed(file));
  });

  const peaks = Effect.fn("MediaProbe.peaks")(function* (file: string) {
    return yield* Cache.get(waveforms, yield* keyed(file));
  });

  return MediaProbe.of({ modifiedAt, bytes, seconds, peaks });
});

export const layer = Layer.effect(MediaProbe, make);
