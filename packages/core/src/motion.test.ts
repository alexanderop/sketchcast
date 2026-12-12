import { expect, it } from "vite-plus/test";
import { cueWords, voiceTrack } from "./cues.ts";
import {
  canvas,
  enter,
  flow,
  label,
  meter,
  onWord,
  parallel,
  say,
  sequence,
  stagger,
  tween,
} from "./motion.ts";
import { checkVideo } from "./rules.ts";
import { clockOf, movesOf } from "./scenes/moves.ts";
import type { ScenePlan } from "./timeline.ts";
import type { CanvasScene } from "./types.ts";

const problems = (scene: CanvasScene) =>
  checkVideo({ title: "Motion", parts: [{ name: "Example", scenes: [scene] }] });
const plan: ScenePlan = {
  start: 5,
  duration: 7,
  beats: [
    {
      file: "one",
      at: 0.3,
      length: 2,
      words: [
        { word: "Go", start: 0.15, end: 0.25 },
        { word: "then", start: 0.45, end: 0.6 },
        { word: "go", start: 1.55, end: 1.75 },
      ],
    },
    { file: "two", at: 3, length: 3 },
  ],
};
const step = say("Go, then go!", onWord("go#2", enter("badge")));
const title = label("badge", "Ready", [0.1, 0.2, 0.8, 0.1]);
it("follows a repeated word in the recorded take and estimates before recording", () => {
  const steps = [step, say("A second sentence.", onWord("second", tween("badge", { x: 0.2 })))];
  const clock = clockOf(plan);
  expect(movesOf(steps, plan).map((m) => clock.when(m))).toEqual([1.85, 4]);
  const clips = voiceTrack(canvas([title], ...steps), plan, 8);
  expect(clips[0]).toMatchObject({
    line: 8,
    start: 5.3,
    cues: [
      { word: "go", at: 0.15 },
      { word: "then", at: 0.45 },
      { word: "go#2", at: 1.55 },
    ],
  });
  expect(cueWords("Don't, don't!").map((c) => c.word)).toEqual(["don't", "don't#2"]);
  expect(problems(canvas([title], ...steps))).toEqual([]);
});
it("flags a removed cue and preserves the existing delay clock", () => {
  expect(problems(canvas([title], { ...step, say: "Go now." })).join(" ")).toContain("go#2");
  expect(clockOf(plan).when({ on: "badge", do: "enter", step: 0, after: 0.7 })).toBe(0.7);
});
it("schedules the next group after the longest parallel movement", () => {
  const moves = sequence(
    parallel(enter("a"), enter("b", "fade", 0.8)),
    stagger(0.15, enter("c"), enter("d")),
  );
  expect(moves.map((m) => m.after)).toEqual([0, 0, 0.8, 0.95]);
});
it("builds editable flow layers and an animated threshold within the canvas limits", () => {
  const route = flow(["open", "build", "verify", "ship"].map((id) => ({ id, text: id, cue: id })));
  expect(problems(canvas(route.items, say("Open build verify ship", route.moves)))).toEqual([]);
  const bar = meter("score", [0.2, 0.3, 0.6, 0.1], 0, 100, 60);
  expect(bar.to(59).place?.color).toBe("bad");
  expect(bar.to(60).place?.color).toBe("good");
  expect(() => bar.to(101)).toThrow(RangeError);
});
