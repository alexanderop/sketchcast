import { defineProgram, interrupt, type Step } from "./program/program";
import type { UploadOutcome, VideoState } from "./types";

// Writing the draft to disk, and the slow work that waits for it: one job at a time, with what
// it is doing, how long it has taken, and whether it worked. A job that reads the script from
// disk starts only once the draft has been saved.

// The slow jobs, each one request to the server.
export type Job =
  | { readonly _tag: "Load"; readonly name: string }
  | { readonly _tag: "Voice" }
  | { readonly _tag: "Render"; readonly thenExport: boolean }
  | { readonly _tag: "Thumbnail" }
  // Part 0 is the whole video.
  | { readonly _tag: "Short"; readonly part: number }
  | { readonly _tag: "Discard"; readonly part: number }
  | { readonly _tag: "Undo" }
  | { readonly _tag: "Redo" }
  | { readonly _tag: "Use"; readonly line: number; readonly source: "ai" | "recorded" }
  | { readonly _tag: "RemoveTake"; readonly line: number }
  | {
      readonly _tag: "Create";
      readonly name: string;
      readonly title: string;
      readonly idea: string;
    };

// Where a file you add goes: the selected scene (a screenshot or a clip), or the music.
export type UploadUse = "scene" | "music";

// Changed: an edit waits for the pause before it is saved. Unsaved: the last save found problems
// or failed, and the draft differs from the file until the next edit is saved.
type DraftPhase =
  | { readonly _tag: "Saved" }
  | { readonly _tag: "Changed" }
  | { readonly _tag: "Saving" }
  | { readonly _tag: "Unsaved" };

// Queued: the job waits for the draft to be saved first.
type Activity =
  | { readonly _tag: "Idle" }
  | { readonly _tag: "Queued"; readonly job: Job; readonly waited: number }
  | { readonly _tag: "Running"; readonly job: Job; readonly waited: number };

export interface WorkModel {
  readonly draft: DraftPhase;
  readonly problems: ReadonlyArray<string>;
  readonly activity: Activity;
  readonly error: string;
  readonly notice: string;
}

export type WorkMessage =
  // Something in the draft changed: save it after a pause, so typing is one save.
  | { readonly _tag: "Edited" }
  // Scenes or parts were added, moved or removed: save at once.
  | { readonly _tag: "Rearranged" }
  | { readonly _tag: "WaitedLongEnough" }
  | {
      readonly _tag: "Saved";
      readonly problems: ReadonlyArray<string>;
      readonly state: VideoState;
    }
  | { readonly _tag: "FailedSave"; readonly message: string }
  // A new state from elsewhere: the chat, the teleprompter, a change on disk.
  | { readonly _tag: "Received"; readonly state: VideoState; readonly keepDraft: boolean }
  | { readonly _tag: "Requested"; readonly job: Job }
  | { readonly _tag: "ClickedExport" }
  | { readonly _tag: "Ticked" }
  | { readonly _tag: "Finished"; readonly state?: VideoState }
  | { readonly _tag: "FailedJob"; readonly message: string }
  | { readonly _tag: "Exported"; readonly title: string; readonly path: string }
  | { readonly _tag: "PickedFile"; readonly file: File; readonly use: UploadUse }
  | { readonly _tag: "Uploaded"; readonly use: UploadUse; readonly outcome: UploadOutcome }
  | { readonly _tag: "FailedUpload"; readonly message: string };

export type WorkCommand =
  | { readonly _tag: "Wait"; readonly ms: number }
  // Reads the draft as it is when the save starts.
  | { readonly _tag: "SaveScript" }
  | { readonly _tag: "Tick"; readonly ms: number }
  | { readonly _tag: "RunJob"; readonly job: Job }
  // Shows the state. With `replaceDraft`, the draft becomes the script in it.
  | { readonly _tag: "Adopt"; readonly state: VideoState; readonly replaceDraft: boolean }
  | { readonly _tag: "Download" }
  // A new video exists: hand its idea to the agent.
  | { readonly _tag: "DraftIdea"; readonly idea: string }
  // Uploads run beside the slow jobs, so adding a file never waits for a render.
  | { readonly _tag: "Upload"; readonly file: File; readonly use: UploadUse }
  // Puts the uploaded file into the draft and saves it.
  | { readonly _tag: "PlaceUpload"; readonly use: UploadUse; readonly outcome: UploadOutcome };

export interface WorkProps {
  readonly hasDraft: boolean;
  // The rendered file shows the script as it is now.
  readonly renderIsFresh: boolean;
}

type WorkStep = Step<WorkModel, WorkCommand>;

const wait: WorkCommand = { _tag: "Wait", ms: 600 };
const tick: WorkCommand = { _tag: "Tick", ms: 1000 };
const saveScript: WorkCommand = { _tag: "SaveScript" };
const IDLE: Activity = { _tag: "Idle" };
const SAVED: DraftPhase = { _tag: "Saved" };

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

/** What the header says while a job runs, or nothing. */
export const busyLabel = ({ activity }: WorkModel): string => {
  if (activity._tag === "Idle") return "";
  const { job } = activity;
  return job._tag === "Use" && job.source === "ai" ? "Switching to the AI draft" : LABELS[job._tag];
};

/** What the header says about the draft. */
export const savedLabel = (model: WorkModel): string =>
  model.problems.length
    ? "not saved: fix the marked fields"
    : model.draft._tag === "Saved"
      ? "saved"
      : "saving…";

// These jobs read the script from disk, so the draft is saved before they start.
const needsSave = (job: Job) =>
  job._tag === "Render" || job._tag === "Thumbnail" || job._tag === "Short";

// These jobs change the voice of one sentence and leave your edits in the draft alone.
const keepsDraft = (job: Job) => job._tag === "Use" || job._tag === "RemoveTake";

// The job that waited for the save starts now, whatever the save answered.
const startQueued = (model: WorkModel): WorkStep =>
  model.activity._tag === "Queued"
    ? [
        { ...model, activity: { ...model.activity, _tag: "Running" } },
        { _tag: "RunJob", job: model.activity.job },
      ]
    : [model];

// A new state arrives. When it replaces the draft, a save still waiting or going is for a
// draft that no longer exists.
const adopt = (
  model: WorkModel,
  state: VideoState,
  keepDraft: boolean,
  props: WorkProps,
): WorkStep => {
  const replaceDraft = !keepDraft || !props.hasDraft;
  const adopt: WorkCommand = { _tag: "Adopt", state, replaceDraft };
  if (!replaceDraft) return [model, adopt];
  const [next, ...commands] = startQueued({ ...model, draft: SAVED, problems: [] });
  return [next, interrupt("Wait"), interrupt("SaveScript"), adopt, ...commands];
};

const start = (model: WorkModel, job: Job): WorkStep => {
  const fresh = { ...model, error: "", notice: "" };
  if (!needsSave(job))
    return [
      { ...fresh, activity: { _tag: "Running", job, waited: 0 } },
      tick,
      { _tag: "RunJob", job },
    ];
  return [
    { ...fresh, draft: { _tag: "Saving" }, activity: { _tag: "Queued", job, waited: 0 } },
    tick,
    interrupt("Wait"),
    saveScript,
  ];
};

const finish = (model: WorkModel, job: Job, props: WorkProps, state?: VideoState): WorkStep => {
  const idle = { ...model, activity: IDLE };
  const [next, ...adopted] = state ? adopt(idle, state, keepsDraft(job), props) : [idle];
  const after: WorkCommand[] = [];
  if (job._tag === "Render" && job.thenExport) after.push({ _tag: "Download" });
  if (job._tag === "Create") after.push({ _tag: "DraftIdea", idea: job.idea });
  return [next, interrupt("Tick"), ...adopted, ...after];
};

export const Work = defineProgram<WorkModel, WorkMessage, WorkCommand, WorkProps>({
  init: () => ({ draft: SAVED, problems: [], activity: IDLE, error: "", notice: "" }),
  latestOnly: ["Wait", "SaveScript", "Tick"],
  update: (model, message, props) => {
    switch (message._tag) {
      case "Edited":
        if (!props.hasDraft) return [model];
        return [{ ...model, draft: { _tag: "Changed" } }, interrupt("SaveScript"), wait];
      case "Rearranged":
        if (!props.hasDraft) return [model];
        return [{ ...model, draft: { _tag: "Saving" } }, interrupt("Wait"), saveScript];
      case "WaitedLongEnough":
        return model.draft._tag === "Changed"
          ? [{ ...model, draft: { _tag: "Saving" } }, saveScript]
          : [model];
      case "Saved": {
        if (model.draft._tag !== "Saving") return [model];
        const ok = message.problems.length === 0;
        const saved = {
          ...model,
          draft: ok ? SAVED : { _tag: "Unsaved" as const },
          problems: message.problems,
        };
        const [next, ...commands] = startQueued(saved);
        return ok
          ? [next, { _tag: "Adopt", state: message.state, replaceDraft: false }, ...commands]
          : [next, ...commands];
      }
      case "FailedSave":
        if (model.draft._tag !== "Saving") return [model];
        return startQueued({ ...model, draft: { _tag: "Unsaved" }, error: message.message });
      case "Received":
        return adopt(model, message.state, message.keepDraft, props);
      case "Requested":
        return model.activity._tag === "Idle" ? start(model, message.job) : [model];
      case "ClickedExport":
        if (model.activity._tag !== "Idle") return [model];
        return props.renderIsFresh
          ? [model, { _tag: "Download" }]
          : start(model, { _tag: "Render", thenExport: true });
      case "Ticked":
        return model.activity._tag === "Idle"
          ? [model]
          : [
              { ...model, activity: { ...model.activity, waited: model.activity.waited + 1 } },
              tick,
            ];
      case "Finished":
        return model.activity._tag === "Running"
          ? finish(model, model.activity.job, props, message.state)
          : [model];
      case "FailedJob":
        return model.activity._tag === "Running"
          ? [{ ...model, activity: IDLE, error: message.message }, interrupt("Tick")]
          : [model];
      case "Exported":
        return [
          {
            ...model,
            notice: `Exported "${message.title}.mp4" to your downloads. The file is also at ${message.path}`,
          },
        ];
      case "PickedFile":
        return props.hasDraft
          ? [model, { _tag: "Upload", file: message.file, use: message.use }]
          : [model];
      case "Uploaded":
        if (!props.hasDraft) return [model];
        return [
          model,
          { _tag: "Adopt", state: message.outcome.state, replaceDraft: false },
          { _tag: "PlaceUpload", use: message.use, outcome: message.outcome },
        ];
      case "FailedUpload":
        return [{ ...model, error: `Could not add the file: ${message.message}` }];
    }
  },
});
