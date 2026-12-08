import { readFileSync } from "node:fs";
import { decodeVideoSync, Video } from "@sketchcast/contracts/video";
import { describe, expect, it } from "vite-plus/test";

import {
  DraftVideo,
  draftOf,
  placeOf,
  replaceSceneAt,
  sceneAs,
  sceneAt,
  setField,
  setSetting,
  updateSceneAt,
} from "./Draft";

const draft: DraftVideo = draftOf({
  title: "Vapor",
  sound: false,
  parts: [
    {
      name: "One",
      scenes: [
        { type: "statement", say: "First.", text: "HI" },
        { type: "keyword", say: "Second.", text: "ref" },
      ],
    },
    { name: "Two", scenes: [{ type: "statement", say: "Third.", text: "BYE" }] },
  ],
});

describe("draft helpers", () => {
  it("round-trips the showcase with its narration settings when only the title changes", () => {
    const showcase = JSON.parse(
      readFileSync(new URL("../../../../videos/showcase/script.json", import.meta.url), "utf8"),
    );
    const original = { ...showcase, speed: 1.18 };
    const edited = { ...draftOf(decodeVideoSync(original)), title: "Another title" };
    expect(decodeVideoSync(edited)).toEqual({ ...original, title: "Another title" });
  });
  it("keeps the target length through the draft", () => {
    const original = {
      title: "Vapor",
      targetSeconds: 90,
      parts: [{ name: "One", scenes: [{ type: "statement", say: "First.", text: "HI" }] }],
    };
    expect(decodeVideoSync(draftOf(decodeVideoSync(original)))).toEqual(original);
  });

  it("lists every top-level field of the script, in order", () => {
    expect(Object.keys(DraftVideo.fields)).toEqual(Object.keys(Video.fields));
  });

  it("finds a scene by its index across parts", () => {
    expect(placeOf(draft, 2)).toEqual({ part: 1, scene: 0 });
    expect(sceneAt(draft, 1)?.say).toBe("Second.");
    expect(placeOf(draft, 3)).toBeUndefined();
  });

  it("replaces one scene and keeps everything else as it was", () => {
    const next = updateSceneAt(draft, 2, (scene) => setField(scene, "text", "CIAO"));
    expect(sceneAt(next, 2)?.["text"]).toBe("CIAO");
    expect(sceneAt(draft, 2)?.["text"]).toBe("BYE");
    expect(next.parts[0]).toBe(draft.parts[0]);
    expect(replaceSceneAt(draft, 9, { type: "code" })).toBe(draft);
  });

  it("drops a field or a setting set to undefined", () => {
    expect("text" in setField(sceneAt(draft, 0)!, "text", undefined)).toBe(false);
    expect("sound" in setSetting(draft, "sound", undefined)).toBe(false);
    expect(setSetting(draft, "style", "tutorial").style).toBe("tutorial");
  });

  it("reads a scene as its kind only when the type matches", () => {
    expect(sceneAs(sceneAt(draft, 1)!, "keyword")?.text).toBe("ref");
    expect(sceneAs(sceneAt(draft, 1)!, "code")).toBeUndefined();
  });
});
