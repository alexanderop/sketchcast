import { expect, it } from "vite-plus/test";
import { createFollower } from "./follow.ts";

/** Runs a follower over stretches of speech (level 0.5) and silence (level 0.01), and returns when the sentence changed. */
function run(expected: number[], stretches: [speaking: boolean, seconds: number][]) {
  const follower = createFollower(expected);
  const changes: number[] = [];
  let time = 0;
  let last = 0;
  for (const [speaking, seconds] of stretches) {
    for (let t = 0; t < seconds; t += 0.02) {
      time += 0.02;
      const index = follower.step(speaking ? 0.5 : 0.01, 0.02);
      if (index !== last) {
        changes.push(Math.round(time * 10) / 10);
        last = index;
      }
    }
  }
  return changes;
}

it("the guide moves when you pause after a sentence, not before", () => {
  // Two sentences of 3 s each. You say the first in 3 s, pause, then start the second.
  expect(
    run(
      [3, 3],
      [
        [true, 3],
        [false, 0.8],
        [true, 3],
      ],
    ),
  ).toEqual([3.4]);
});

it("it waits for a slow reader instead of running ahead", () => {
  // The draft says 2 s, you take 4 s. Nothing moves until you pause.
  expect(
    run(
      [2, 2],
      [
        [true, 3.4],
        [false, 0.6],
        [true, 2],
      ],
    ),
  ).toEqual([3.8]);
});

it("a breath in the middle of a sentence does not end it", () => {
  // A 0.5 s pause after one second of a four second sentence: too early to be the end.
  expect(
    run(
      [4, 2],
      [
        [true, 1],
        [false, 0.5],
        [true, 3],
        [false, 0.6],
        [true, 2],
      ],
    ),
  ).toEqual([4.9]);
});

it("it learns your pace: after one fast sentence the next can end sooner", () => {
  // You read the first sentence in half the draft's time. The second is then expected to be short too.
  const changes = run(
    [4, 4, 4],
    [
      [true, 2.3],
      [false, 0.5],
      [true, 1.6],
      [false, 0.5],
      [true, 2],
    ],
  );
  expect(changes.length).toBe(2);
});

it("it never gets stuck when you do not pause at all", () => {
  expect(run([2, 2], [[true, 6]]).length).toBe(1);
});

it("real speech dips between syllables and still counts as speaking", () => {
  // 3 s of speech that is only loud 60% of the time, in 90 ms bursts, then a pause.
  const choppy: [boolean, number][] = [];
  for (let i = 0; i < 20; i++) choppy.push([true, 0.09], [false, 0.06]);
  expect(run([3, 3], [...choppy, [false, 0.7], [true, 2]]).length).toBe(1);
});
