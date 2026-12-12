import { describe, expect, it } from "vite-plus/test";

import {
  byteRangeOf,
  contentTypeOf,
  isVideoMedia,
  safeName,
  uploadFolderOf,
} from "./media.logic.ts";

describe("storyboard media", () => {
  it.each(["art/team-0.svg", "shots/diagram.SVG"])("serves %s as an SVG image", (file) => {
    expect(isVideoMedia(file)).toBe(true);
    expect(contentTypeOf(file)).toBe("image/svg+xml");
  });

  it("rejects non-media files", () => {
    expect(isVideoMedia("art/team.svg.html")).toBe(false);
  });
});

describe("byteRangeOf", () => {
  it.each([
    { header: undefined, range: undefined },
    { header: "bytes=0-", range: { start: 0, end: 99 } },
    { header: "bytes=10-19", range: { start: 10, end: 19 } },
    { header: "bytes=90-500", range: { start: 90, end: 99 } },
    { header: "bytes=100-", range: undefined },
  ])("$header of 100 bytes", ({ header, range }) => {
    expect(byteRangeOf(header, 100)).toEqual(range);
  });
});

describe("uploads", () => {
  it.each([
    { file: "demo.webm", folder: "clips" },
    { file: "bed.MP3", folder: "music" },
    { file: "release.png", folder: "shots" },
  ])("$file goes to $folder", ({ file, folder }) => {
    expect(uploadFolderOf(file)).toBe(folder);
  });

  it("a file name cannot leave its folder", () => {
    expect(safeName("../../etc/passwd")).toBe("....etcpasswd");
  });
});
