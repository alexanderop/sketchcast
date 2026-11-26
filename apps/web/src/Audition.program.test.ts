import { describe, expect, it } from "vite-plus/test";

import { story } from "../test/story";
import { Audition, type AuditionProps, type PlayClip } from "./Audition.program";

// Part 0 has the sentences 0 and 1. Part 1 has sentence 2, and sentence 3 without a voice.
const props: AuditionProps = {
  parts: [
    {
      lines: [
        { index: 0, source: "ai" },
        { index: 1, source: "recorded" },
      ],
    },
    {
      lines: [
        { index: 2, source: "ai" },
        { index: 3, source: "none" },
      ],
    },
  ],
};
const clip = (line: number, source?: "ai" | "recorded"): PlayClip => ({
  _tag: "PlayClip",
  line,
  ...(source ? { source } : {}),
});
const ended = { _tag: "EndedClip" } as const;
const listen = (part: number) => ({ _tag: "ClickedListen", part }) as const;
const audition = (source: "ai" | "recorded") =>
  ({ _tag: "ClickedAudition", line: 1, source }) as const;

describe("listening to a part", () => {
  it("plays its sentences one after the other and stops at the end", () => {
    const voice = story(Audition, props).send(listen(0));
    expect(voice.model).toEqual({ _tag: "Part", part: 0, position: 0 });

    voice.resolve(clip(0), ended);
    expect(voice.model).toEqual({ _tag: "Part", part: 0, position: 1 });

    voice.resolve(clip(1), ended);
    expect(voice.model).toEqual({ _tag: "Silent" });
    expect(voice.pending).toEqual([]);
  });

  it("stops at the first sentence without a voice", () => {
    const voice = story(Audition, props).send(listen(1)).resolve(clip(2), ended);
    expect(voice.model).toEqual({ _tag: "Silent" });
    expect(voice.pending).toEqual([]);
  });

  it("stops when the same part is clicked again", () => {
    const voice = story(Audition, props).send(listen(0)).send(listen(0));
    expect(voice.model).toEqual({ _tag: "Silent" });
    expect(voice.interrupted).toEqual([clip(0)]);
  });

  it("switches to another part and stops the first one", () => {
    const voice = story(Audition, props).send(listen(0)).send(listen(1));
    expect(voice.model).toEqual({ _tag: "Part", part: 1, position: 0 });
    expect(voice.interrupted).toEqual([clip(0)]);
    expect(voice.pending).toEqual([clip(2)]);
  });
});

describe("comparing the versions of a sentence", () => {
  it("plays one version and falls silent when it ends", () => {
    const voice = story(Audition, props).send(audition("recorded"));
    expect(voice.model).toEqual({ _tag: "Take", source: "recorded" });

    voice.resolve(clip(1, "recorded"), ended);
    expect(voice.model).toEqual({ _tag: "Silent" });
  });

  it("stops when the same version is clicked again", () => {
    const voice = story(Audition, props).send(audition("ai")).send(audition("ai"));
    expect(voice.model).toEqual({ _tag: "Silent" });
    expect(voice.interrupted).toEqual([clip(1, "ai")]);
  });

  it("takes over from a part that is playing", () => {
    const voice = story(Audition, props).send(listen(0)).send(audition("ai"));
    expect(voice.model).toEqual({ _tag: "Take", source: "ai" });
    expect(voice.interrupted).toEqual([clip(0)]);
    expect(voice.pending).toEqual([clip(1, "ai")]);
  });
});

it("falls silent when a recording starts", () => {
  const voice = story(Audition, props).send(listen(0)).send({ _tag: "StartedRecording" });
  expect(voice.model).toEqual({ _tag: "Silent" });
  expect(voice.interrupted).toEqual([clip(0)]);
});
