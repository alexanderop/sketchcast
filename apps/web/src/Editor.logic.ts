// Pure helpers of the editor's root: playback arithmetic, the outline's edits on an immutable
// draft, the notes of finished work, the keys, and what the view derives from the Model.
import type { AsyncResult } from "effect/reactivity/AsyncResult";

import { intoLength } from "@sketchcast/core/pace";

import { moveChips } from "./Place.logic.ts";
import { articleOf, markOf, notesByScene, stepsOf } from "./App.logic.ts";
import { actionsOf } from "./actions.logic.ts";
import {
  articleBrainstormRequest,
  articleRequest,
  brainstormRequest,
  draftRequest,
} from "./aiRequests.ts";
import type {
  Activity,
  DraftingModel,
  DraftPhase,
  EditorModel,
  Job,
  SavePhase,
} from "./Editor.def.ts";
import type { DraftPart, DraftVideo, SceneData } from "./domain/Draft.ts";
import type {
  Action,
  ActionId,
  AgentEdit,
  Note,
  Notice,
  PartView,
  ShownNotice,
} from "./domain/Editor.ts";
import type { LineState, Program, ScriptEdit, VideoState, VideoStyle } from "./domain/State.ts";
import type { Step } from "./domain/Steps.ts";
import { shortcutsOf } from "./keys.logic.ts";
import { clampSize, INSPECTOR, SCENE_LIST, TIMELINE, type Limits } from "./Resizer.logic.ts";

// Playback. The monitor plays at this many frames per second.
export const FPS = 30;

export const timelineKey = (model: EditorModel) =>
  model.workspace === "timing"
    ? "timingHeight"
    : model.workspace === "studio"
      ? "timelineHeight"
      : "compactHeight";
export const previewRange = (model: EditorModel) => {
  const { program, selectedScene, selectedLine, state } = model;
  const scene = program?.scenes[selectedScene];
  if (!program || !scene) return undefined;
  const line = selectedLine === null ? undefined : state?.lines[selectedLine];
  const clip = line && program.clips.find((c) => c.kind === "voice" && c.line === line.index);
  const start = clip?.start ?? line?.start ?? scene.start;
  const end = Math.min(
    program.total,
    scene.start + scene.duration,
    start + (clip?.length ?? line?.seconds ?? scene.duration),
  );
  return start >= scene.start && end > start ? { start, end } : undefined;
};

/** A time on the playhead, kept inside the video. Without a program there is only 0. */
export const clampTime = (program: Program | null, seconds: number) =>
  Math.min(program?.total ?? 0, Math.max(0, seconds));

/** The playhead `frames` frames on, snapped to a frame. */
export const stepTime = (program: Program | null, time: number, frames: number) =>
  clampTime(program, Math.round(time * FPS + frames) / FPS);

/** The scene under the playhead, or -1 before the first one. */
export const sceneIndexAt = (program: Program | null, time: number) =>
  program?.scenes.findLastIndex((scene) => time >= scene.start) ?? -1;

/** The frame where a scene is complete, so everything on it can be clicked. */
export const sceneEndTime = (program: Program | null, index: number): number | undefined => {
  const scene = program?.scenes[index];
  return scene ? clampTime(program, scene.start + scene.duration - 0.05) : undefined;
};

export const sceneStartTime = (program: Program | null, index: number): number | undefined =>
  program?.scenes[index]?.start;

/**
 * The frame a scene is worked on at when it is selected. A whiteboard or a blocks scene stops
 * just after it has come in, so what is on it from the start is there and nothing has left yet;
 * any other scene stops where it is complete.
 */
export const sceneEditTime = (
  program: Program | null,
  index: number,
  scene: SceneData | undefined,
): number | undefined => {
  const timed = program?.scenes[index];
  if (timed === undefined) return undefined;
  if (scene === undefined || !(scene.type === "canvas" || scene.type === "blocks"))
    return sceneEndTime(program, index);
  const into = typeof scene["into"] === "string" ? scene["into"] : undefined;
  // Give an opening animation time to become visible.
  const entrance = moveChips(scene).find((move) => move.step === 0 && move.paced);
  const reveal = entrance ? Math.min(1.25, entrance.after + entrance.length) : 0;
  const settled = timed.start + Math.max(intoLength(into), reveal) + 1 / FPS;
  return clampTime(program, Math.min(settled, timed.start + Math.max(0, timed.duration - 0.05)));
};

/** The scene before or after the one under the playhead, within the video. */
export const jumpTarget = (program: Program | null, time: number, by: number) => {
  const count = program?.scenes.length ?? 0;
  if (count === 0) return undefined;
  return Math.min(count - 1, Math.max(0, sceneIndexAt(program, time) + by));
};

// The outline. Scenes are numbered through the whole video; each edit returns the new draft and
// the scene that should be selected afterwards.
export interface Edited {
  readonly draft: DraftVideo;
  readonly selected: number;
}

const firstOf = (parts: ReadonlyArray<DraftPart>, part: number) =>
  parts.slice(0, part).reduce((sum, each) => sum + each.scenes.length, 0);

const totalOf = (parts: ReadonlyArray<DraftPart>) => firstOf(parts, parts.length);

/** Where a scene is: its part and its place in it. Past the end, the start of the last part. */
export const locateScene = (parts: ReadonlyArray<DraftPart>, index: number) => {
  let left = index;
  for (const [part, { scenes }] of parts.entries()) {
    if (left < scenes.length) return { part, at: left };
    left -= scenes.length;
  }
  return { part: parts.length - 1, at: 0 };
};

const withScenes = (
  draft: DraftVideo,
  part: number,
  change: (scenes: ReadonlyArray<SceneData>) => ReadonlyArray<SceneData>,
): DraftVideo => ({
  ...draft,
  parts: draft.parts.map((each, index) =>
    index === part ? { ...each, scenes: change(each.scenes) } : each,
  ),
});

const inserted = <A>(list: ReadonlyArray<A>, at: number, item: A) => [
  ...list.slice(0, at),
  item,
  ...list.slice(at),
];

const without = <A>(list: ReadonlyArray<A>, at: number) => [
  ...list.slice(0, at),
  ...list.slice(at + 1),
];

export const insertSceneIn = (
  draft: DraftVideo,
  part: number,
  at: number,
  scene: SceneData,
): Edited => {
  if (!draft.parts[part]) return { draft, selected: firstOf(draft.parts, part) + at };
  return {
    draft: withScenes(draft, part, (scenes) => inserted(scenes, at, scene)),
    selected: firstOf(draft.parts, part) + at,
  };
};

export const removeSceneIn = (draft: DraftVideo, index: number): Edited => {
  const { part, at } = locateScene(draft.parts, index);
  return {
    draft: withScenes(draft, part, (scenes) => without(scenes, at)),
    selected: Math.max(0, index - 1),
  };
};

// A diagram's node ids stay; they only have to be unique inside one scene.
export const copySceneIn = (draft: DraftVideo, index: number): Edited => {
  const { part, at } = locateScene(draft.parts, index);
  const original = draft.parts[part]?.scenes[at];
  if (!original) return { draft, selected: index };
  const { sceneId: _id, approved: _approved, ...copy } = structuredClone(original);
  return {
    draft: withScenes(draft, part, (scenes) => inserted(scenes, at + 1, copy)),
    selected: index + 1,
  };
};

// Moves a scene one place. At the edge of a part it crosses into the neighbouring part.
export const moveSceneIn = (draft: DraftVideo, index: number, by: number): Edited => {
  const { part, at } = locateScene(draft.parts, index);
  const moved = draft.parts[part]?.scenes[at];
  if (!moved) return { draft, selected: index };
  const left = without(draft.parts[part]!.scenes, at);
  const target = at + by;
  const previous = draft.parts[part - 1];
  const following = draft.parts[part + 1];
  if (target < 0 && previous) {
    const next = withScenes(
      withScenes(draft, part, () => left),
      part - 1,
      (scenes) => [...scenes, moved],
    );
    return { draft: next, selected: firstOf(next.parts, part - 1) + previous.scenes.length };
  }
  if (target > left.length && following) {
    const next = withScenes(
      withScenes(draft, part, () => left),
      part + 1,
      (scenes) => [moved, ...scenes],
    );
    return { draft: next, selected: firstOf(next.parts, part + 1) };
  }
  const place = Math.min(Math.max(target, 0), left.length);
  const next = withScenes(draft, part, () => inserted(left, place, moved));
  return { draft: next, selected: firstOf(next.parts, part) + place };
};

// Puts a scene in front of another one, anywhere in the video. Dropped at the very end, it joins
// the last part.
export const placeSceneIn = (draft: DraftVideo, from: number, before: number): Edited => {
  const total = totalOf(draft.parts);
  if (from < 0 || from >= total || from === before) return { draft, selected: from };
  const origin = locateScene(draft.parts, from);
  const moved = draft.parts[origin.part]!.scenes[origin.at]!;
  const removed = withScenes(draft, origin.part, (scenes) => without(scenes, origin.at));
  if (before >= total || before < 0) {
    const last = removed.parts.length - 1;
    const next = withScenes(removed, last, (scenes) => [...scenes, moved]);
    return { draft: next, selected: totalOf(next.parts) - 1 };
  }
  const target = locateScene(draft.parts, before);
  const at = target.part === origin.part && origin.at < target.at ? target.at - 1 : target.at;
  const next = withScenes(removed, target.part, (scenes) => inserted(scenes, at, moved));
  return { draft: next, selected: firstOf(next.parts, target.part) + at };
};

/** A new empty part after `after`, or at the end. */
export const addPartIn = (draft: DraftVideo, after: number | undefined): DraftVideo => {
  const at = after === undefined ? draft.parts.length : after + 1;
  return { ...draft, parts: inserted(draft.parts, at, { name: "New part", scenes: [] }) };
};

/** A part with a new name. An empty name keeps the old one. */
export const renamePartIn = (draft: DraftVideo, part: number, name: string): DraftVideo => ({
  ...draft,
  parts: draft.parts.map((each, index) =>
    index === part ? { ...each, name: name.trim() || each.name } : each,
  ),
});

// The part may take the selected scene, or the ones before it, with it.
export const removePartIn = (draft: DraftVideo, part: number, selected: number): Edited => {
  const next = { ...draft, parts: without(draft.parts, part) };
  return { draft: next, selected: Math.max(0, Math.min(selected, totalOf(next.parts) - 1)) };
};

/** Option-click on a line of code keeps it bright or lets it dim. */
export const toggledFocus = (scene: SceneData, line: number): SceneData => {
  const focus = new Set<number>(Array.isArray(scene.focus) ? (scene.focus as number[]) : []);
  if (!focus.delete(line)) focus.add(line);
  if (focus.size) return { ...scene, focus: [...focus].sort((x, y) => x - y) };
  const { focus: _dropped, ...rest } = scene;
  return rest as SceneData;
};

/** The scene with an uploaded file in it, or undefined when the file is not for that scene. */
export const placedUpload = (
  scene: SceneData | undefined,
  outcome: { readonly image: string; readonly said?: string | undefined },
): SceneData | undefined => {
  if (scene?.type === "shot" && outcome.image.startsWith("shots/")) {
    const { focus: _dropped, ...rest } = scene;
    return { ...rest, type: scene.type, image: outcome.image };
  }
  if (scene?.type === "clip" && outcome.image.startsWith("clips/")) {
    // Filmed footage arrives with what was said in it. That becomes the caption, ready to correct.
    const said =
      outcome.said && scene.sound ? outcome.said.split(/\s+/).slice(0, 26).join(" ") : undefined;
    return { ...scene, video: outcome.image, ...(said === undefined ? {} : { say: said }) };
  }
  return undefined;
};

// Jobs and the notes they leave.
const LABELS: { readonly [Tag in Job["_tag"]]: string } = {
  Load: "Loading",
  Voice: "Generating the AI voice. This takes about as long as the audio itself",
  Render: "Rendering the video",
  Thumbnail: "Making the thumbnail",
  Short: "Making the vertical Short",
  Discard: "Removing your recording",
  Undo: "Undoing",
  Redo: "Redoing",
  Use: "Switching to your recording",
  RemoveTake: "Deleting your recording of this sentence",
  Create: "Creating the video",
};

// The jobs that take minutes. Only they say that they are done: the quick ones show their result.
const SLOW: { readonly [Tag in Job["_tag"]]: boolean } = {
  Load: false,
  Voice: true,
  Render: true,
  Thumbnail: true,
  Short: true,
  Discard: false,
  Undo: false,
  Redo: false,
  Use: false,
  RemoveTake: false,
  Create: false,
};

const FAILED: { readonly [Tag in Job["_tag"]]: string } = {
  Load: "Could not open the video",
  Voice: "The AI voice failed",
  Render: "The render failed",
  Thumbnail: "The thumbnail failed",
  Short: "The Short failed",
  Discard: "Could not remove your recording",
  Undo: "Could not undo",
  Redo: "Could not redo",
  Use: "Could not switch the voice",
  RemoveTake: "Could not delete your recording",
  Create: "Could not create the video",
};

export type Outcome =
  | { readonly _tag: "Done"; readonly file?: string | undefined }
  | { readonly _tag: "Failed"; readonly message: string };

const done = (title: string, description?: string): Notice =>
  description
    ? { tone: "done", title, description, inTab: true }
    : { tone: "done", title, inTab: true };

/** The note for a job that ended, or nothing for a quick job that worked. */
export const noticeOf = (job: Job, outcome: Outcome): Notice | undefined => {
  if (outcome._tag === "Failed")
    return {
      tone: "failed",
      title: FAILED[job._tag],
      description: outcome.message,
      inTab: SLOW[job._tag],
    };
  switch (job._tag) {
    case "Undo":
      return { tone: "done", title: "Change undone", inTab: false };
    case "Redo":
      return { tone: "done", title: "Change restored", inTab: false };
    case "Voice":
      return done("The AI voice is ready");
    // An export says so itself once the file is downloaded.
    case "Render":
      return job.thenExport ? undefined : { ...done("The render is ready"), action: "ShowRender" };
    case "Thumbnail":
      return done("The thumbnail is ready", outcome.file);
    case "Short":
      return done(
        job.part ? `The Short of part ${job.part} is ready` : "The Short is ready",
        outcome.file,
      );
    default:
      return undefined;
  }
};

/** The note for a video saved to your downloads. */
export const exportedNotice = (title: string, path: string): Notice => ({
  tone: "done",
  title: "Exported",
  description: path
    ? `${title}.mp4 is in your downloads and at ${path}`
    : `${title}.mp4 is in your downloads`,
  inTab: false,
});

export const failedNotice = (title: string, description: string): Notice => ({
  tone: "failed",
  title,
  description,
  inTab: false,
});

// Notes on screen: newest last, three at most, each with an id of its own.
const MAX_NOTICES = 3;

export const addedNotice = (
  notices: ReadonlyArray<ShownNotice>,
  id: number,
  notice: Notice,
): ReadonlyArray<ShownNotice> => [...notices, { id, notice }].slice(-MAX_NOTICES);

/** What the header says while a job runs, or nothing. */
export const busyLabel = (activity: Activity): string => {
  if (activity._tag === "Idle") return "";
  const { job } = activity;
  return job._tag === "Use" && job.source === "ai" ? "Switching to the AI draft" : LABELS[job._tag];
};

/** The seconds the running job has taken, for the header. */
export const waitedOf = (activity: Activity) => (activity._tag === "Idle" ? 0 : activity.waited);

/** What the header says about the draft. */
export const savedLabel = (model: {
  readonly problems: ReadonlyArray<string>;
  readonly saving: SavePhase;
}): string =>
  model.problems.length
    ? "not saved: fix the marked fields"
    : model.saving._tag === "Saved"
      ? "saved"
      : "saving…";

// These jobs read the script from disk, so the draft is saved before they start.
export const needsSave = (job: Job) =>
  job._tag === "Render" || job._tag === "Thumbnail" || job._tag === "Short";

// These jobs change the voice of one sentence and leave your edits in the draft alone.
export const keepsDraft = (job: Job) => job._tag === "Use" || job._tag === "RemoveTake";

// The agent's requests and the phase of a draft.
type MakingStage = NonNullable<DraftingModel["stage"]>["stage"];
type ShownStage = "story" | MakingStage;

export const STAGES: ReadonlyArray<{ readonly value: ShownStage; readonly label: string }> = [
  { value: "story", label: "Story" },
  { value: "draft", label: "Draft" },
  { value: "sources", label: "Sources" },
  { value: "voice", label: "Voice" },
];

// How a phase is kept in the browser. A waiting draft was stored as "1" before there were
// brainstorms, so that value still means waiting.
export const storedPhase = (phase: DraftPhase): string | undefined =>
  phase._tag === "None"
    ? undefined
    : phase._tag === "Waiting"
      ? "1"
      : JSON.stringify({ _tag: phase._tag, style: phase.style, answered: phase.answered });

const NONE: DraftPhase = { _tag: "None" };

export const phaseOfStored = (stored: string | null | undefined): DraftPhase => {
  if (stored === "1") return { _tag: "Waiting" };
  try {
    const value: unknown = JSON.parse(stored || "null");
    if (typeof value !== "object" || value === null) return NONE;
    const { _tag, style, answered } = value as Record<string, unknown>;
    return _tag === "Brainstorm" &&
      (style === "explainer" || style === "tutorial" || style === "report")
      ? { _tag, style, answered: answered === true }
      : NONE;
  } catch {
    return NONE;
  }
};

/** The brainstorm may become a draft once the agent has answered and is not working. */
export const canDraftFromBrief = (drafting: DraftingModel) =>
  drafting.phase._tag === "Brainstorm" && drafting.phase.answered && !drafting.agentWorking;

/** The step the stage bar marks, if a video is being made. */
export const activeStage = (drafting: DraftingModel): ShownStage | undefined =>
  drafting.phase._tag === "Brainstorm" ? "story" : drafting.stage?.stage;

/** The video picked as context for the next one, if one is picked. */
export const pickedReference = (drafting: DraftingModel) =>
  drafting.references.find((video) => video.id === drafting.reference);

// A link adds the article and the owner’s note to the brief.
export const requestOfIdea = (idea: string, style: VideoStyle) => {
  const article = articleOf(idea);
  return article ? articleRequest(article.url, article.note, style) : draftRequest(idea, style);
};

export const brainstormOfIdea = (idea: string, style: VideoStyle) => {
  const article = articleOf(idea);
  return article
    ? articleBrainstormRequest(article.url, article.note, style)
    : brainstormRequest(idea, style);
};

// The keys. A row of `HtmlSubscription.shortcuts` for each key of each action that may run now.
export interface KeyRow {
  readonly id: ActionId;
  readonly key: string;
  readonly mod: boolean;
  readonly alt: boolean;
  // `undefined` for a character such as "?", which some layouts type with Shift.
  readonly shift: boolean | undefined;
  // The key also works while a field, a select included, has the focus.
  readonly whileTyping: boolean;
}

/** The rows for one action's keys, written as the editor writes them: `["shift", "meta", "z"]`. */
export const keyRowsOf = (
  id: ActionId,
  kbds: ReadonlyArray<string>,
  whileTyping: boolean,
): ReadonlyArray<KeyRow> => shortcutsOf(kbds).map((combo) => ({ id, ...combo, whileTyping }));

/** Every row to bind on the document: the enabled actions that have keys, but not a scene's own. */
export const keyRows = (actions: ReadonlyArray<Action>): ReadonlyArray<KeyRow> =>
  actions.flatMap((action) =>
    action.kbds === undefined || action.disabled || action.onScene
      ? []
      : keyRowsOf(action.id, action.kbds, !!action.inFields),
  );

// The list of videos, from the `ListVideos` query's result.
export const namesOf = (result: AsyncResult<ReadonlyArray<string>, unknown>) =>
  result._tag === "Success" ? result.value : [];

/**
 * The video picker's options: each video by its title, or by its folder's name while it has none.
 * The open video's own title is the freshest, so it wins over the library's.
 */
export const pickerOptionsOf = (
  names: ReadonlyArray<string>,
  summaries: ReadonlyArray<{ readonly name: string; readonly title: string }>,
  open?: { readonly name: string; readonly title: string },
): ReadonlyArray<{ readonly name: string; readonly label: string }> => {
  const titles = new Map(summaries.map((summary) => [summary.name, summary.title.trim()]));
  if (open !== undefined) titles.set(open.name, open.title.trim());
  return names.map((name) => ({ name, label: titles.get(name) || name }));
};

// The list could not be loaded: the server is not there, or not there yet.
export const isUnreachable = (result: AsyncResult<unknown, unknown>) => result._tag === "Failure";

// The server answered, and there is no video yet.
export const isEmptyLibrary = (result: AsyncResult<ReadonlyArray<string>, unknown>) =>
  result._tag === "Success" && result.value.length === 0;

// What the view derives from the Model.

export const hasVideo = (model: EditorModel) => model.state !== null && model.draft !== null;

export const isBusy = (model: EditorModel) => model.activity._tag !== "Idle";

export const scenesOf = (draft: DraftVideo | null): ReadonlyArray<SceneData> =>
  draft?.parts.flatMap((part) => part.scenes) ?? [];

export const selectedSceneOf = (model: EditorModel): SceneData | undefined =>
  scenesOf(model.draft)[model.selectedScene];

/** Each part with its scenes and the voice of its sentences. */
export const partViews = (
  parts: ReadonlyArray<DraftPart>,
  lines: ReadonlyArray<LineState>,
): ReadonlyArray<PartView> =>
  parts.map((part, index) => {
    const own = lines.filter((line) => line.part === index);
    return {
      index,
      name: part.name,
      first: firstOf(parts, index),
      scenes: part.scenes,
      lines: own,
      recorded: own.filter((line) => line.source === "recorded").length,
      seconds: own.reduce((sum, line) => sum + line.seconds, 0),
    };
  });

export const partsOf = (model: EditorModel): ReadonlyArray<PartView> =>
  partViews(model.draft?.parts ?? [], model.state?.lines ?? []);

/** What the check and the critic say, on the scene each one is about. */
export const notesOf = (
  model: EditorModel,
): { readonly scenes: ReadonlyArray<ReadonlyArray<Note>>; readonly video: ReadonlyArray<Note> } =>
  notesByScene(model.problems, model.state?.advice ?? [], scenesOf(model.draft).length);

/** How many scenes have a note, and the mark of the worst one. */
export const toFixOf = (model: EditorModel) => {
  const { scenes } = notesOf(model);
  return {
    count: scenes.filter((each) => each.length).length,
    kind: markOf(scenes.flat())?.kind,
  };
};

/** The mark of the selected scene: "Fix problems" waits for it. */
export const sceneMarkOf = (model: EditorModel) =>
  markOf(notesOf(model).scenes[model.selectedScene] ?? []);

/** The first part that still has a sentence without a recording. */
export const nextToRecord = (parts: ReadonlyArray<PartView>) =>
  parts.find((part) => part.recorded < part.lines.length)?.index ?? 0;

export const nextPartOf = (model: EditorModel) => nextToRecord(partsOf(model));

export const stepsOfModel = (model: EditorModel): ReadonlyArray<Step> =>
  stepsOf({
    manual: model.draft?.manual === true,
    lines: model.state?.lines ?? [],
    rendered: model.state?.rendered ?? 0,
    stale: model.state?.stale ?? false,
    problems: model.problems.length + (model.state?.lines.length === 0 ? 1 : 0),
    nextPart: nextPartOf(model),
  });

export const actionsOfModel = (model: EditorModel): ReadonlyArray<Action> => {
  const scene = selectedSceneOf(model);
  return actionsOf({
    hasVideo: hasVideo(model),
    busy: isBusy(model),
    agentWorking: model.drafting.agentWorking,
    canUndo: !!model.state?.history.undo,
    canRedo: !!model.state?.history.redo,
    toFix: toFixOf(model).count,
    tab: model.tab,
    tall: tallOf(model),
    oneShape: model.draft?.format !== undefined,
    steps: model.state ? stepsOfModel(model) : [],
    scene: scene ? { index: model.selectedScene, total: scenesOf(model.draft).length } : undefined,
  });
};

/** The picture shows the Short: always for a video made only as one, never for a full-only one. */
export const tallOf = (model: EditorModel) =>
  model.draft?.format === undefined ? model.tallView : model.draft.format === "short";

/** The sentence whose voice the inspector shows. */
export const chosenLineOf = (model: EditorModel): LineState | undefined =>
  model.selectedLine === null ? undefined : model.state?.lines[model.selectedLine];

export const renderedOpenOf = (model: EditorModel) => model.showRendered && !!model.state?.rendered;

export const renderIsFresh = (state: VideoState | null) => !!state?.rendered && !state.stale;

/** The part that `Listen` plays now, or -1. */
export const playingPartOf = (model: EditorModel) =>
  model.audition._tag === "Part" ? model.audition.part : -1;

/** The version of the selected sentence that plays now, or "". */
export const auditioningOf = (model: EditorModel) =>
  model.audition._tag === "Take" ? model.audition.source : "";

/** A dialog, the teleprompter, or a brainstorm or a draft that waits: the tour stays away. */
export const needsAttention = (model: EditorModel) =>
  model.recording !== null ||
  model.drafting.creating ||
  renderedOpenOf(model) ||
  model.paletteOpen ||
  model.drafting.phase._tag !== "None";

/** No key works while the teleprompter, the New video dialog, the rendered video or the tour is open. */
export const keysActive = (model: EditorModel) =>
  model.recording === null && !model.drafting.creating && !renderedOpenOf(model) && !model.touring;

/** Changes whenever a voice file of the open video may have changed. */
export const voiceSignature = (state: VideoState) =>
  `${state.name}:${state.lines
    .map((line) => `${line.source}${line.seconds}${line.hasAi}${line.hasRecorded}`)
    .join()}`;

/** A panel size as it starts: the stored one within its limits, or the panel's own. */
export const sizeOf = (stored: number | null, limits: Limits) =>
  stored === null ? limits.initial : clampSize(limits, stored);

export const PANEL_LIMITS = { sceneList: SCENE_LIST, inspector: INSPECTOR, timeline: TIMELINE };

/**
 * What of a change the picture can show: the first scene it touched, and the things on it that
 * changed there. A change to the whole video only, like its title, shows nothing.
 */
export const agentEditOf = (edits: ReadonlyArray<ScriptEdit>): AgentEdit | null => {
  const scene = edits.find((edit) => edit.scene !== undefined)?.scene;
  if (scene === undefined) return null;
  const marks = edits.flatMap((edit) =>
    edit.scene === scene && edit.mark !== undefined ? [edit.mark] : [],
  );
  return { scene, marks: [...new Set(marks)] };
};
