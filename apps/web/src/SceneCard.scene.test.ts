import { HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { SceneCards } from "./SceneCard.cases.ts";

const one = (scene: Record<string, unknown> & { type: string }) =>
  HtmlScene.make(SceneCards, { scenes: [scene] });

describe("SceneCard", () => {
  it.effect("shows four lines of code, dims what is out of focus, and marks the verdict", () =>
    Effect.gen(function* () {
      const s = yield* one({
        type: "code",
        code: "a\nb\nc\nd\ne",
        focus: [1],
        verdict: { ok: false, text: "No" },
      });
      s.expect(Locator.text("a\n"))
        .toExist()
        .expect(Locator.text("b\n"))
        .toHaveAttribute("class", "dim")
        .expect(Locator.text("e\n"))
        .toBeAbsent()
        .expect(Locator.attr("class", "dot"))
        .toExist();
    }),
  );

  it.effect("points a screenshot at the video's media, with its region", () =>
    Effect.gen(function* () {
      const s = yield* one({
        type: "shot",
        image: "shots/page.png",
        focus: { x: 0.5, y: 0, w: 0.25, h: 1 },
      });
      s.expect(Locator.attr("src", "/media/fixture/file/shots/page.png"))
        .toExist()
        .expect(Locator.attr("class", "region"))
        .toHaveAttribute("style", "left:50%;top:0%;width:25%;height:100%");
    }),
  );

  it.effect("starts a recording one second after where the scene starts it", () =>
    Effect.gen(function* () {
      const s = yield* one({ type: "clip", video: "clips/demo.webm", from: 2 });
      s.expect(Locator.attr("src", "/media/fixture/file/clips/demo.webm#t=3")).toExist();
    }),
  );

  it.effect("shows a blocks scene by its first code, and a diagram by its nodes", () =>
    Effect.gen(function* () {
      const blocks = yield* one({
        type: "blocks",
        layout: "split",
        blocks: [
          { block: "text", text: "Hi" },
          { block: "code", code: "x()" },
        ],
      });
      blocks
        .expect(Locator.text("x()\n"))
        .toExist()
        .expect(Locator.attr("class", "half"))
        .toExist();
      const sketch = yield* one({
        type: "sketch",
        rows: [{ nodes: [{ id: "a", text: "Model\nstate", accent: true }] }],
      });
      sketch.expect(Locator.text("Model")).toHaveAttribute("class", "accent");
    }),
  );
});
