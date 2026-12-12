// View settings remembered in this browser: the tab, panel sizes, zoom, the item bars, the guides, microphone,
// the agent's model and level, the last video, the tour, a draft's phase. The entry module reads them all once
// (`readInitialPreferences`) and passes them down as `initial*` seed props; a component that
// changes one keeps it in its Model and runs `writePreference(...)`, a silent Command.
import { Command } from "@effect/ui";
import { ChatModel, RunLevel } from "@sketchcast/contracts/state";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

export interface PreferencesShape {
  readonly read: (key: string) => Effect.Effect<Option.Option<string>>;
  // Every stored key that starts with `prefix`, without the prefix.
  readonly readPrefix: (prefix: string) => Effect.Effect<Readonly<Record<string, string>>>;
  // `null` removes the key.
  readonly write: (key: string, value: string | null) => Effect.Effect<void>;
}

// localStorage throws in a private window, with blocked site data or when full. A preference is
// a convenience, so a failure reads as "not stored" and a write that fails is dropped.
const attempt = <A>(run: () => A, fallback: A): A => {
  try {
    return run();
  } catch {
    return fallback;
  }
};

const over = (storage: () => Storage): PreferencesShape => ({
  read: Effect.fn("Preferences.read")((key: string) =>
    Effect.sync(() => Option.fromNullishOr(attempt(() => storage().getItem(key), null))),
  ),
  readPrefix: Effect.fn("Preferences.readPrefix")((prefix: string) =>
    Effect.sync(() =>
      attempt(() => {
        const found: Record<string, string> = {};
        const store = storage();
        for (let i = 0; i < store.length; i++) {
          const key = store.key(i);
          const value = key === null ? null : store.getItem(key);
          if (key?.startsWith(prefix) && value !== null) found[key.slice(prefix.length)] = value;
        }
        return found;
      }, {}),
    ),
  ),
  write: Effect.fn("Preferences.write")((key: string, value: string | null) =>
    Effect.sync(() =>
      attempt(() => {
        if (value === null) storage().removeItem(key);
        else storage().setItem(key, value);
      }, undefined),
    ),
  ),
});

// A Storage over a Map, for tests and for a browser without localStorage.
const memoryStorage = (seed: Readonly<Record<string, string>>): Storage => {
  const entries = new Map(Object.entries(seed));
  return {
    get length() {
      return entries.size;
    },
    key: (index) => [...entries.keys()][index] ?? null,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => void entries.set(key, String(value)),
    removeItem: (key) => void entries.delete(key),
    clear: () => entries.clear(),
  };
};

export class Preferences extends Context.Service<Preferences, PreferencesShape>()(
  "@sketchcast/web/services/Preferences",
) {
  static readonly layerBrowser = Layer.succeed(
    Preferences,
    Preferences.of(over(() => globalThis.localStorage)),
  );

  // Starts from `seed`. A test reads what was written with `yield* Preferences`.
  static readonly layerMemory = (seed: Readonly<Record<string, string>> = {}) =>
    Layer.sync(Preferences, () => {
      const storage = memoryStorage(seed);
      return Preferences.of(over(() => storage));
    });
}

// One remembered setting: where it is stored, how it reads, and its value when nothing is stored
// or what is stored no longer makes sense.
export interface Preference<A> {
  readonly key: string;
  readonly decode: (stored: string) => Option.Option<A>;
  readonly encode: (value: A) => string | null;
  readonly fallback: A;
}

const text = (key: string, fallback: string): Preference<string> => ({
  key,
  decode: Option.some,
  encode: (value) => value,
  fallback,
});

const oneOf = <A extends string>(
  key: string,
  schema: Schema.Codec<A, string>,
  fallback: A,
): Preference<A> => ({
  key,
  decode: Schema.decodeUnknownOption(schema),
  encode: (value) => value,
  fallback,
});

const decimal = <A extends number | null>(key: string, fallback: A): Preference<number | A> => ({
  key,
  decode: (stored) => {
    const value = Number(stored);
    return stored !== "" && Number.isFinite(value) ? Option.some(value) : Option.none();
  },
  encode: (value) => (value === null ? null : String(value)),
  fallback,
});

export const Workspace = Schema.Literals(["studio", "script", "design", "timing", "storyboard"]);
export const VideoLayout = Schema.Struct({
  workspace: Workspace,
  timelineView: Schema.Literals(["collapsed", "compact", "expanded"]),
  hideScript: Schema.Boolean,
  hideInspector: Schema.Boolean,
  zoom: Schema.Finite,
});
const layoutPrefix = "sketchcast-layout-";
const decodeLayout = Schema.decodeUnknownOption(VideoLayout);
const Tab = Schema.Literals(["edit", "transitions", "media", "chat"]);
// The guides over the picture (`Guides` in Monitor.logic.ts): none, the safe boxes, or those and a grid.
export const GuidesSetting = Schema.Literals(["off", "safe", "grid"]);

// Every key the editor stores. The names never change, so nothing a person set is lost.
export const Preference = {
  layout: (video: string) => text(layoutPrefix + video, ""),
  workspace: oneOf("sketchcast-workspace", Workspace, "studio"),
  tab: oneOf("sketchcast-tab", Tab, "edit"),
  // `null`: never resized; the panel uses its own default and limits.
  sceneListWidth: decimal("sketchcast-scene-list", null),
  inspectorWidth: decimal("sketchcast-inspector", null),
  compactHeight: decimal("sketchcast-compact-height", null),
  timingHeight: decimal("sketchcast-timing-height", null),
  timelineHeight: decimal("sketchcast-timeline", null),
  // Pixels per second in the timeline, or 0 to fit the whole video to its width.
  zoom: decimal("sketchcast-zoom", 0),
  teleprompterSize: decimal("sketchcast-size", 1),
  mic: text("sketchcast-mic", ""),
  // Whether a take films you with the camera too.
  camera: {
    key: "sketchcast-camera",
    decode: (stored) => Option.some(stored === "1"),
    encode: (on) => (on ? "1" : null),
    fallback: false,
  } satisfies Preference<boolean>,
  chatModel: oneOf("sketchcast-model", ChatModel, "opus"),
  guides: oneOf("sketchcast-guides", GuidesSetting, "off"),
  // Whether a drag on the picture snaps to edges, middles and equal gaps. On unless switched off.
  snap: {
    key: "sketchcast-snap",
    decode: (stored) => Option.some(stored !== "0"),
    encode: (on) => (on ? null : "0"),
    fallback: true,
  } satisfies Preference<boolean>,
  lastVideo: {
    key: "sketchcast-video",
    decode: Option.some,
    encode: (value) => value,
    fallback: null,
  } satisfies Preference<string | null>,
  tourSeen: {
    key: "sketchcast-tour",
    decode: (stored) => Option.some(stored === "1"),
    encode: (seen) => (seen ? "1" : null),
    fallback: false,
  } satisfies Preference<boolean>,
  // The timeline's item bars are open unless they were folded.
  itemsOpen: {
    key: "sketchcast-items",
    decode: (stored) => Option.some(stored !== "0"),
    encode: (open) => (open ? null : "0"),
    fallback: true,
  } satisfies Preference<boolean>,
  // Per video: the agent's level, and the phase of a draft the agent is writing (as text;
  // `Editor.logic.ts` has `phaseOfStored`).
  chatLevel: (video: string) => oneOf(`sketchcast-level-${video}`, RunLevel, "edit"),
  draftPhase: (video: string) => text(`sketchcast-draft-${video}`, ""),
} as const;

const LEVEL_PREFIX = "sketchcast-level-";
const DRAFT_PREFIX = "sketchcast-draft-";

// Everything the editor remembers, as the seed props of its root.
export const InitialPreferences = Schema.Struct({
  layouts: Schema.optionalKey(Schema.Record(Schema.String, VideoLayout)),
  workspace: Schema.optionalKey(Workspace),
  tab: Tab,
  sceneListWidth: Schema.NullOr(Schema.Number),
  inspectorWidth: Schema.NullOr(Schema.Number),
  compactHeight: Schema.optionalKey(Schema.NullOr(Schema.Number)),
  timingHeight: Schema.optionalKey(Schema.NullOr(Schema.Number)),
  timelineHeight: Schema.NullOr(Schema.Number),
  zoom: Schema.Number,
  teleprompterSize: Schema.Number,
  mic: Schema.String,
  camera: Schema.Boolean,
  chatModel: ChatModel,
  lastVideo: Schema.NullOr(Schema.String),
  tourSeen: Schema.Boolean,
  itemsOpen: Schema.Boolean,
  guides: GuidesSetting,
  snap: Schema.Boolean,
  // By video name. A video with nothing stored is missing.
  chatLevels: Schema.Record(Schema.String, RunLevel),
  draftPhases: Schema.Record(Schema.String, Schema.String),
});
export type InitialPreferences = typeof InitialPreferences.Type;

export const readPreference = <A>(preference: Preference<A>) =>
  Effect.gen(function* () {
    const stored = yield* (yield* Preferences).read(preference.key);
    return Option.getOrElse(Option.flatMap(stored, preference.decode), () => preference.fallback);
  });

const decodeLevel = Schema.decodeUnknownOption(RunLevel);

// Read once, in the entry module, before the root mounts.
export const readInitialPreferences: Effect.Effect<InitialPreferences, never, Preferences> =
  Effect.gen(function* () {
    const preferences = yield* Preferences;
    const layouts: Record<string, typeof VideoLayout.Type> = {};
    for (const [video, value] of Object.entries(yield* preferences.readPrefix(layoutPrefix))) {
      const layout = decodeLayout(attempt(() => JSON.parse(value), null));
      if (Option.isSome(layout) && layout.value.zoom >= 0 && layout.value.zoom <= 80)
        layouts[video] = layout.value;
    }
    const levels = yield* preferences.readPrefix(LEVEL_PREFIX);
    const chatLevels: Record<string, RunLevel> = {};
    for (const [video, stored] of Object.entries(levels)) {
      const level = decodeLevel(stored);
      if (Option.isSome(level)) chatLevels[video] = level.value;
    }
    return {
      layouts,
      workspace: yield* readPreference(Preference.workspace),
      tab: yield* readPreference(Preference.tab),
      sceneListWidth: yield* readPreference(Preference.sceneListWidth),
      inspectorWidth: yield* readPreference(Preference.inspectorWidth),
      compactHeight: yield* readPreference(Preference.compactHeight),
      timingHeight: yield* readPreference(Preference.timingHeight),
      timelineHeight: yield* readPreference(Preference.timelineHeight),
      zoom: yield* readPreference(Preference.zoom),
      teleprompterSize: yield* readPreference(Preference.teleprompterSize),
      mic: yield* readPreference(Preference.mic),
      camera: yield* readPreference(Preference.camera),
      chatModel: yield* readPreference(Preference.chatModel),
      lastVideo: yield* readPreference(Preference.lastVideo),
      tourSeen: yield* readPreference(Preference.tourSeen),
      itemsOpen: yield* readPreference(Preference.itemsOpen),
      guides: yield* readPreference(Preference.guides),
      snap: yield* readPreference(Preference.snap),
      chatLevels,
      draftPhases: yield* preferences.readPrefix(DRAFT_PREFIX),
    };
  });

// Writes one stored value, or removes it with `null`. Silent: nothing waits for it, and a write
// that fails is dropped. Every component that remembers something issues it through
// `writePreference`, which encodes the value.
export class WritePreference extends Command.Service<WritePreference>()(
  "preferences/WritePreference",
  { args: { key: Schema.String, value: Schema.NullOr(Schema.String) } },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const preferences = yield* Preferences;
      return ({ key, value }) => preferences.write(key, value);
    }),
  );
}

export const writePreference = <A>(preference: Preference<A>, value: A) =>
  WritePreference.make({ key: preference.key, value: preference.encode(value) });
