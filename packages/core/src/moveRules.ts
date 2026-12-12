import { cueWords, estimated } from "./cues.ts";
import { LIMITS } from "./limits.ts";
import type { Move, CanvasScene } from "./types.ts";

export function timingProblems(steps: CanvasScene["steps"]) {
  const timed = steps.map((step) => ({ moves: estimated(step) }));
  return [
    ...timed.flatMap(({ moves }, n) => {
      const words = cueWords(steps[n]!.say);
      return [
        ...sentenceProblems(moves, n),
        ...moves.flatMap((move) =>
          move.cue !== undefined && !words.some((w) => w.word === move.cue?.toLowerCase())
            ? [
                `step ${n + 1} has no spoken cue "${move.cue}" for "${move.on}". Pick a word from this sentence.`,
              ]
            : [],
        ),
      ];
    }),
    ...orderProblems(timed),
  ];
}
/**
 * What is wrong with the moves of one sentence taken together: a thing may go to a few places
 * while it is spoken, each at a moment of its own.
 */
function sentenceProblems(moves: ReadonlyArray<Move>, sentence: number): string[] {
  const afters = new Map<string, number[]>();
  for (const move of moves)
    if (move.do === "move") afters.set(move.on, [...(afters.get(move.on) ?? []), move.after ?? 0]);
  return [...afters].flatMap(([on, times]) => [
    ...(times.length > LIMITS.movesPerSentence
      ? [
          `step ${sentence + 1} moves "${on}" ${times.length} times. One sentence takes at most ${LIMITS.movesPerSentence} moves of one thing; give the rest to the next sentence.`,
        ]
      : []),
    ...(new Set(times).size < times.length
      ? [
          `step ${sentence + 1} moves "${on}" twice at the same moment. Give each move of it in one sentence its own "after", or join their places into one.`,
        ]
      : []),
  ]);
}

/**
 * What leaves before it has come in: a leave, or a swap that gives it away, in an earlier
 * sentence than its enter, its pop or the swap that brings it in, or earlier in the same one.
 */
function orderProblems(steps: ReadonlyArray<{ readonly moves?: ReadonlyArray<Move> }>): string[] {
  const moment = (step: number, move: Move) => step * 1000 + (move.after ?? 0);
  const ins = new Map<string, number>();
  const outs = new Map<string, { at: number; step: number }>();
  steps.forEach((step, n) => {
    for (const move of step.moves ?? []) {
      const at = moment(n, move);
      const comes =
        move.do === "enter" || move.do === "pop"
          ? move.on
          : move.do === "swap"
            ? move.with
            : undefined;
      if (comes !== undefined && !ins.has(comes)) ins.set(comes, at);
      if ((move.do === "leave" || move.do === "swap") && !outs.has(move.on))
        outs.set(move.on, { at, step: n });
    }
  });
  return [...outs].flatMap(([on, out]) => {
    const enters = ins.get(on);
    return enters !== undefined && out.at < enters
      ? [
          `"${on}" leaves in step ${out.step + 1} before it comes in, in step ${Math.floor(enters / 1000) + 1}. Let it leave after its entrance.`,
        ]
      : [];
  });
}
