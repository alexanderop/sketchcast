import * as Arbitrary from "effect/Arbitrary";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { describe, expect, it } from "@effect/vitest";

import { Video } from "./video.ts";

const decode = Schema.decodeUnknownSync(Video);
const encode = Schema.encodeSync(Video);

// A thrown error is a defect the checker does not shrink, so it counts as a failed run instead.
const holds = <A>(arbitrary: Arbitrary.Arbitrary<A>, property: (value: A) => boolean, runs = 200) =>
  Arbitrary.checkEffect(
    arbitrary,
    (value) => {
      try {
        return property(value);
      } catch {
        return false;
      }
    },
    { runs },
  ).pipe(Effect.map((result) => expect(Arbitrary.formatCheckFailure(result)).toBeUndefined()));

describe("Video schema, for any video it accepts", () => {
  const videos = Arbitrary.schema(Video);

  it.effect("decodes what it encodes back to the same video", () => {
    return holds(videos, (video) => {
      const back = decode(encode(video));
      expect(back).toEqual(video);
      return true;
    });
  });

  // The editor saves with JSON.stringify, so anything JSON cannot hold (NaN, Infinity) would come
  // back as null and the script would no longer load.
  it.effect("writes the same file when a saved script is opened and saved again", () => {
    return holds(videos, (video) => {
      const saved = JSON.stringify(encode(video));
      return JSON.stringify(encode(decode(JSON.parse(saved)))) === saved;
    });
  });
});
