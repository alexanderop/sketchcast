// What a fact means for the editor, as functions from one step of `update` to the next. The
// slices in `Editor.<area>.ts` call these, so one fact does everything it means in one update:
// a finished job adopts its state, which may open a video, which reads that video's draft phase.
import { HtmlCommand } from "@effect/ui/html";
import { Component, Command, Router, UiStruct } from "@effect/ui";

import { namesOfIdea, nextToFix, videoToOpen } from "./App.logic.ts";
import {
  SCENE_ACTIONS,
  draftFromBriefRequest,
  firstVersionRequest,
  otherAngleRequest,
  reviewRequest,
  referenceNote,
  formatNote,
} from "./aiRequests.ts";
import {
  CheckVersion,
  DownloadRender,
  FindReferences,
  FocusPartName,
  FocusRegion,
  LoadChange,
  PlayClip,
  ReadPeaks,
  RunJob,
  SaveScript,
  UploadMedia,
} from "./Editor.commands.ts";
import {
  Activity,
  Audition,
  DraftPhase,
  type DraftingModel,
  type EditorModel,
  QuickInput,
  type EditorStep,
  Job,
  type JobResult,
  SavePhase,
  type Tab,
  type UploadUse,
} from "./Editor.def.ts";
import {
  addPartIn,
  addedNotice,
  agentEditOf,
  brainstormOfIdea,
  canDraftFromBrief,
  clampTime,
  copySceneIn,
  exportedNotice,
  failedNotice,
  insertSceneIn,
  jumpTarget,
  keepsDraft,
  moveSceneIn,
  needsSave,
  nextPartOf,
  noticeOf,
  notesOf,
  partsOf,
  phaseOfStored,
  placeSceneIn,
  placedUpload,
  removePartIn,
  removeSceneIn,
  renamePartIn,
  renderIsFresh,
  previewRange,
  pickedReference,
  requestOfIdea,
  sceneEditTime,
  sceneIndexAt,
  sceneStartTime,
  scenesOf,
  selectedSceneOf,
  stepTime,
  storedPhase,
  type Edited,
} from "./Editor.logic.ts";

import {
  draftOf,
  replaceSceneAt,
  setSetting,
  type DraftVideo,
  type SceneData,
} from "./domain/Draft.ts";
import type { ActionId, MenuDo, Notice, VoiceVersion } from "./domain/Editor.ts";
import type {
  DraftStage,
  Program,
  RunLevel,
  UploadOutcome,
  VideoState,
  ViewCommand,
} from "./domain/State.ts";
import type { StepId } from "./domain/Steps.ts";
import { firstSeenAt, timingOf } from "./Layers.logic.ts";
import type { PaletteRun } from "./Palette.logic.ts";
import { RefreshVideos } from "./queries/ListVideos.ts";
import { AppRoute } from "./routes.ts";
import { KINDS } from "./scenes.ts";
import { Preference, WritePreference, writePreference } from "./services/Preferences.ts";

type S = EditorStep;

const hasDraft = (model: EditorModel) => model.state !== null && model.draft !== null;
const nameOf = (model: EditorModel) => model.state?.name ?? "";

// The frame a scene is worked on at (`sceneEditTime`), or the playhead before there is a picture;
// a scene with nothing to see yet, like a terminal before its first row, at the first that shows.
const editTimeOf = (s: S, index: number, time: number) => {
  const [program, scenes] = [s.model.program, scenesOf(s.model.draft)];
  const at = sceneEditTime(program, index, scenes[index]) ?? time;
  const seen = scenes[index] && firstSeenAt(scenes[index], timingOf(program, scenes, index), at);
  return seen ?? at;
};
// A note about one scene goes once another scene is selected.
const keepNotices = (s: S, scene: number): S =>
  s.evolve({ notices: (all) => all.filter(({ notice }) => (notice.scene ?? scene) === scene) });

// Remembered in this browser, like the panel sizes.
export const withTab = (s: S, tab: Tab): S => {
  const shown = tab === "chat" ? s.evolve({ hideInspector: false, focusMode: false }) : s;
  return shown.model.tab === tab
    ? shown
    : shown.evolve({ tab }).run(writePreference(Preference.tab, tab));
};

export const notify = (s: S, notice: Notice | undefined): S =>
  notice === undefined
    ? s
    : s.evolve({
        notices: (notices) => addedNotice(notices, s.model.nextNotice, notice),
        nextNotice: (id) => id + 1,
      });

// Saving. An edit waits for the pause (the `pause` Subscription) so typing is one save; scenes
// or parts that were added, moved or removed save at once. A new save stops the one going.
const runSave = (s: S): S => {
  const { state, draft } = s.model;
  if (state === null || draft === null) return s;
  return s.run(Command.interrupt(SaveScript), SaveScript.make({ name: state.name, draft }));
};

const edited = (s: S): S =>
  hasDraft(s.model)
    ? s
        .evolve({ saving: SavePhase.Changed(), edits: (edits) => edits + 1 })
        .run(Command.interrupt(SaveScript))
    : s;

const rearranged = (s: S): S =>
  hasDraft(s.model) ? runSave(s.evolve({ saving: SavePhase.Saving() })) : s;

export const waitedLongEnough = (s: S): S =>
  s.model.saving._tag === "Changed" ? runSave(s.evolve({ saving: SavePhase.Saving() })) : s;

/** The draft as a form or the monitor changed it, saved after the pause. */
export const changedDraft = (s: S, draft: DraftVideo): S => {
  if (!s.model.draft) return s;
  const original = scenesOf(s.model.draft);
  const updated = scenesOf(draft);
  const index = updated.findIndex((scene, i) => scene !== original[i]);
  const before = original[index];
  const after = updated[index];
  const undoHint =
    index < 0
      ? "video settings"
      : before?.say !== after?.say ||
          before?.steps?.map((step) => step.say).join("\n") !==
            after?.steps?.map((step) => step.say).join("\n")
        ? "narration edit"
        : "edit to scene " + String(index + 1);
  return edited(s.evolve({ draft, undoHint }));
};

const rearrangedDraft = (s: S, edit: (draft: DraftVideo) => Edited): S => {
  if (s.model.draft === null) return s;
  const { draft, selected } = edit(s.model.draft);
  return rearranged(
    s.evolve({
      draft,
      undoHint: "script change",
      selectedScene: selected,
      selectedLine: null,
      preview: "off",
    }),
  );
};

// The job that waited for the save starts now, whatever the save answered. An undo that waited
// for an edit that could not be saved drops that edit instead.
const startQueued = (s: S): S => {
  const { activity } = s.model;
  if (
    activity._tag === "Queued" &&
    activity.job._tag === "Undo" &&
    s.model.saving._tag === "Unsaved"
  )
    return dropEdits(s.evolve({ activity: Activity.Idle() }));
  return activity._tag === "Queued"
    ? s
        .evolve({ activity: Activity.Running({ job: activity.job, waited: activity.waited }) })
        .run(RunJob.make({ name: nameOf(s.model), job: activity.job }))
    : s;
};

export const savedScript = (s: S, problems: ReadonlyArray<string>, state: VideoState): S => {
  if (s.model.saving._tag !== "Saving") return s;
  const ok = problems.length === 0;
  const saved = s.evolve({ saving: ok ? SavePhase.Saved() : SavePhase.Unsaved(), problems });
  return startQueued(ok ? showState(saved, state, false) : saved);
};

export const failedSave = (s: S, message: string): S =>
  s.model.saving._tag === "Saving"
    ? startQueued(
        notify(
          s.evolve({ saving: SavePhase.Unsaved() }),
          failedNotice("Could not save the script", message),
        ),
      )
    : s;

// A video opens: what was going for the one before is for a state no longer shown. Its draft's
// phase is read from what this browser remembers for it.
const openedVideo = (s: S, name: string): S =>
  s
    .evolve({
      checking: false,
      ...(s.model.layouts[name] ??
        (s.model.lastVideo === name
          ? {}
          : {
              workspace: "studio" as const,
              hideInspector: true,
              hideScript: false,
              timelineView: "compact" as const,
              zoom: 0,
            })),
      lastVideo: name,
      // The picture of the video before is not this one's: the playhead waits for this one's.
      openingFrame: false,
      quickPrompt: null,
      focusMode: false,
      program: null,
      preview: "off",
      drafting: UiStruct.evolve({ phase: phaseOfStored(s.model.draftPhases[name]) }),
    })
    .run(
      Command.interrupt(CheckVersion),
      Command.interrupt(LoadChange),
      writePreference(Preference.lastVideo, name),
    );

// The scene an address names in this video, from 0, when it is an address of this video.
const sceneOfRoute = (route: AppRoute, name: string): number | undefined =>
  route._tag === "Video" && route.params.name === name ? route.search.scene - 1 : undefined;

/**
 * The address changed. One that names another video opens it; one that names another scene of
 * the open video selects it. The editor's own writes come back here too and change nothing.
 */
export const changedRoute = (s: S, route: AppRoute): S => {
  // Arriving at the library remembers the video that stays loaded behind it.
  if (route._tag !== "Video") return s.evolve({ route, left: s.model.state?.name ?? null });
  const held = s.evolve({ route, left: null });
  const open = held.model.state?.name;
  if (route.params.name !== open) return request(held, Job.Load({ name: route.params.name }));
  const count = scenesOf(held.model.draft).length;
  const index = Math.max(0, Math.min(route.search.scene - 1, count - 1));
  return index === held.model.selectedScene ? held : selectScene(held, index);
};

/** A card of the library: its video becomes the address, and the address opens it. */
export const openedFromLibrary = (s: S, name: string): S =>
  s.run(
    Router.push(AppRoute, AppRoute.Video({ params: { name }, search: { scene: 1 } })).pipe(
      Command.asNoop,
    ),
  );

/** Back to the library. The video stays loaded, so returning to it is instant. */
export const wentToLibrary = (s: S): S =>
  s.run(Router.push(AppRoute, AppRoute.Home()).pipe(Command.asNoop));

/**
 * Writes where the editor is into the address. Another video is a new entry, so Back returns to
 * the one before; another scene replaces the entry, so Back does not walk through every click.
 */
export const movedPlace = (s: S): S => {
  const { state, selectedScene, route, left } = s.model;
  if (state === null) return s;
  // In the library nothing is written, until another video opens: a new one, or one a job made.
  if (route._tag !== "Video" && state.name === left) return s;
  const same = route._tag === "Video" && route.params.name === state.name;
  if (same && route.search.scene === selectedScene + 1) return s;
  const here = AppRoute.Video({
    params: { name: state.name },
    search: { scene: selectedScene + 1 },
  });
  // A scene rewrites its entry. Another video, from the library too, is a new one.
  const write = same ? Router.replace : Router.push;
  return s.run(write(AppRoute, here).pipe(Command.asNoop));
};

/** Shows a state. With `replaceDraft`, the draft becomes the script in it. */
const showState = (s: S, state: VideoState, replaceDraft: boolean): S => {
  const before = s.model.state?.name;
  const count = state.video.parts.reduce((sum, part) => sum + part.scenes.length, 0);
  // A video that opens starts on the scene its address names.
  const wanted =
    before === state.name
      ? s.model.selectedScene
      : (sceneOfRoute(s.model.route, state.name) ?? s.model.selectedScene);
  const selectedScene = Math.max(0, Math.min(wanted, count - 1));
  const shown = replaceDraft
    ? s.evolve({ state, draft: draftOf(state.video), selectedScene })
    : s.evolve({ state, selectedScene });
  return before === state.name ? shown : openedVideo(shown, state.name);
};

/**
 * A new state from elsewhere: the chat, the teleprompter, a change on disk, a job. The draft
 * follows it unless `keepDraft` and there are edits to keep; then a save still waiting or going
 * is for a draft that no longer exists.
 */
export const adopt = (s: S, state: VideoState, keepDraft: boolean): S => {
  if (keepDraft && hasDraft(s.model)) return showState(s, state, false);
  const cleared = s
    .evolve({ saving: SavePhase.Saved(), problems: [], undoHint: "" })
    .run(Command.interrupt(SaveScript));
  return startQueued(showState(cleared, state, true));
};

// Slow jobs, one at a time. A job that reads the script from disk waits for a save first.
const start = (s: S, job: Job): S =>
  !needsSave(job) || !hasDraft(s.model)
    ? s
        .evolve({ activity: Activity.Running({ job, waited: 0 }) })
        .run(RunJob.make({ name: nameOf(s.model), job }))
    : runSave(
        s.evolve({ saving: SavePhase.Saving(), activity: Activity.Queued({ job, waited: 0 }) }),
      );

export const request = (s: S, job: Job): S =>
  s.model.activity._tag === "Idle" ? start(s, job) : s;

// The draft goes back to what is on disk. The undo of an edit that was never saved.
const dropEdits = (s: S): S => (s.model.state === null ? s : adopt(s, s.model.state, false));

/**
 * Undo goes back one saved step. An edit still waiting is saved first, so it is the step undone;
 * an edit that cannot be saved is dropped from the draft and the saved steps are left alone.
 */
export const undo = (s: S): S => {
  if (s.model.activity._tag !== "Idle") return s;
  switch (s.model.saving._tag) {
    case "Saved":
      return start(s, Job.Undo());
    case "Unsaved":
      return dropEdits(s);
    default:
      return hasDraft(s.model)
        ? runSave(
            s.evolve({
              saving: SavePhase.Saving(),
              activity: Activity.Queued({ job: Job.Undo(), waited: 0 }),
            }),
          )
        : s;
  }
};

// An edit not saved yet starts a new branch: once saved there is nothing left to redo.
export const redo = (s: S): S => (s.model.saving._tag === "Saved" ? request(s, Job.Redo()) : s);

export const tickedJob = (s: S): S => {
  const { activity } = s.model;
  return activity._tag === "Idle"
    ? s
    : s.evolve({
        activity:
          activity._tag === "Queued"
            ? Activity.Queued({ job: activity.job, waited: activity.waited + 1 })
            : Activity.Running({ job: activity.job, waited: activity.waited + 1 }),
      });
};

/** Saves the finished video to your downloads. */
const download = (s: S): S => {
  const { state } = s.model;
  return state === null
    ? s
    : s.run(
        DownloadRender.make({
          name: state.name,
          rendered: state.rendered,
          title: state.video.title,
          path: state.file?.path ?? "",
        }),
      );
};

export const finishedJob = (s: S, result: JobResult): S => {
  const { activity } = s.model;
  if (activity._tag !== "Running") return s;
  const { job } = activity;
  let next = s.evolve({ activity: Activity.Idle() });
  if (job._tag === "Render" && result.warnings) next = next.evolve({ warnings: result.warnings });
  if (job._tag === "Thumbnail" && result.file !== undefined)
    next = next.evolve({ thumbnail: result.file });
  if (job._tag === "Short" && result.file !== undefined) next = next.evolve({ short: result.file });
  // The chat is on screen only while a video is open.
  const chatShown = hasDraft(s.model);
  if (result.state) next = adopt(next, result.state, keepsDraft(job));
  if (job._tag === "Render" && job.thenExport) next = download(next);
  if (job._tag === "Create") next = createdVideo(next, job.idea, chatShown);
  return notify(next, noticeOf(job, { _tag: "Done", file: result.file }));
};

export const failedJob = (s: S, message: string): S => {
  const { activity } = s.model;
  return activity._tag === "Running"
    ? notify(
        s.evolve({ activity: Activity.Idle() }),
        noticeOf(activity.job, { _tag: "Failed", message }),
      )
    : s;
};

/** Saves the finished video. Renders first when the render is out of date. */
export const exportVideo = (s: S): S => {
  if (s.model.activity._tag !== "Idle") return s;
  return renderIsFresh(s.model.state) ? download(s) : start(s, Job.Render({ thenExport: true }));
};

export const exported = (s: S, title: string, path: string): S =>
  notify(s, exportedNotice(title, path));

// Adding a file: the music, or the selected scene when the file fits it.
export const pickedFile = (s: S, file: File, use: UploadUse): S =>
  hasDraft(s.model)
    ? s
        .evolve({ uploads: (uploads) => uploads + 1 })
        .run(UploadMedia.make({ name: nameOf(s.model), file, use }))
    : s;

const uploadEnded = (s: S): S => s.evolve({ uploads: (uploads) => Math.max(0, uploads - 1) });

export const uploaded = (s: S, use: UploadUse, outcome: UploadOutcome): S => {
  const counted = uploadEnded(s);
  if (!hasDraft(counted.model)) return counted;
  const shown = showState(counted, outcome.state, false);
  // A file added in the media panel only joins the video's files; a click there puts it in a scene.
  if (use === "library") return shown;
  const draft = shown.model.draft!;
  if (use === "music")
    return rearranged(shown.evolve({ draft: setSetting(draft, "music", { file: outcome.image }) }));
  const scene = placedUpload(selectedSceneOf(shown.model), outcome);
  return scene === undefined
    ? shown
    : rearranged(shown.evolve({ draft: replaceSceneAt(draft, shown.model.selectedScene, scene) }));
};

export const failedUpload = (s: S, message: string): S =>
  notify(uploadEnded(s), failedNotice("Could not add the file", message));

export const rejectedFile = (s: S, reason: string): S =>
  notify(s, failedNotice("Could not add the file", reason));

// In step with the server. A change on disk is not picked up while you are mid-edit, a job runs
// or the agent works; before the server answered at all, the list of videos is asked for again.
export const tickedPoll = (s: S, unreachable: boolean): S => {
  const { state, saving, activity, drafting, checking } = s.model;
  if (state === null && unreachable) return s.run(RefreshVideos.make());
  if (
    state === null ||
    saving._tag !== "Saved" ||
    activity._tag !== "Idle" ||
    drafting.agentWorking ||
    checking
  )
    return s;
  return s.evolve({ checking: true }).run(CheckVersion.make({ name: state.name }));
};

export const foundVersion = (s: S, name: string, version: number): S =>
  name !== s.model.state?.name || version === s.model.state.version
    ? s.evolve({ checking: false })
    : s.run(LoadChange.make({ name }));

export const loadedChange = (s: S, state: VideoState): S => {
  const settled = s.evolve({ checking: false });
  return state.name === s.model.state?.name ? showAgentEdit(adopt(settled, state, false)) : settled;
};

/** The video as the chat left it, with the agent's last change outlined. */
export const updatedFromChat = (s: S, state: VideoState): S =>
  showAgentEdit(adopt(s, state, false));

/**
 * The agent's change is in the draft now: the editor goes to its scene, and the picture outlines
 * what changed there. It never takes you away from the chat.
 */
const showAgentEdit = (s: S): S => {
  const edit = s.model.agentEdit;
  const count = scenesOf(s.model.draft).length;
  if (edit === null || count === 0) return s;
  const index = Math.min(edit.scene, count - 1);
  return s.evolve({
    agentEdit: null,
    flash: (flash) => ({ id: (flash?.id ?? 0) + 1, scene: index, marks: edit.marks }),
    selectedScene: index,
    selectedLine: null,
    picked: null,
    time: (time) => editTimeOf(s, index, time),
  });
};

/**
 * The script on disk changed. A change of the agent's is loaded at once and outlined on the
 * picture, unless you are in the middle of an edit: then it waits for the chat to end. Your own
 * changes are never outlined.
 */
const editedOnDisk = (s: S, view: Extract<ViewCommand, { type: "edited" }>): S => {
  if (view.by !== "claude" || s.model.state === null) return s;
  const edit = agentEditOf(view.edits);
  if (edit === null) return s;
  const waiting = s.evolve({ agentEdit: edit });
  return s.model.saving._tag === "Saved"
    ? waiting.evolve({ checking: true }).run(LoadChange.make({ name: s.model.state.name }))
    : waiting;
};

/** The first video opens as soon as the list arrives: the one open last time, if it still exists. */
export const listedVideos = (s: S, names: ReadonlyArray<string>): S => {
  // The plain address is the library: a video opens only when the address names one.
  if (s.model.route._tag !== "Video") return s;
  if (s.model.state !== null || s.model.activity._tag !== "Idle") return s;
  const first = videoToOpen(names, s.model.lastVideo);
  return first === undefined ? s : request(s, Job.Load({ name: first }));
};

export const changedVoice = (s: S): S =>
  s.model.state === null ? s : s.run(ReadPeaks.make({ name: s.model.state.name }));

export const readPeaks = (s: S, name: string, peaks: EditorModel["peaks"]): S =>
  name === s.model.state?.name ? s.evolve({ peaks }) : s;

/** What the agent asks this editor to show. It never takes you away from the chat. */
export const viewed = (s: S, view: ViewCommand): S => {
  if (view.type === "stage") return reportedStage(s, view.stage, view.note);
  if (view.type === "edited") return editedOnDisk(s, view);
  const count = scenesOf(s.model.draft).length;
  if (count === 0) return s;
  const index = Math.min(view.scene, count - 1);
  const shown = s.evolve({
    selectedScene: index,
    selectedLine: null,
    picked: null,
    time: (time) => editTimeOf(s, index, time),
  });
  return view.type === "playFrom" && !s.model.playing ? shown.evolve({ playing: true }) : shown;
};

// Listening to the voice outside the monitor. Only one clip plays at a time.
const silence = (s: S): S =>
  s.evolve({ audition: Audition.Silent() }).run(Command.interrupt(PlayClip));

// A part stops at its end, and at the first sentence that has no voice yet.
const playPartFrom = (s: S, part: number, position: number): S => {
  const line = partsOf(s.model)[part]?.lines[position];
  if (line === undefined || line.source === "none" || s.model.state === null) return silence(s);
  return s
    .evolve({ audition: Audition.Part({ part, position }) })
    .run(PlayClip.make({ name: s.model.state.name, line: line.index }));
};

/** Plays the current voice of a part, sentence after sentence. Clicked again, it stops. */
export const listen = (s: S, part: number): S =>
  s.model.audition._tag === "Part" && s.model.audition.part === part
    ? silence(s)
    : playPartFrom(s, part, 0);

/** Plays one version of a sentence, to compare your take with the draft. Clicked again, it stops. */
export const auditionVersion = (s: S, line: number, source: VoiceVersion): S => {
  if (s.model.audition._tag === "Take" && s.model.audition.source === source) return silence(s);
  if (s.model.state === null) return s;
  return s
    .evolve({ audition: Audition.Take({ source }) })
    .run(PlayClip.make({ name: s.model.state.name, line, source }));
};

export const endedClip = (s: S): S =>
  s.model.audition._tag === "Part"
    ? playPartFrom(s, s.model.audition.part, s.model.audition.position + 1)
    : s.evolve({ audition: Audition.Silent() });

/** Opens the teleprompter on a part. Whatever plays falls silent. */
export const record = (s: S, part: number): S => silence(s).evolve({ recording: part });

// Making a video with the agent.
/** Looks for videos that match the idea. The picks made for an earlier search are dropped. */
export const findReferences = (s: S): S => {
  const idea = s.model.drafting.idea.trim();
  if (idea === "") return s;
  return evolveDrafting(s, {
    finding: true,
    findFailed: null,
    references: [],
    reference: null,
    watching: null,
  }).run(FindReferences.make({ idea }));
};

export const evolveDrafting = (s: S, fields: UiStruct.EvolveFields<DraftingModel>): S =>
  s.evolve({ drafting: UiStruct.evolve(fields) });

const seeded = (s: S, text: string, level: RunLevel, fresh?: boolean, keepsLevel?: boolean): S =>
  evolveDrafting(s, {
    seed: {
      id: (s.model.drafting.seed?.id ?? 0) + 1,
      text,
      level,
      ...(fresh ? { fresh } : {}),
      ...(keepsLevel ? { keepsLevel } : {}),
    },
  });

const withoutKey = (record: Readonly<Record<string, string>>, key: string) =>
  Object.fromEntries(Object.entries(record).filter(([name]) => name !== key));

// The phase of the open video changes, and is remembered for it.
const enterPhase = (s: S, phase: DraftPhase): S => {
  const next = evolveDrafting(s, { phase });
  const name = s.model.state?.name;
  if (name === undefined) return next;
  const stored = storedPhase(phase);
  return next
    .evolve({
      draftPhases: (all) =>
        stored === undefined ? withoutKey(all, name) : { ...all, [name]: stored },
    })
    .run(WritePreference.make({ key: Preference.draftPhase(name).key, value: stored ?? null }));
};

const ask = (s: S, text: string, level: RunLevel, fresh?: boolean): S => {
  // A fresh conversation leaves the brainstorm behind: the agent no longer knows it.
  const left =
    fresh && s.model.drafting.phase._tag === "Brainstorm" ? enterPhase(s, DraftPhase.None()) : s;
  return withTab(seeded(left, text, level, fresh), "chat");
};

export const propose = (s: S) => {
  const request = s.model.quickPrompt?.trim();
  if (!request || s.model.drafting.agentWorking) return s;
  const next = ask(
    s.evolve({ quickPrompt: null }),
    `Propose one concrete change for the current selection. Explain what you would change without editing files. Request: ${request}`,
    "look",
  );
  return evolveDrafting(next, { seed: (seed) => seed && { ...seed, proposal: true } });
};

const create = (s: S, startWith: DraftingModel["startWith"]): S => {
  const idea = s.model.drafting.idea.trim();
  if (!idea) return s;
  const { format } = s.model.drafting;
  return request(
    evolveDrafting(s, { startWith }),
    Job.Create({
      ...namesOfIdea(idea, s.model.drafting.newName),
      ...(startWith === "manual" ? { manual: true, title: idea } : {}),
      ...(format === "both" ? {} : { format }),
      idea,
    }),
  );
};

export const startedBlank = (s: S): S => create(s, "manual");
export const submittedIdea = (s: S): S => create(s, "draft");
export const clickedBrainstorm = (s: S): S => create(s, "brainstorm");

/**
 * A new video exists: the dialog closes, the chat opens, and the agent gets the idea. A chat that
 * appears with this update would take the seed for one it had before, so it waits a step then.
 */
const createdVideo = (s: S, idea: string, chatShown: boolean): S => {
  if (s.model.drafting.startWith === "manual") {
    return withTab(
      evolveDrafting(s, { creating: false, idea: "", newName: "", seed: null, stage: null }).evolve(
        { selectedScene: 0 },
      ),
      "edit",
    );
  }
  const shown = withTab(
    evolveDrafting(s, { creating: false, idea: "", newName: "", seedHeld: !chatShown }).evolve({
      selectedScene: 0,
    }),
    "chat",
  );
  const { style, startWith, format } = shown.model.drafting;
  const notes = referenceNote(pickedReference(shown.model.drafting)) + formatNote(format);
  if (startWith === "brainstorm")
    // The whole brainstorm only looks, also what you type or pick in it.
    return seeded(
      enterPhase(shown, DraftPhase.Brainstorm({ style, answered: false })),
      brainstormOfIdea(idea, style) + notes,
      "look",
      true,
      true,
    );
  return seeded(
    evolveDrafting(shown, { stage: { stage: "draft" } }),
    requestOfIdea(idea, style) + notes,
    "edit",
  );
};

export const review = (s: S): S => ask(s, reviewRequest, "look", true);

/** One of `SCENE_ACTIONS`, about the selected scene, counted from one. */
export const sceneAction = (s: S, label: string): S => {
  const action = SCENE_ACTIONS.find((each) => each.label === label);
  if (!action) return s;
  return ask(s, action.request(s.model.selectedScene + 1), action.level ?? "edit", true);
};

export const firstVersion = (s: S): S =>
  ask(
    enterPhase(evolveDrafting(s, { stage: { stage: "sources" } }), DraftPhase.None()),
    firstVersionRequest,
    "spend",
    true,
  );

export const anotherAngle = (s: S): S => ask(s, otherAngleRequest, "look");

// The brief lives in the conversation, so the draft continues it.
export const draftFromBrief = (s: S): S => {
  const { phase } = s.model.drafting;
  if (!canDraftFromBrief(s.model.drafting) || phase._tag !== "Brainstorm") return s;
  const next = enterPhase(evolveDrafting(s, { stage: { stage: "draft" } }), DraftPhase.None());
  return withTab(seeded(next, draftFromBriefRequest(phase.style), "edit", false, true), "chat");
};

// "New chat": the conversation, and with it a brainstorm, is gone.
export const clearedChat = (s: S): S =>
  s.model.drafting.phase._tag === "Brainstorm" ? enterPhase(s, DraftPhase.None()) : s;

export const settledAgent = (s: S): S => {
  const { stage, phase } = s.model.drafting;
  const settled = evolveDrafting(s, { agentWorking: false, stage: null });
  // A draft that was being written now waits for your decision.
  if (stage?.stage === "draft") return enterPhase(settled, DraftPhase.Waiting());
  // The agent has answered the brainstorm, so the draft can start whenever you want.
  if (phase._tag === "Brainstorm" && !phase.answered)
    return enterPhase(settled, DraftPhase.Brainstorm({ style: phase.style, answered: true }));
  return settled;
};

const reportedStage = (s: S, stage: DraftStage, note: string | undefined): S =>
  evolveDrafting(s, {
    stage: stage === "done" ? null : { stage, ...(note === undefined ? {} : { note }) },
  });

/** The agent changed the script on its own: make the voice, unless a new video is being made. */
export const changedChatScript = (s: S): S =>
  s.model.drafting.stage !== null || s.model.drafting.phase._tag !== "None"
    ? s
    : request(s, Job.Voice());

// A selection opens the inspector, unless the transitions or the media are open: they work on what
// is selected too, so they stay.
const tabForSelection = (s: S): Tab =>
  s.model.tab === "transitions" || s.model.tab === "media" ? s.model.tab : "edit";

// The selection and the playhead.
export const selectScene = (s: S, index: number): S =>
  withTab(
    keepNotices(s, index).evolve({
      preview: "off",
      openingFrame: false,
      selectedScene: index,
      selectedLine: null,
      picked: null,
      // Already in the scene, it stays: a click to select what is on screen never moves it.
      time: (time) =>
        sceneIndexAt(s.model.program, time) === index ? time : editTimeOf(s, index, time),
    }),
    tabForSelection(s),
  );

export const selectLine = (s: S, line: number): S => {
  const found = s.model.state?.lines[line];
  if (found === undefined) return s;
  return withTab(
    s.evolve({
      openingFrame: false,
      selectedLine: line,
      preview: "off",
      selectedScene: found.scene,
      picked: null,
      time: clampTime(s.model.program, found.start),
    }),
    "edit",
  );
};

/** Something on the picture was clicked: open its scene and bring its field into view. */
export const pick = (
  s: S,
  hit: {
    readonly scene: number;
    readonly edit?: string | undefined;
    readonly line?: number | undefined;
    readonly quiet?: boolean | undefined;
  },
): S => {
  const picked = hit.edit
    ? {
        scene: hit.scene,
        edit: hit.edit,
        ...(hit.line === undefined ? {} : { line: hit.line }),
        ...(hit.quiet === undefined ? {} : { quiet: hit.quiet }),
      }
    : null;
  const next = withTab(
    keepNotices(s, hit.scene).evolve({
      preview: "off",
      selectedScene: hit.scene,
      selectedLine: null,
      picked,
    }),
    tabForSelection(s),
  );
  return next;
};

// When playback stops, the scene under the playhead becomes the selected one.
const stopped = (s: S): S => {
  const at = sceneIndexAt(s.model.program, s.model.time);
  const sameScene = at < 0 || at === s.model.selectedScene;
  return s.evolve({
    playing: false,
    selectedScene: at < 0 ? s.model.selectedScene : at,
    selectedLine: sameScene ? s.model.selectedLine : null,
    picked: sameScene ? s.model.picked : null,
    preview: sameScene && s.model.preview === "loop" ? "loop" : "off",
  });
};

export const replay = (s: S, loop: boolean): S => {
  const range = previewRange(s.model);
  return range
    ? s.evolve({
        openingFrame: false,
        time: range.start,
        playing: true,
        preview: loop ? "loop" : "once",
      })
    : s;
};

export const toggle = (s: S): S =>
  s.model.playing
    ? stopped(s)
    : s.model.preview === "loop"
      ? replay(s, true)
      : s.evolve({
          playing: true,
          openingFrame: false,
          time: s.model.openingFrame ? 0 : s.model.time,
        });

export const reachedEnd = (s: S): S => stopped(s.evolve({ preview: "off" }));

/**
 * A new picture is on screen. The first one of a video brings the playhead to the selected scene,
 * which an address may have named before there was a picture to go to.
 */
export const builtProgram = (s: S, program: Program): S => {
  const first = s.model.program === null;
  const built = s.evolve({ program });
  const index = built.model.selectedScene;
  if (
    first &&
    !built.model.playing &&
    index === 0 &&
    built.model.time === 0 &&
    scenesOf(built.model.draft)[0]?.type === "canvas"
  ) {
    const time = editTimeOf(built, index, 0);
    if (time > 0.05) return built.evolve({ time, openingFrame: true });
  }
  if (!first || built.model.playing || sceneIndexAt(program, built.model.time) === index)
    return built;
  return built.evolve({ time: (time) => editTimeOf(built, index, time) });
};

export const seek = (s: S, time: number): S =>
  s.evolve({ preview: "off", openingFrame: false, time: clampTime(s.model.program, time) });

export const stepFrames = (s: S, frames: number): S =>
  s.evolve({
    preview: "off",
    openingFrame: false,
    time: stepTime(s.model.program, s.model.time, frames),
  });

/** Jumps to the scene before or after the playhead; the inspector follows it. */
export const jump = (s: S, by: number): S => {
  const target = jumpTarget(s.model.program, s.model.time, by);
  if (target === undefined) return s;
  return pick(s.evolve({ openingFrame: false, time: (time) => editTimeOf(s, target, time) }), {
    scene: target,
  });
};

/** Plays the video from the start of a scene. */
const playFrom = (s: S, index: number): S => {
  const start = sceneStartTime(s.model.program, index);
  if (start === undefined) return s;
  return s.evolve({
    selectedScene: index,
    time: clampTime(s.model.program, start),
    preview: "off",
    selectedLine: null,
    playing: true,
  });
};

export const selectNextToFix = (s: S): S => {
  const at = nextToFix(notesOf(s.model).scenes, s.model.selectedScene);
  return at === undefined ? s : selectScene(s, at);
};

// The outline: every change to scenes or parts saves at once.
export const addScene = (s: S, part: number, at: number, kind: number): S => {
  const blank = KINDS[kind]?.blank(s.model.state?.shots[0], s.model.state?.clips[0]);
  if (blank === undefined) return s;
  return withTab(
    rearrangedDraft(s, (draft) => insertSceneIn(draft, part, at, blank)),
    "edit",
  );
};

export const removeScene = (s: S, index: number): S =>
  rearrangedDraft(s, (draft) => removeSceneIn(draft, index));

export const copyScene = (s: S, index: number): S =>
  rearrangedDraft(s, (draft) => copySceneIn(draft, index));

export const moveScene = (s: S, index: number, by: number): S =>
  rearrangedDraft(s, (draft) => moveSceneIn(draft, index, by));

export const placeScene = (s: S, from: number, before: number): S =>
  rearrangedDraft(s, (draft) => placeSceneIn(draft, from, before));

export const addPart = (s: S, after: number | undefined): S =>
  rearrangedDraft(s, (draft) => ({
    draft: addPartIn(draft, after),
    selected: s.model.selectedScene,
  }));

export const renamePart = (s: S, part: number, name: string): S =>
  rearrangedDraft(s, (draft) => ({
    draft: renamePartIn(draft, part, name),
    selected: s.model.selectedScene,
  }));

export const removePart = (s: S, part: number): S =>
  rearrangedDraft(s, (draft) => removePartIn(draft, part, s.model.selectedScene));

/** The scene the form changed, saved after the pause. */
export const changedScene = (s: S, scene: SceneData): S => {
  const { draft, selectedScene, state } = s.model;
  if (!draft) return s;
  const previous = selectedSceneOf(s.model);
  const lines = state?.lines.filter((line) => line.scene === selectedScene) ?? [];
  const keep = <T extends { readonly say?: string }>(
    value: T,
    old: T | undefined,
    step: number,
  ): T =>
    old?.say && old.say !== value.say && lines[step]?.hasRecorded
      ? { ...value, recordingText: lines[step]?.recordedText ?? lines[step]?.say ?? old.say }
      : value;
  const next =
    scene.steps && previous?.steps?.length === scene.steps.length
      ? { ...scene, steps: scene.steps.map((step, i) => keep(step, previous.steps?.[i], i)) }
      : keep(scene, previous, 0);
  return changedDraft(s, replaceSceneAt(draft, selectedScene, next));
};

/** The music goes. That saves at once. */
export const removedMusic = (s: S): S =>
  s.model.draft === null
    ? s
    : rearranged(s.evolve({ draft: setSetting(s.model.draft, "music", undefined) }));

/** The video's settings. Removing the music saves at once. */
export const changedSettings = (s: S, draft: DraftVideo): S => {
  if (s.model.draft === null) return s;
  const removedMusic = s.model.draft.music !== undefined && draft.music === undefined;
  return removedMusic ? rearranged(s.evolve({ draft })) : changedDraft(s, draft);
};

// What a right-click menu on a scene, a part or a voice clip chose.
export const act = (s: S, does: MenuDo): S => {
  switch (does._tag) {
    case "AddScene":
      return addScene(s, does.part, does.at, does.kind);
    case "MoveScene":
      return moveScene(s, does.scene, does.by);
    case "CopyScene":
      return copyScene(s, does.scene);
    case "RemoveScene":
      return removeScene(s, does.scene);
    // The request names the selected scene: the right-click selected it already.
    case "Ask":
      return sceneAction(s.evolve({ selectedScene: does.scene }), does.action);
    case "PlayFrom":
      return playFrom(s, does.scene);
    case "Listen":
      return listen(s, does.part);
    case "Record":
      return record(s, does.part);
    // The outline renames a part itself; from the timeline's menu its name field takes the focus.
    case "RenamePart":
      return s.run(FocusPartName.make({ part: does.part }));
    case "AddPart":
      return addPart(s, does.after);
    case "RemovePart":
      return removePart(s, does.part);
    case "Audition":
      return auditionVersion(s, does.line, does.source);
    case "UseVoice":
      return request(s, Job.Use({ line: does.line, source: does.source }));
    case "RemoveTake":
      return request(s, Job.RemoveTake({ line: does.line }));
    // The picture's own menu is the monitor's: it never reaches the root.
    case "Picture":
      return s;
  }
};

// The path from a draft to an MP4, as the header's steps run it.
export const choose = (s: S, step: StepId): S => {
  switch (step) {
    case "voice":
      return request(s, Job.Voice());
    case "record":
      return record(s, nextPartOf(s.model));
    case "export":
      return exportVideo(s);
    case "render":
      return renderIsFresh(s.model.state)
        ? s.evolve({ showRendered: true })
        : request(s, Job.Render({ thenExport: false }));
  }
};

// Everything the editor can do from the keyboard and the palette.
export const runAction = (s: S, id: ActionId): S => {
  const { selectedScene, program } = s.model;
  switch (id) {
    case "play":
      return toggle(s);
    case "frameBack":
      return stepFrames(s, -1);
    case "frameForward":
      return stepFrames(s, 1);
    case "tenBack":
      return stepFrames(s, -10);
    case "tenForward":
      return stepFrames(s, 10);
    case "previousScene":
      return jump(s, -1);
    case "nextScene":
      return jump(s, 1);
    case "start":
      return seek(s, 0);
    case "end":
      return seek(s, program?.total ?? 0);
    case "nextToFix":
      return selectNextToFix(s);
    case "duplicateScene":
      return copyScene(s, selectedScene);
    case "deleteScene":
      return removeScene(s, selectedScene);
    case "moveSceneUp":
      return moveScene(s, selectedScene, -1);
    case "moveSceneDown":
      return moveScene(s, selectedScene, 1);
    case "undo":
      return undo(s);
    case "redo":
      return redo(s);
    case "focusMode":
      return s.evolve({ focusMode: (on) => !on });
    case "quickAsk":
      return s
        .evolve({ quickPrompt: "", focusMode: false, playing: false })
        .run(HtmlCommand.focus(QuickInput, () => Component.noop));
    case "switchPanel":
      return withTab(s, s.model.tab === "chat" ? "edit" : "chat");
    case "newVideo":
      return evolveDrafting(s, { creating: true });
    case "settings":
      return s.evolve({ settingsOpen: true });
    case "shape":
      return s.evolve({ tallView: (tall) => !tall });
    case "voice":
    case "record":
    case "render":
    case "export":
      return choose(s, id);
    case "review":
      return review(s);
    case "shortcuts":
      return s.evolve({ shortcutsOpen: (open) => !open });
    case "tour":
      return s.evolve({ touring: true });
    case "palette":
      return s.evolve({ paletteOpen: (open) => !open });
    case "nextRegion":
      return s.run(FocusRegion.make({ by: 1 }));
    case "previousRegion":
      return s.run(FocusRegion.make({ by: -1 }));
  }
};

export const ranPaletteItem = (s: S, run: PaletteRun): S => {
  switch (run._tag) {
    case "Scene":
      return selectScene(s, run.index);
    case "Video":
      return request(s, Job.Load({ name: run.name }));
    case "Action":
      return runAction(s, run.id);
  }
};
