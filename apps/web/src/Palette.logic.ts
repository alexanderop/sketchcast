// What the command palette lists: every scene of the open video with the sentences it says, the
// parts, the videos in the library and the actions. Each item says what selecting it does, as data;
// `Palette.ts` carries it out.
import * as Schema from "effect/Schema";

import { GROUPS } from "./actions.logic.ts";
import type { DraftPart } from "./domain/Draft.ts";
import { ActionId as ActionIdSchema, type Action, type ActionId } from "./domain/Editor.ts";
import { labelOf } from "./scenes.ts";

export type PaletteRun =
  | { readonly _tag: "Scene"; readonly index: number }
  | { readonly _tag: "Video"; readonly name: string }
  | { readonly _tag: "Action"; readonly id: ActionId };

// The same as a Schema, for the event that carries it.
export const PaletteRun = Schema.Union([
  Schema.TaggedStruct("Scene", { index: Schema.Number }),
  Schema.TaggedStruct("Video", { name: Schema.String }),
  Schema.TaggedStruct("Action", { id: ActionIdSchema }),
]);

export interface PaletteItem {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly suffix?: string;
  readonly kbds?: string[];
  readonly disabled?: boolean;
  readonly run: PaletteRun;
}

export interface PaletteGroup {
  readonly id: string;
  readonly label: string;
  readonly items: PaletteItem[];
}

export interface PaletteInput {
  readonly parts: ReadonlyArray<DraftPart>;
  readonly videos: ReadonlyArray<string>;
  // The video that is open now.
  readonly current?: string | undefined;
  // A slow job runs: another video cannot open meanwhile.
  readonly busy: boolean;
  readonly actions: ReadonlyArray<Action>;
}

export function paletteGroupsOf({ parts, videos, current, busy, actions }: PaletteInput) {
  let first = 0;
  const scenes: PaletteItem[] = [];
  const partItems: PaletteItem[] = [];
  parts.forEach((part, p) => {
    const at = first;
    part.scenes.forEach((scene, s) =>
      scenes.push({
        id: `scene-${at + s}`,
        label: `${at + s + 1} · ${labelOf(scene.type)}`,
        description: (scene.steps ? scene.steps.map((step) => step.say) : [scene.say ?? ""])
          .filter(Boolean)
          .join(" "),
        suffix: part.name,
        run: { _tag: "Scene", index: at + s },
      }),
    );
    partItems.push({
      id: `part-${p}`,
      label: part.name,
      suffix: part.scenes.length ? `part ${p + 1} · scene ${at + 1}` : `part ${p + 1} · empty`,
      disabled: part.scenes.length === 0,
      run: { _tag: "Scene", index: at },
    });
    first += part.scenes.length;
  });
  const groups: PaletteGroup[] = [
    { id: "scenes", label: "Scenes", items: scenes },
    { id: "parts", label: "Parts", items: partItems },
    {
      id: "videos",
      label: "Videos",
      items: videos.map((name) => ({
        id: `video-${name}`,
        label: name,
        ...(name === current && { suffix: "open now" }),
        disabled: busy || name === current,
        run: { _tag: "Video", name },
      })),
    },
    // The palette itself is the one action it does not list.
    ...GROUPS.map((group) => ({
      id: `actions-${group}`,
      label: group,
      items: actions
        .filter((action) => action.group === group && action.id !== "palette")
        .map((action) => ({
          id: `action-${action.id}`,
          label: action.label,
          // A key that works only on a scene's own card is not one the palette's row can promise.
          ...(action.kbds && !action.onScene && { kbds: [...action.kbds] }),
          disabled: action.disabled,
          run: { _tag: "Action" as const, id: action.id },
        })),
    })),
  ];
  return groups.filter((group) => group.items.length);
}

// A piece of a shown text, marked where it matches the search.
export interface Piece {
  readonly text: string;
  readonly mark: boolean;
}

export interface FoundItem {
  readonly item: PaletteItem;
  readonly label: ReadonlyArray<Piece>;
  readonly description: ReadonlyArray<Piece>;
  readonly suffix: ReadonlyArray<Piece>;
}

export interface FoundGroup {
  readonly id: string;
  readonly label: string;
  readonly items: ReadonlyArray<FoundItem>;
}

/** `text` cut where `query` occurs, ignoring case. An empty query marks nothing. */
export function piecesOf(text: string, query: string): Piece[] {
  const needle = query.toLowerCase();
  if (needle === "" || text === "") return text === "" ? [] : [{ text, mark: false }];
  const haystack = text.toLowerCase();
  const pieces: Piece[] = [];
  let from = 0;
  for (let at = haystack.indexOf(needle); at !== -1; at = haystack.indexOf(needle, from)) {
    if (at > from) pieces.push({ text: text.slice(from, at), mark: false });
    pieces.push({ text: text.slice(at, at + needle.length), mark: true });
    from = at + needle.length;
  }
  if (from < text.length) pieces.push({ text: text.slice(from), mark: false });
  return pieces;
}

/**
 * The rows that say `query` in their label, sentences or suffix, in the order of the groups, with
 * the words that match marked. Every word of every sentence is searchable and nothing is cut off:
 * a video has a few dozen scenes, not thousands. An empty search lists everything.
 */
export function searchPalette(
  groups: ReadonlyArray<PaletteGroup>,
  query: string,
): ReadonlyArray<FoundGroup> {
  const needle = query.trim();
  const found = groups.map((group) => ({
    id: group.id,
    label: group.label,
    items: group.items.flatMap((item): FoundItem[] => {
      const label = piecesOf(item.label, needle);
      const description = piecesOf(item.description ?? "", needle);
      const suffix = piecesOf(item.suffix ?? "", needle);
      const hit = needle === "" || [label, description, suffix].some((p) => p.some((x) => x.mark));
      return hit ? [{ item, label, description, suffix }] : [];
    }),
  }));
  return found.filter((group) => group.items.length > 0);
}
