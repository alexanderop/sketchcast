// @effect-diagnostics nodeBuiltinImport:off -- The test reads the real scripts from disk before any Effect runtime exists.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import { Video } from "./video.ts";

const VIDEOS = NodePath.join(import.meta.dirname, "../../../videos");
const scripts = NodeFS.readdirSync(VIDEOS)
  .map((name) => ({ name, file: NodePath.join(VIDEOS, name, "script.json") }))
  .filter(({ file }) => NodeFS.existsSync(file));

const decode = Schema.decodeUnknownSync(Video);
const decodeExit = Schema.decodeUnknownExit(Video);
const encode = Schema.encodeSync(Video);

describe("Video schema", () => {
  // The schema drops keys it does not know, so a script it cannot round-trip would lose data on save.
  it.each(scripts)("keeps every key of videos/$name/script.json", ({ file }) => {
    const raw: unknown = JSON.parse(NodeFS.readFileSync(file, "utf8"));
    const decoded = decode(raw);
    expect(encode(decoded)).toEqual(raw);
  });

  // Saving goes through the schema, so its field order decides the diff a save makes.
  it("writes the showcase scenes back in the order they were written", () => {
    const file = NodePath.join(VIDEOS, "showcase", "script.json");
    const raw = JSON.parse(NodeFS.readFileSync(file, "utf8")) as { parts: { scenes: object[] }[] };
    const encoded = encode(decode(raw));
    const keysOf = (video: { parts: ReadonlyArray<{ scenes: ReadonlyArray<object> }> }) =>
      video.parts.flatMap((part) => part.scenes.map((scene) => Object.keys(scene)));
    expect(keysOf(encoded)).toEqual(keysOf(raw));
  });

  it("rejects a scene of an unknown type", () => {
    const result = decodeExit({
      title: "x",
      parts: [{ name: "p", scenes: [{ type: "hologram", say: "hi" }] }],
    });
    expect(result._tag).toBe("Failure");
  });

  it("keeps a target length through decode and encode, written after the format", () => {
    const raw = {
      title: "x",
      format: "short",
      targetSeconds: 90,
      parts: [{ name: "p", scenes: [{ type: "keyword", text: "hi", say: "hi" }] }],
    };
    const encoded = encode(decode(raw));
    expect(encoded).toEqual(raw);
    expect(Object.keys(encoded)).toEqual(["title", "format", "targetSeconds", "parts"]);
  });
});
