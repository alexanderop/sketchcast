import * as Option from "effect/Option";
import { describe, expect, it } from "vite-plus/test";

import { mediaRequestOf } from "./mediaRoute.logic.ts";

const request = (path: string) => Option.getOrUndefined(mediaRequestOf(new URL(path, "http://x")));

describe("mediaRequestOf", () => {
  it.each([
    { path: "/media/_sfx/pop.mp3", request: { kind: "asset", folder: "sfx", file: "pop.mp3" } },
    {
      path: "/media/webmcp/file/shots/a%20b.png",
      request: { kind: "file", video: "webmcp", segments: ["shots", "a b.png"] },
    },
    {
      path: "/media/webmcp/clip/recorded/abc123",
      request: { kind: "clip", video: "webmcp", source: "recorded", hash: "abc123" },
    },
    {
      path: "/media/webmcp/video?download",
      request: { kind: "rendered", video: "webmcp", download: true },
    },
    {
      path: "/media/webmcp/voice/3?source=ai",
      request: { kind: "voice", video: "webmcp", line: 3, source: Option.some("ai") },
    },
    {
      path: "/media/webmcp/voice/3",
      request: { kind: "voice", video: "webmcp", line: 3, source: Option.none() },
    },
    { path: "/media/webmcp/voice/x", request: undefined },
    { path: "/media/webmcp/secret/x", request: undefined },
    { path: "/api/videos", request: undefined },
  ])("$path", ({ path, request: expected }) => {
    expect(request(path)).toEqual(expected);
  });
});
