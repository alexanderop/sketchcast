// The editor's work with the server and the browser, one Command per kind of request. Each body
// answers with the editor's own message; a failure is a message too.
import { Command, Component } from "@effect/ui";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { EditorMessage, Job, type JobResult, UploadUse } from "./Editor.def.ts";
import { Media } from "./Editor.media.ts";
import { DraftVideo } from "./domain/Draft.ts";
import { VoiceVersion } from "./domain/Editor.ts";
import { VideosTag } from "./domain/Tags.ts";
import { nextRegion, REGIONS, type RegionId } from "./regions.logic.ts";
import { EditorClient, type EditorClientShape, type EditorError } from "./services/EditorClient.ts";

// Writes the draft. Each new save stops the one before (`update` interrupts it), and waits for it
// to end, so two saves never cross.
export class SaveScript extends Command.Service<SaveScript>()("editor/SaveScript", {
  args: { name: Schema.String, draft: DraftVideo },
  success: EditorMessage,
  mode: "queue",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* EditorClient;
      return ({ name, draft }) =>
        client.saveScript({ name, draft }).pipe(
          Effect.match({
            onSuccess: ({ problems, state }) =>
              EditorMessage.SucceededSaveScript({ problems, state }),
            onFailure: ({ message }) => EditorMessage.FailedSaveScript({ message }),
          }),
        );
    }),
  );
}

const perform = (
  client: EditorClientShape,
  name: string,
  job: Job,
): Effect.Effect<JobResult, EditorError> => {
  switch (job._tag) {
    case "Load":
      return Effect.map(client.getVideo({ name: job.name }), (loaded) => ({ state: loaded }));
    case "Voice":
      return Effect.map(client.generateVoice({ name }), (voiced) => ({ state: voiced }));
    case "Render":
      return Effect.map(client.renderVideo({ name }), (result) => ({
        state: result.state,
        warnings: result.warnings,
      }));
    case "Thumbnail":
      return Effect.map(client.makeThumbnail({ name }), ({ file }) => ({ file }));
    case "Short":
      return Effect.map(
        client.makeShort(job.part ? { name, part: job.part } : { name }),
        ({ file }) => ({ file }),
      );
    case "Discard":
      return Effect.map(client.discardPartRecording({ name, part: job.part }), (next) => ({
        state: next,
      }));
    case "Undo":
      return Effect.map(client.undoEdit({ name }), (next) => ({ state: next }));
    case "Redo":
      return Effect.map(client.redoEdit({ name }), (next) => ({ state: next }));
    case "Use":
      return Effect.map(
        client.chooseVoice({ name, line: job.line, source: job.source }),
        (next) => ({
          state: next,
        }),
      );
    case "RemoveTake":
      return Effect.map(client.removeRecording({ name, line: job.line }), (next) => ({
        state: next,
      }));
    case "Create":
      return Effect.map(
        client.createVideo({
          name: job.name,
          title: job.title,
          ...(job.manual ? { manual: true } : {}),
          ...(job.format ? { format: job.format } : {}),
        }),
        (created) => ({
          state: created,
        }),
      );
  }
};

// One slow job. `update` starts one at a time; a new video makes the list of videos stale.
export class RunJob extends Command.Service<RunJob>()("editor/RunJob", {
  args: { name: Schema.String, job: Job },
  success: EditorMessage,
  mode: "queue",
  invalidates: ({ job }) => (job._tag === "Create" ? [VideosTag] : []),
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* EditorClient;
      return ({ name, job }) =>
        perform(client, name, job).pipe(
          Effect.match({
            onSuccess: (result) => EditorMessage.SucceededRunJob({ result }),
            onFailure: ({ message }) => EditorMessage.FailedRunJob({ message }),
          }),
        );
    }),
  );
}

// Saves the rendered video to your downloads, and says where else it is.
export class DownloadRender extends Command.Service<DownloadRender>()("editor/DownloadRender", {
  args: {
    name: Schema.String,
    rendered: Schema.Number,
    title: Schema.String,
    path: Schema.String,
  },
  success: EditorMessage,
  mode: "switch",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const media = yield* Media;
      return ({ name, rendered, title, path }) =>
        media
          .download(`/media/${name}/video?download=1&v=${rendered}`)
          .pipe(Effect.as(EditorMessage.CompletedDownloadRender({ title, path })));
    }),
  );
}

// Adds a file to the video's folder. Uploads run beside the jobs, one after another.
export class UploadMedia extends Command.Service<UploadMedia>()("editor/UploadMedia", {
  args: { name: Schema.String, file: Schema.instanceOf(File), use: UploadUse },
  success: EditorMessage,
  mode: "queue",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* EditorClient;
      return ({ name, file, use }) =>
        client.uploadMedia({ name, file }).pipe(
          Effect.match({
            onSuccess: (outcome) => EditorMessage.SucceededUploadMedia({ use, outcome }),
            onFailure: ({ message }) => EditorMessage.FailedUploadMedia({ message }),
          }),
        );
    }),
  );
}

// Looks on YouTube for videos that match an idea. A new search replaces one still running.
export class FindReferences extends Command.Service<FindReferences>()("editor/FindReferences", {
  args: { idea: Schema.String },
  success: EditorMessage,
  mode: "switch",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* EditorClient;
      return ({ idea }) =>
        client.findReferences({ idea }).pipe(
          Effect.match({
            onSuccess: (videos) => EditorMessage.SucceededFindReferences({ videos }),
            onFailure: ({ message }) => EditorMessage.FailedFindReferences({ message }),
          }),
        );
    }),
  );
}

// Asks which version of the script is on disk, to notice an edit made elsewhere.
export class CheckVersion extends Command.Service<CheckVersion>()("editor/CheckVersion", {
  args: { name: Schema.String },
  success: EditorMessage,
  mode: "switch",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* EditorClient;
      return ({ name }) =>
        client.scriptVersion({ name }).pipe(
          Effect.match({
            onSuccess: ({ version }) => EditorMessage.SucceededCheckVersion({ name, version }),
            onFailure: () => EditorMessage.FailedCheckVersion(),
          }),
        );
    }),
  );
}

// Loads the script an agent in a terminal changed on disk.
export class LoadChange extends Command.Service<LoadChange>()("editor/LoadChange", {
  args: { name: Schema.String },
  success: EditorMessage,
  mode: "switch",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* EditorClient;
      return ({ name }) =>
        client.getVideo({ name }).pipe(
          Effect.match({
            onSuccess: (state) => EditorMessage.SucceededLoadChange({ state }),
            onFailure: () => EditorMessage.FailedLoadChange(),
          }),
        );
    }),
  );
}

// The waveforms of the voice. Only the newest read counts.
export class ReadPeaks extends Command.Service<ReadPeaks>()("editor/ReadPeaks", {
  args: { name: Schema.String },
  success: EditorMessage,
  mode: "switch",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* EditorClient;
      return ({ name }) =>
        client.voicePeaks({ name }).pipe(
          Effect.match({
            onSuccess: (peaks) => EditorMessage.SucceededReadPeaks({ name, peaks }),
            onFailure: () => EditorMessage.FailedReadPeaks(),
          }),
        );
    }),
  );
}

/** Where the voice of one sentence is: the one the video uses, or the named version of it. */
const voiceUrl = (name: string, line: number, source: VoiceVersion | undefined, now: number) =>
  `/media/${name}/voice/${line}?${source ? `source=${source}&` : ""}t=${now}`;

// Plays one clip to its end. A new clip, or an interrupt, stops the one that plays.
export class PlayClip extends Command.Service<PlayClip>()("editor/PlayClip", {
  args: {
    name: Schema.String,
    line: Schema.Number,
    source: Schema.optionalKey(VoiceVersion),
  },
  success: EditorMessage,
  mode: "switch",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const media = yield* Media;
      return ({ name, line, source }) =>
        Clock.currentTimeMillis.pipe(
          Effect.flatMap((now) => media.playVoice(voiceUrl(name, line, source, now))),
          Effect.as(EditorMessage.EndedClip()),
        );
    }),
  );
}

// Puts the focus into a part's name in the outline, with the name selected, to type a new one.
// The outline does this itself from its own menu; the timeline's menu asks the editor.
export const FocusPartName = Command.make(
  "FocusPartName",
  { args: { part: Schema.Number } },
  ({ part }) =>
    Effect.sync(() => {
      const field = globalThis.document?.querySelector<HTMLInputElement>(
        `[data-c="Outline"] input[aria-label="Name of part ${part + 1}"]`,
      );
      field?.focus();
      field?.select();
      return Component.noop;
    }),
);

// Brings a move of the blocks form into view, once the form shows it: the one an ⌥-click on the
// picture just made.
export const RevealMove = Command.make(
  "RevealMove",
  { args: { step: Schema.Number, index: Schema.Number } },
  ({ step, index }) =>
    Effect.promise(
      () => new Promise<void>((done) => globalThis.requestAnimationFrame?.(() => done()) ?? done()),
    ).pipe(
      Effect.map(() => {
        globalThis.document
          ?.querySelector(`[data-c="BlocksForm"] [data-move="${step}:${index}"]`)
          ?.scrollIntoView({ block: "center", behavior: "smooth" });
        return Component.noop;
      }),
    ),
);

const STOPS =
  'button:not(:disabled), select:not(:disabled), input:not(:disabled), textarea:not(:disabled), a[href], summary, [tabindex]:not([tabindex="-1"])';

const isRegion = (id: string | undefined): id is RegionId => id !== undefined && id in REGIONS;

// Where the focus lands in a region: its own start, such as the selected scene, or its first stop.
const startOf = (region: HTMLElement, id: RegionId): HTMLElement | undefined => {
  const usable = (element: HTMLElement | null | undefined) =>
    element != null && element.checkVisibility() ? element : undefined;
  const start = REGIONS[id].start;
  return (
    (start === undefined ? undefined : usable(region.querySelector<HTMLElement>(start))) ??
    [...region.querySelectorAll<HTMLElement>(STOPS)].find((stop) => usable(stop))
  );
};

// F6 and Shift+F6: the focus goes to the next or the previous region on screen. Run from the
// palette, it waits for the palette to close and give the focus back; a window that stays open
// keeps it.
export const FocusRegion = Command.make(
  "FocusRegion",
  { args: { by: Schema.Literals([1, -1]) } },
  ({ by }) =>
    Effect.gen(function* () {
      const document = globalThis.document;
      if (document === undefined) return Component.noop;
      // A window over the editor, such as a sheet or the palette, holds the focus while it is open.
      const held = () => document.activeElement?.closest("dialog") != null;
      for (let wait = 0; wait < 20 && held(); wait++) yield* Effect.sleep("25 millis");
      if (held()) return Component.noop;
      const regions = [...document.querySelectorAll<HTMLElement>("[data-region]")].filter(
        (region) => isRegion(region.dataset.region) && region.checkVisibility(),
      );
      const current = document.activeElement?.closest<HTMLElement>("[data-region]")?.dataset.region;
      const next = nextRegion(
        regions.map((region) => region.dataset.region ?? ""),
        current,
        by,
      );
      const region = regions.find((each) => each.dataset.region === next);
      if (region !== undefined && isRegion(next)) startOf(region, next)?.focus();
      return Component.noop;
    }),
);
