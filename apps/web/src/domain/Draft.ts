// The script while it is being edited. The forms may leave a scene half filled in, so a draft is
// looser than the script's schema; it becomes a checked `Video` again when it is sent
// (`checkDraft`). Every helper here returns a new value: a Model is never changed in place.
import {
  Camera,
  Thumbnail,
  Video,
  VideoFormat,
  VideoStyle,
  type Scene,
} from "@sketchcast/contracts/video";
import * as Schema from "effect/Schema";

// A diagram step lists what it draws in `show`; a blocks step lists its `moves`.
const DraftStep = Schema.StructWithRest(Schema.Struct({ say: Schema.String }), [
  Schema.Record(Schema.String, Schema.Unknown),
]);
export type DraftStep = typeof DraftStep.Type;

// A scene with any fields. Read a field with `fieldOf` or narrow the whole scene with `sceneAs`.
export const SceneData = Schema.StructWithRest(
  Schema.Struct({
    type: Schema.String,
    say: Schema.optionalKey(Schema.String),
    steps: Schema.optionalKey(Schema.Array(DraftStep)),
  }),
  [Schema.Record(Schema.String, Schema.Unknown)],
);
export type SceneData = typeof SceneData.Type;

export const DraftPart = Schema.Struct({ name: Schema.String, scenes: Schema.Array(SceneData) });
export type DraftPart = typeof DraftPart.Type;

export const DraftVideo = Schema.Struct({
  title: Schema.String,
  manual: Schema.optionalKey(Schema.Boolean),
  style: Schema.optionalKey(VideoStyle),
  format: Schema.optionalKey(VideoFormat),
  targetSeconds: Schema.optionalKey(Schema.Number),
  source: Schema.optionalKey(Schema.String),
  thumbnail: Schema.optionalKey(Thumbnail),
  pronounce: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
  speed: Schema.optionalKey(Schema.Number),
  sound: Schema.optionalKey(Schema.Boolean),
  captions: Schema.optionalKey(Schema.Boolean),
  music: Schema.optionalKey(
    Schema.Struct({ file: Schema.String, volume: Schema.optionalKey(Schema.Number) }),
  ),
  camera: Schema.optionalKey(Camera),
  parts: Schema.Array(DraftPart),
});
export type DraftVideo = typeof DraftVideo.Type;

// What a click on the picture or the outline points at. `scene` counts across all parts.
export const Picked = Schema.Struct({
  scene: Schema.Number,
  edit: Schema.optionalKey(Schema.String),
  line: Schema.optionalKey(Schema.Number),
  quiet: Schema.optionalKey(Schema.Boolean),
});
export type Picked = typeof Picked.Type;

const decodeDraft = Schema.decodeUnknownSync(DraftVideo);

// A saved script as a draft. Every `Video` is a valid draft, so this never throws.
export const draftOf = (video: Video): DraftVideo => decodeDraft(video);

// A draft back to a checked script, failing with the first rule the draft breaks.
export const checkDraft = Schema.decodeUnknownEffect(Video);

// A copy of `record` with `key` set, or without `key` when `value` is `undefined`.
const withKey = <T extends object>(record: T, key: string, value: unknown): T => {
  if (value !== undefined) return { ...record, [key]: value };
  const { [key]: _dropped, ...rest } = record as Record<string, unknown>;
  return rest as T;
};

// A scene with one field set. `undefined` drops the key, as the forms clear a setting.
export const setField = (scene: SceneData, key: string, value: unknown): SceneData =>
  withKey(scene, key, value);

type DraftSetting = Exclude<keyof DraftVideo, "parts" | "title">;

// A draft with one of its optional settings set, or dropped with `undefined`.
export const setSetting = <K extends DraftSetting>(
  draft: DraftVideo,
  key: K,
  value: DraftVideo[K] | undefined,
): DraftVideo => withKey(draft, key, value);

// Where a scene is, from its index across all parts.
export const placeOf = (draft: DraftVideo, index: number) => {
  let first = 0;
  for (const [part, { scenes }] of draft.parts.entries()) {
    if (index < first + scenes.length) return { part, scene: index - first };
    first += scenes.length;
  }
  return undefined;
};

export const sceneAt = (draft: DraftVideo, index: number): SceneData | undefined => {
  const place = placeOf(draft, index);
  return place && draft.parts[place.part]?.scenes[place.scene];
};

// A draft with the scene at `index` (across all parts) replaced by what `change` returns.
// An index past the end returns the draft as it was.
export const updateSceneAt = (
  draft: DraftVideo,
  index: number,
  change: (scene: SceneData) => SceneData,
): DraftVideo => {
  const place = placeOf(draft, index);
  if (place === undefined) return draft;
  return {
    ...draft,
    parts: draft.parts.map((part, p) =>
      p === place.part
        ? {
            ...part,
            scenes: part.scenes.map((scene, s) => (s === place.scene ? change(scene) : scene)),
          }
        : part,
    ),
  };
};

export const replaceSceneAt = (draft: DraftVideo, index: number, next: SceneData): DraftVideo =>
  updateSceneAt(draft, index, () => next);

// One field of a scene, as it is: the draft does not check it.
export const fieldOf = (scene: SceneData, key: string): unknown => scene[key];

type SceneOf<T extends Scene["type"]> = Partial<Extract<Scene, { readonly type: T }>> & {
  readonly type: T;
};

// The scene read as the kind its `type` names, with every field possibly missing, or `undefined`
// when it is another kind. The draft does not check the fields; the save does.
export const sceneAs = <T extends Scene["type"]>(
  scene: SceneData,
  type: T,
): SceneOf<T> | undefined => (scene.type === type ? (scene as unknown as SceneOf<T>) : undefined);
