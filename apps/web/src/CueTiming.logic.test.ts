import { expect, it } from "vite-plus/test";
import { placedChips, retimeMove, setMoveAfter } from "./Place.logic.ts";
import { timingOf, changesOf, secondOf } from "./Layers.logic.ts";
import { setMoveOption } from "./BlocksForm.logic.ts";

const scene = {
  type: "canvas",
  items: [{ id: "box", is: "rect", x: 0.1, y: 0.3, w: 0.2, h: 0.2 }],
  steps: [{ say: "Ready then go.", moves: [{ on: "box", do: "enter", cue: "go" }] }],
};
const program = {
  scenes: [{ start: 2, duration: 4 }],
  clips: [{ kind: "voice", line: 0, start: 2.3, cues: [{ word: "go", at: 1.75 }] }],
};
it("places the layer and chip at the spoken word, retaining the cue when adding a delay", () => {
  const delayed = setMoveAfter(scene, 0, 0, 0.2, true);
  const timing = timingOf(program, [delayed], 0)!;
  const change = changesOf(delayed, scene.items[0]!, new Set(["box"]), timing)[0]!;
  expect(secondOf(timing, change)).toBeCloseTo(4.25);
  expect(placedChips(program, [delayed])[0]?.at).toBeCloseTo(4.25);
  expect(placedChips(program, [retimeMove(delayed, 0, 0, 1.5)])[0]?.at).toBe(3.5);
  expect(setMoveOption(scene, 0, 0, "cue", "").steps?.[0]).toEqual({
    say: "Ready then go.",
    moves: [{ on: "box", do: "enter" }],
  });
});
