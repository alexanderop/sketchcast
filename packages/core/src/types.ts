import type { Scene, Video } from "@sketchcast/contracts/video";

export type {
  Block,
  BlocksScene,
  ClipScene,
  CodeScene,
  Cut,
  CutsScene,
  Diagram,
  DiagramScene,
  Graphic,
  Note,
  KeywordScene,
  Move,
  Part,
  Scene,
  ShotScene,
  SketchScene,
  SketchStep,
  StatementScene,
  Video,
} from "@sketchcast/contracts/video";

export interface Spoken {
  readonly say: string;
  readonly speak?: string;
}

export const scenesOf = (video: Video): ReadonlyArray<Scene> =>
  video.parts.flatMap((part) => part.scenes);
