import type { Video } from "@sketchcast/contracts/video";

export type {
  ChatEvent,
  ChatModel,
  DraftStage,
  RunLevel,
  ViewCommand,
  LineState,
  Peaks,
  Program,
  ProgramClip,
  SceneState,
  TakeResult,
  UploadOutcome,
  VideoState,
  VoiceSource,
} from "@sketchcast/contracts/state";

interface Spoken {
  say: string;
}

// A scene while it is being edited. The forms change it in place and it may be half filled in, so
// it is looser than the script's schema; it becomes a checked `Video` again when it is sent.
export interface SceneData extends Partial<Spoken> {
  type: string;
  // A diagram step lists what it draws in `show`; a blocks step lists its `moves`.
  steps?: (Spoken & { show: string[]; moves?: any[] | undefined })[];
  [field: string]: any;
}

export interface DraftVideo {
  title: string;
  source?: string | undefined;
  // The forms clear a setting by assigning `undefined`; `plainOf` drops those keys again.
  thumbnail?: { text: string; kicker?: string | undefined; image?: string | undefined } | undefined;
  pronounce?: Record<string, string> | undefined;
  sound?: boolean | undefined;
  music?: { file: string; volume?: number | undefined } | undefined;
  parts: { name: string; scenes: SceneData[] }[];
}

// What a click on the picture or the outline points at.
export interface Picked {
  scene: number;
  edit?: string | undefined;
  line?: number | undefined;
  quiet?: boolean | undefined;
}

// What a value is once it has gone through JSON: keys set to `undefined` are gone.
export const plainOf = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

// A copy of a script that the forms may change in place.
export const draftOf = (video: Video): DraftVideo => JSON.parse(JSON.stringify(video));
