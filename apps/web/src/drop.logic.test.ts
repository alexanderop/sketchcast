import { describe, expect, it } from "vite-plus/test";

import { dropOf, libraryRefusalOf, MAX_BYTES, overlayOf, reasonOf } from "./drop.logic";

const png = { type: "image/png", size: 2000 };
const webm = { type: "video/webm", size: 2000 };

describe("dropOf", () => {
  it("puts a picture into a screenshot scene and a video into a clip scene", () => {
    expect(dropOf(png, "shot")).toEqual({ _tag: "Use" });
    expect(dropOf({ type: "image/jpeg" }, "shot")).toEqual({ _tag: "Use" });
    expect(dropOf(webm, "clip")).toEqual({ _tag: "Use" });
    expect(dropOf({ type: "video/quicktime" }, "clip")).toEqual({ _tag: "Use" });
  });

  it("does nothing on a scene that takes no file", () => {
    expect(dropOf(png, "code")).toEqual({ _tag: "WrongScene", sceneType: "code" });
    expect(dropOf(png, undefined)).toEqual({ _tag: "WrongScene" });
  });

  it("refuses a file the scene cannot show", () => {
    expect(dropOf(webm, "shot")).toEqual({ _tag: "WrongType", wants: "shot" });
    expect(dropOf(png, "clip")).toEqual({ _tag: "WrongType", wants: "clip" });
    expect(dropOf({ type: "text/plain" }, "shot")).toEqual({ _tag: "WrongType", wants: "shot" });
    expect(dropOf({ type: "image/gif" }, "shot")).toEqual({ _tag: "WrongType", wants: "shot" });
  });

  it("refuses a file that is too large, once its size is known", () => {
    expect(dropOf({ type: "video/mp4", size: MAX_BYTES + 1 }, "clip")).toEqual({
      _tag: "TooLarge",
    });
    expect(dropOf({ type: "video/mp4" }, "clip")).toEqual({ _tag: "Use" });
  });
});

describe("what the editor says", () => {
  it("names the scene a drop goes into", () => {
    expect(overlayOf({ _tag: "Use" }, 3)).toBe("Drop to use it in scene 3");
  });

  it("asks for the right scene first", () => {
    expect(overlayOf({ _tag: "WrongScene", sceneType: "code" }, 3)).toBe(
      "Scene 3 is a code scene: select a screenshot or a clip scene first",
    );
  });

  it("says what a scene takes", () => {
    expect(reasonOf({ _tag: "WrongType", wants: "shot" })).toBe(
      "A screenshot scene takes a PNG, JPG or WebP picture",
    );
    expect(overlayOf({ _tag: "WrongType", wants: "clip" }, 2)).toBe(
      "A recording scene takes a WebM, MP4 or MOV video",
    );
    expect(reasonOf({ _tag: "TooLarge" })).toBe("The file is over 1 GB");
  });
});

describe("libraryRefusalOf", () => {
  it("keeps pictures and recordings whatever scene is selected", () => {
    expect(libraryRefusalOf(png)).toBeUndefined();
    expect(libraryRefusalOf(webm)).toBeUndefined();
  });

  it("refuses other files and files over the ceiling", () => {
    expect(libraryRefusalOf({ type: "audio/mpeg", size: 10 })).toMatch(/takes PNG/);
    expect(libraryRefusalOf({ type: "image/png", size: MAX_BYTES + 1 })).toBe(
      "The file is over 1 GB",
    );
  });
});
