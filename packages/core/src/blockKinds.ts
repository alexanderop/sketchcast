// What each kind of block can do. A new kind of block fails to compile here until it is listed,
// and the renderer, the rules and the editor read this table instead of keeping their own lists.
import type { Block } from "@sketchcast/contracts/video";

interface Traits {
  /** Written out letter by letter by a `type` entrance. */
  readonly typed: boolean;
  /** Shown row by row by `reveal`. */
  readonly revealed: boolean;
  /** Lines kept bright by `highlight`. */
  readonly highlighted: boolean;
}

export const BLOCK_KINDS: Record<Block["block"], Traits> = {
  code: { typed: true, revealed: false, highlighted: true },
  text: { typed: true, revealed: false, highlighted: false },
  verdict: { typed: true, revealed: false, highlighted: false },
  image: { typed: false, revealed: false, highlighted: false },
  list: { typed: false, revealed: true, highlighted: false },
  terminal: { typed: false, revealed: true, highlighted: false },
  tree: { typed: false, revealed: false, highlighted: true },
  chart: { typed: false, revealed: true, highlighted: false },
};

/** The traits of a kind named in a script, or none for a kind the format does not have. */
export const traitsOf = (kind: string | undefined): Traits | undefined =>
  kind !== undefined && Object.hasOwn(BLOCK_KINDS, kind)
    ? BLOCK_KINDS[kind as Block["block"]]
    : undefined;
