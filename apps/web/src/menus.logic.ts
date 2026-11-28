// What a right-click offers on a scene, a part or a voice clip, in the outline and on the timeline.
// Each item is plain data: what it says, whether it can run now, and what it does as a message.
// The component attaches the handlers.
import { CANVAS_COLORS } from "@sketchcast/core/canvasLook";

import { HAND_KEYS, SCENE_KEYS } from "./actions.logic.ts";
import { SCENE_ACTIONS, type SceneAction } from "./aiRequests.ts";
import { COLORS, styleStripAt, type Keying } from "./BlocksForm.logic.ts";
import type { SceneData } from "./domain/Draft.ts";
import type { LineState } from "./domain/State.ts";
import {
  entranceOf,
  entrancesFor,
  exitOf,
  kindOf,
  type Order,
  removeThings,
  reorderItems,
  thingAt,
  thingsOf,
} from "./Place.logic.ts";
import { KINDS, labelOf } from "./scenes.ts";

export type MenuDo =
  | { readonly _tag: "AddScene"; readonly part: number; readonly at: number; readonly kind: number }
  | { readonly _tag: "MoveScene"; readonly scene: number; readonly by: number }
  | { readonly _tag: "CopyScene"; readonly scene: number }
  | { readonly _tag: "RemoveScene"; readonly scene: number }
  | { readonly _tag: "Ask"; readonly scene: number; readonly action: SceneAction }
  | { readonly _tag: "PlayFrom"; readonly scene: number }
  | { readonly _tag: "Listen"; readonly part: number }
  | { readonly _tag: "Record"; readonly part: number }
  | { readonly _tag: "RenamePart"; readonly part: number }
  | { readonly _tag: "AddPart"; readonly after: number }
  | { readonly _tag: "RemovePart"; readonly part: number }
  | { readonly _tag: "Audition"; readonly line: number; readonly source: "ai" | "recorded" }
  | { readonly _tag: "UseVoice"; readonly line: number; readonly source: "ai" | "recorded" }
  | { readonly _tag: "RemoveTake"; readonly line: number }
  | { readonly _tag: "Picture"; readonly act: PictureAct; readonly how?: string | undefined };

// What the picture's menu does to the things selected on it.
export type PictureAct =
  | "edit"
  | "enter"
  | "exit"
  | "color"
  | Order
  | "duplicate"
  | "copy"
  | "delete"
  | "paste"
  | "selectAll";

export interface MenuItem {
  readonly label: string;
  readonly type?: "label";
  readonly kbds?: ReadonlyArray<string>;
  readonly disabled?: boolean;
  // Deletes something: drawn in red.
  readonly destructive?: boolean;
  // The way the selection has now: drawn with a tick.
  readonly checked?: boolean;
  // A colour to pick, drawn as a swatch: a group of swatches is one row.
  readonly swatch?: string;
  readonly children?: ReadonlyArray<MenuItem>;
  readonly does?: MenuDo;
}

// Groups of items, drawn with a line between them.
export type Menu = ReadonlyArray<ReadonlyArray<MenuItem>>;

interface PartOfMenu {
  readonly first: number;
  readonly scenes: ReadonlyArray<unknown>;
}

const kinds = (part: number, at: number): MenuItem[] =>
  KINDS.map((kind, index) => ({
    label: kind.label,
    does: { _tag: "AddScene", part, at, kind: index },
  }));

export interface SceneMenuInput {
  readonly index: number;
  readonly scene: SceneData;
  readonly parts: ReadonlyArray<PartOfMenu>;
  // How many notes the check and the critic have about this scene.
  readonly notes: number;
  // A slow job runs.
  readonly busy: boolean;
  readonly agentWorking: boolean;
  // The timeline adds "Play from here".
  readonly playable?: boolean;
}

export function sceneMenu(input: SceneMenuInput): Menu {
  const { index, scene, parts } = input;
  const total = parts.reduce((sum, part) => sum + part.scenes.length, 0);
  const part = Math.max(
    0,
    parts.findIndex((each) => index >= each.first && index < each.first + each.scenes.length),
  );
  const at = index - (parts[part]?.first ?? 0);
  const asking = input.busy || input.agentWorking;
  const play: MenuItem[] = input.playable
    ? [{ label: "Play from here", does: { _tag: "PlayFrom", scene: index } }]
    : [];
  const groups: MenuItem[][] = [
    [{ label: `${index + 1} · ${labelOf(scene.type)}`, type: "label" }],
    play,
    [
      { label: "Add a scene after", children: kinds(part, at + 1) },
      { label: "Add a scene before", children: kinds(part, at) },
    ],
    [
      {
        label: "Move up",
        kbds: SCENE_KEYS.moveSceneUp,
        disabled: index === 0,
        does: { _tag: "MoveScene", scene: index, by: -1 },
      },
      {
        label: "Move down",
        kbds: SCENE_KEYS.moveSceneDown,
        disabled: index >= total - 1,
        does: { _tag: "MoveScene", scene: index, by: 1 },
      },
      {
        label: "Duplicate",
        kbds: SCENE_KEYS.duplicateScene,
        does: { _tag: "CopyScene", scene: index },
      },
      {
        label: "Delete",
        kbds: SCENE_KEYS.deleteScene,
        disabled: total <= 1,
        destructive: true,
        does: { _tag: "RemoveScene", scene: index },
      },
    ],
    [
      { label: "Ask Claude", type: "label" },
      // The same rule as the chips in the inspector: each one starts a paid run.
      ...SCENE_ACTIONS.filter((action) => action.fits(scene)).map((action): MenuItem => ({
        label: action.label,
        disabled: asking || (!!action.needsNotes && input.notes === 0),
        does: { _tag: "Ask", scene: index, action },
      })),
    ],
  ];
  return groups.filter((group) => group.length > 0);
}

export interface PartMenuInput {
  readonly index: number;
  readonly name: string;
  readonly scenes: number;
  // How many parts the video has: the last one cannot go.
  readonly parts: number;
  readonly playing: boolean;
  readonly busy: boolean;
}

export function partMenu(input: PartMenuInput): Menu {
  const { index, scenes } = input;
  return [
    [{ label: `${index + 1} · ${input.name}`, type: "label" }],
    [
      {
        label: input.playing ? "Stop" : "Listen",
        disabled: input.busy,
        does: { _tag: "Listen", part: index },
      },
      { label: "Record this part", disabled: input.busy, does: { _tag: "Record", part: index } },
      { label: "Rename", does: { _tag: "RenamePart", part: index } },
    ],
    [
      { label: "Add a scene at the end", children: kinds(index, scenes) },
      { label: "Add a part after", does: { _tag: "AddPart", after: index } },
    ],
    [
      {
        label:
          scenes === 0
            ? "Delete the part"
            : `Delete the part and its ${scenes === 1 ? "scene" : `${scenes} scenes`}`,
        disabled: input.parts <= 1,
        destructive: true,
        does: { _tag: "RemovePart", part: index },
      },
    ],
  ];
}

export interface VoiceMenuInput {
  readonly line: Pick<LineState, "index" | "source" | "hasAi" | "hasRecorded">;
  // The version that plays now, if one does.
  readonly auditioning: "" | "ai" | "recorded";
  readonly busy: boolean;
}

// The same as the inspector offers for a selected sentence, with the same rules.
export function voiceMenu({ line, auditioning, busy }: VoiceMenuInput): Menu {
  const play = (source: "ai" | "recorded", label: string): MenuItem => ({
    label: auditioning === source ? "Stop playing" : label,
    does: { _tag: "Audition", line: line.index, source },
  });
  const use = (source: "ai" | "recorded", label: string): MenuItem => ({
    label,
    disabled: busy,
    does: { _tag: "UseVoice", line: line.index, source },
  });
  const groups: MenuItem[][] = [
    [{ label: `Sentence ${line.index + 1}`, type: "label" }],
    [
      ...(line.hasRecorded ? [play("recorded", "Play your recording")] : []),
      ...(line.hasAi ? [play("ai", "Play the AI draft")] : []),
    ],
    [
      ...(line.hasAi && line.source !== "ai" ? [use("ai", "Use the AI draft")] : []),
      ...(line.hasRecorded && line.source !== "recorded"
        ? [use("recorded", "Use your recording")]
        : []),
    ],
    line.hasRecorded
      ? [
          {
            label: "Delete your recording",
            disabled: busy,
            destructive: true,
            does: { _tag: "RemoveTake", line: line.index },
          },
        ]
      : [],
  ];
  return groups.filter((group) => group.length > 0);
}

export interface PictureMenuInput {
  readonly scene: SceneData;
  // What is selected on the picture, as places; none for a right-click on an empty board.
  readonly places: ReadonlyArray<string>;
  // Whether the thing right-clicked holds words that can be typed on the picture.
  readonly editable: boolean;
  readonly canPaste: boolean;
  // While moves are recorded: the sentence under the playhead, where a colour picked is a move.
  readonly keying?: Keying;
}

const WAYS = ["rise", "fade", "slide", "zoom", "wipe", "dissolve", "type", "draw"] as const;
const titled = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
const picture = (act: PictureAct, how?: string): MenuDo =>
  how === undefined ? { _tag: "Picture", act } : { _tag: "Picture", act, how };

const ORDERS: ReadonlyArray<readonly [Order, string]> = [
  ["forward", "Bring forward"],
  ["backward", "Send backward"],
  ["front", "Bring to front"],
  ["back", "Send to back"],
];

/**
 * What a right-click on the picture offers. On a thing: what the editor already does to the
 * selection by hand, by key or in the transitions panel, each acting on every selected thing that
 * can take it. On an empty whiteboard: paste and select all. Elsewhere nothing.
 */
export function pictureMenu(input: PictureMenuInput): Menu {
  const { scene, places } = input;
  const ids = places.flatMap((place) => thingAt(scene, place) ?? []);
  const canvas = scene.type === "canvas";
  if (ids.length === 0)
    return canvas
      ? [
          [
            {
              label: "Paste",
              kbds: HAND_KEYS.paste,
              disabled: !input.canPaste,
              does: picture("paste"),
            },
            {
              label: "Select all",
              kbds: HAND_KEYS.selectAll,
              disabled: thingsOf(scene).length === 0,
              does: picture("selectAll"),
            },
          ],
        ]
      : [];
  const ways = (group: "in" | "out") => {
    const known = group === "in" ? entranceOf : exitOf;
    const offered = [...WAYS, ...(group === "in" ? (["pop"] as const) : [])].filter(
      (how) => how === "pop" || ids.some((id) => entrancesFor(scene, id).includes(how)),
    );
    return offered.map((how): MenuItem => ({
      label: titled(how),
      checked: ids.every((id) => known(scene, id) === how),
      does: picture(group === "in" ? "enter" : "exit", how),
    }));
  };
  const color = canvas ? styleStripAt(scene, ids, input.keying)?.color : undefined;
  const groups: MenuItem[][] = [
    [
      {
        label:
          ids.length === 1 ? `${ids[0]} · ${kindOf(scene, ids[0]!)}` : `${ids.length} selected`,
        type: "label",
      },
    ],
    input.editable && ids.length === 1 ? [{ label: "Edit text", does: picture("edit") }] : [],
    [
      { label: "Comes in with", children: ways("in") },
      { label: "Goes out with", children: ways("out") },
    ],
    color?.takes
      ? COLORS.map((name): MenuItem => ({
          label: titled(name),
          swatch: CANVAS_COLORS[name],
          checked: (color.value ?? "ink") === name,
          does: picture("color", name),
        }))
      : [],
    canvas
      ? ORDERS.map(([order, label]): MenuItem => ({
          label,
          kbds: HAND_KEYS[order],
          disabled: reorderItems(scene, ids, order) === scene,
          does: picture(order),
        }))
      : [],
    canvas
      ? [
          { label: "Duplicate", kbds: HAND_KEYS.duplicate, does: picture("duplicate") },
          { label: "Copy", kbds: HAND_KEYS.copy, does: picture("copy") },
        ]
      : [],
    [
      {
        label: "Delete",
        kbds: HAND_KEYS.delete,
        disabled: removeThings(scene, ids) === scene,
        destructive: true,
        does: picture("delete"),
      },
    ],
  ];
  return groups.filter((group) => group.length > 0);
}
