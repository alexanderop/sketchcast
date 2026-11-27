// What a right-click offers on a scene, a part or a voice clip, in the outline and on the timeline.
// Each item is plain data: what it says, whether it can run now, and what it does as a message.
// The component attaches the handlers.
import { SCENE_KEYS } from "./actions.logic.ts";
import { SCENE_ACTIONS, type SceneAction } from "./aiRequests.ts";
import type { SceneData } from "./domain/Draft.ts";
import type { LineState } from "./domain/State.ts";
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
  | { readonly _tag: "RemoveTake"; readonly line: number };

export interface MenuItem {
  readonly label: string;
  readonly type?: "label";
  readonly kbds?: ReadonlyArray<string>;
  readonly disabled?: boolean;
  // Deletes something: drawn in red.
  readonly destructive?: boolean;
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
