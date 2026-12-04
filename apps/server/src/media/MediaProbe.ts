import type { SpokenWord } from "@sketchcast/contracts/state";
import { seconds as secondsOf } from "@sketchcast/core/facts";
import { peaksOf } from "@sketchcast/core/voice";
import * as Cache from "effect/Cache";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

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
    // When each word of a clip is spoken, from the facts beside it (`facts.ts`). Empty until
    // Whisper has heard the clip, or when the facts belong to an older version of it.
    readonly words: (file: string) => Effect.Effect<ReadonlyArray<SpokenWord>>;
  }
>()("@sketchcast/server/media/MediaProbe") {}

const SEPARATOR = "\n";

// The facts file beside a clip, as `facts.ts` writes it: only what the editor reads.
const StoredFacts = Schema.fromJsonString(
  Schema.Struct({
    size: Schema.Number,
    words: Schema.optionalKey(
      Schema.Array(Schema.Struct({ word: Schema.String, start: Schema.Number })),
    ),
  }),
);
const decodeFacts = Schema.decodeUnknownEffect(StoredFacts);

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

  const words = Effect.fn("MediaProbe.words")(function* (file: string) {
    const beside = file.replace(/\.[^./]+$/, ".json");
    const size = yield* bytes(file);
    return yield* fs.readFileString(beside).pipe(
      Effect.flatMap(decodeFacts),
      Effect.map((facts): ReadonlyArray<SpokenWord> =>
        facts.size === size && facts.words
          ? facts.words.map((word) => ({ word: word.word, at: word.start }))
          : [],
      ),
      Effect.orElseSucceed((): ReadonlyArray<SpokenWord> => []),
    );
  });

  return MediaProbe.of({ modifiedAt, bytes, seconds, peaks, words });
});

export const layer = Layer.effect(MediaProbe, make);
