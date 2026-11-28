// How long the transition of a move takes. The renderer and the editor's timeline both ask, so
// a chip in the timeline is as long as the transition on the picture.

interface Paced {
  readonly do: string;
  readonly how?: string | undefined;
  readonly for?: number | undefined;
}

/** How long a transition takes: what the move says, or the usual length of its kind. */
export function lengthOf(move: Paced, chars = 12): number {
  if (move.for !== undefined) return move.for;
  if (move.do === "swap") return move.how === "shift" ? 0.7 : move.how === "morph" ? 0.6 : 0.55;
  if (move.do === "move") return 0.6;
  if (move.do === "leave") return move.how === "draw" ? 0.45 : 0.3;
  if (move.do === "pop") return 0.38;
  if (move.do !== "enter") return 0.3;
  if (move.how === "type") return Math.min(1.2, Math.max(2, chars) * 0.035);
  if (move.how === "draw") return 0.6;
  if (move.how === "wipe" || move.how === "dissolve") return 0.5;
  return move.how === "slide" ? 0.45 : 0.4;
}

/** How long a scene takes to come in from the one before it: nothing for a hard cut. */
export function intoLength(into: string | undefined): number {
  if (into === "wipe" || into === "dissolve" || into === "zoom") return 0.5;
  return into === "fade" || into === "push" || into === "rise" ? 0.4 : 0;
}
