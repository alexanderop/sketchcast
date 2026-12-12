import { EditNotApplied } from "@sketchcast/contracts/errors";
import { DraftStage } from "@sketchcast/contracts/state";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";

import * as Editor from "../editor/Editor.ts";
import {
  editReceipt,
  failedReceipt,
  fileReceipt,
  replaced,
  protectedChange,
  summaryOf,
  type Receipt as ReceiptOf,
} from "./editorTools.logic.ts";

const Video = Schema.String.annotate({ description: "The video's folder name under videos/." });
const Scene = Schema.Int.annotate({ description: "The scene's number, counted from 1." });

// Every tool answers with one sentence the agent can repeat to the owner. A failure is an answer
// too, so the agent can say what went wrong instead of stopping.
const Answer = Schema.String;

// A tool that writes answers with a receipt instead (`editorTools.logic.ts`): saved, refused or
// failed, the scenes and things it touched, and each changed field before and after.
const Receipt = Schema.Struct({
  status: Schema.Literals(["saved", "refused", "failed"]),
  note: Schema.String,
  scenes: Schema.optionalKey(Schema.Array(Schema.Int)),
  ids: Schema.optionalKey(Schema.Array(Schema.String)),
  changes: Schema.optionalKey(Schema.Array(Schema.String)),
  files: Schema.optionalKey(Schema.Array(Schema.String)),
});

const GetVideo = Tool.make("get_video", {
  description:
    "What the editor knows about a video: its parts, what the check and the critic say, how many sentences have a voice, whether the render is out of date, and how many changes can be undone.",
  parameters: Schema.Struct({ video: Video }),
  success: Answer,
});

const EditScript = Tool.make("edit_script", {
  description:
    "Change the script: swap old_text in script.json for new_text, as the Edit tool would. The only way to change script.json: the editor shows the change at once, and an undo never lands in the middle of it. Refused when old_text is not in the file exactly once (set replace_all to swap every one), or when the result is not a script.",
  parameters: Schema.Struct({
    video: Video,
    old_text: Schema.String,
    new_text: Schema.String,
    replace_all: Schema.optionalKey(Schema.Boolean),
  }),
  success: Receipt,
});

const WriteScript = Tool.make("write_script", {
  description:
    "Replace the whole script.json with this text, for a new script or a rewrite. Prefer edit_script for a change to part of it. Refused when the text is not a script.",
  parameters: Schema.Struct({
    video: Video,
    script: Schema.String.annotate({ description: "The whole new script.json, as JSON text." }),
  }),
  success: Receipt,
});

const UndoEdit = Tool.make("undo_edit", {
  description: "Put the script back to how it was before the last change, whoever made it.",
  parameters: Schema.Struct({ video: Video }),
  success: Receipt,
});

const RedoEdit = Tool.make("redo_edit", {
  description: "Apply again the change that undo_edit took back.",
  parameters: Schema.Struct({ video: Video }),
  success: Receipt,
});

const ShowScene = Tool.make("show_scene", {
  description:
    "Select a scene in the owner's editor, so they see what you are talking about. Use it when you changed a scene or want them to look at one.",
  parameters: Schema.Struct({ video: Video, scene: Scene }),
  success: Answer,
});

const PlayFrom = Tool.make("play_from", {
  description: "Start playing the video in the owner's editor from the start of a scene.",
  parameters: Schema.Struct({ video: Video, scene: Scene }),
  success: Answer,
});

const ReportStage = Tool.make("report_stage", {
  description:
    "Tell the editor which stage of making a new video you are in, so the owner sees progress: draft (writing the script), sources (finding and capturing real material), voice (making the AI voice), done.",
  parameters: Schema.Struct({
    video: Video,
    stage: DraftStage,
    note: Schema.optionalKey(
      Schema.String.annotate({ description: "A few words on what you are doing right now." }),
    ),
  }),
  success: Answer,
});

const MakeImage = Tool.make("make_image", {
  description:
    "Draw an illustration for the video in its own look (white hand-drawn line on the dark background, one pink accent, no text) and save it in the video's images folder. Takes about a minute. Use it for a thing or a metaphor that a diagram or a chart cannot show. Show it with an image block that has frame false, and look at the file before you use it.",
  parameters: Schema.Struct({
    video: Video,
    name: Schema.String.annotate({
      description: "A short file name for the picture, like sudoku-gap.",
    }),
    subject: Schema.String.annotate({
      description:
        "What the picture shows, in one or two plain sentences: the objects, where they are, and which one is the accent. No words to write into the picture.",
    }),
  }),
  success: Receipt,
});

const GenerateVoice = Tool.make("generate_voice", {
  description:
    "Make the AI voice for every sentence that has none. Takes about as long as the audio. Needs the owner's permission to spend.",
  parameters: Schema.Struct({ video: Video }),
  success: Receipt,
});

const RenderVideo = Tool.make("render_video", {
  description:
    "Build the video, save one still per scene and render the MP4. Takes minutes. Needs the owner's permission to spend.",
  parameters: Schema.Struct({ video: Video }),
  success: Receipt,
});

const MakeThumbnail = Tool.make("make_thumbnail", {
  description:
    'Make out/thumbnail.png from "thumbnail" in the script. Needs the owner\'s permission to spend.',
  parameters: Schema.Struct({ video: Video }),
  success: Receipt,
});

const MakeShort = Tool.make("make_short", {
  description:
    "Render a vertical Short of the whole video, or of one part. Takes minutes. Needs the owner's permission to spend.",
  parameters: Schema.Struct({
    video: Video,
    part: Schema.optionalKey(
      Schema.Int.annotate({ description: "The part's number, counted from 1." }),
    ),
  }),
  success: Receipt,
});

export const EditorToolkit = Toolkit.make(
  GetVideo,
  EditScript,
  WriteScript,
  UndoEdit,
  RedoEdit,
  ShowScene,
  PlayFrom,
  ReportStage,
  MakeImage,
  GenerateVoice,
  RenderVideo,
  MakeThumbnail,
  MakeShort,
);

const answered = <E extends { readonly message: string }>(
  work: Effect.Effect<string, E>,
): Effect.Effect<string> =>
  Effect.catch(work, (error) => Effect.succeed(`Failed: ${error.message}`));

const receipted = <E extends { readonly _tag: string; readonly message: string }>(
  work: Effect.Effect<ReceiptOf, E>,
): Effect.Effect<ReceiptOf> => Effect.catch(work, (error) => Effect.succeed(failedReceipt(error)));

// Thin by design, like the RPC handlers: each tool calls one Editor method and puts the result
// into a sentence.
export const layerHandlers = EditorToolkit.toLayer(
  Effect.gen(function* () {
    const editor = yield* Editor.Editor;
    const saved = (
      video: string,
      revise: (text: string) => Effect.Effect<string, EditNotApplied>,
    ) =>
      receipted(
        Effect.map(
          editor.reviseScript(video, "claude", (text) =>
            Effect.flatMap(revise(text), (next) => {
              const protectedScene = protectedChange(text, next);
              return protectedScene === undefined
                ? Effect.succeed(next)
                : Effect.fail(new EditNotApplied({ video, found: 0, protectedScene }));
            }),
          ),
          (edits) => editReceipt("Saved. The editor shows it.", edits),
        ),
      );
    return EditorToolkit.of({
      get_video: ({ video }) => answered(Effect.map(editor.getVideo(video), summaryOf)),
      edit_script: ({ video, old_text, new_text, replace_all }) =>
        saved(video, (text) => {
          const result = replaced(text, old_text, new_text, replace_all === true);
          return "text" in result
            ? Effect.succeed(result.text)
            : Effect.fail(new EditNotApplied({ video, found: result.found }));
        }),
      write_script: ({ video, script }) => saved(video, () => Effect.succeed(script)),
      undo_edit: ({ video }) =>
        receipted(
          Effect.map(editor.undoEdit(video, "claude"), ({ edits }) =>
            editReceipt("Undone. The script is as it was before.", edits),
          ),
        ),
      redo_edit: ({ video }) =>
        receipted(
          Effect.map(editor.redoEdit(video, "claude"), ({ edits }) =>
            editReceipt("Applied again.", edits),
          ),
        ),
      show_scene: ({ video, scene }) =>
        answered(
          Effect.as(
            editor.tellView(video, { type: "showScene", scene: scene - 1 }),
            `The editor shows scene ${scene}.`,
          ),
        ),
      play_from: ({ video, scene }) =>
        answered(
          Effect.as(
            editor.tellView(video, { type: "playFrom", scene: scene - 1 }),
            `The editor plays from scene ${scene}.`,
          ),
        ),
      report_stage: ({ video, stage, note }) =>
        answered(
          Effect.as(
            editor.tellView(video, { type: "stage", stage, ...(note ? { note } : {}) }),
            `The editor shows the stage "${stage}".`,
          ),
        ),
      make_image: ({ video, name, subject }) =>
        receipted(
          Effect.map(editor.makeImage({ video, name, subject }), (file) =>
            fileReceipt("Drawn. Read the picture before you use it.", [`videos/${video}/${file}`]),
          ),
        ),
      generate_voice: ({ video }) =>
        receipted(
          Effect.map(editor.generateVoice(video), (state) =>
            fileReceipt(
              `Every sentence has a voice now. The video is ${Math.round(state.total)} seconds long.`,
              [],
            ),
          ),
        ),
      render_video: ({ video }) =>
        receipted(
          Effect.map(editor.renderVideo(video), ({ warnings, state }) =>
            fileReceipt(
              warnings.length
                ? `Rendered, with ${warnings.length} warning(s):\n${warnings.join("\n")}`
                : "Rendered without warnings.",
              state.file ? [state.file.path] : [],
            ),
          ),
        ),
      make_thumbnail: ({ video }) =>
        receipted(
          Effect.map(editor.makeThumbnail(video), (file) =>
            fileReceipt("Made the thumbnail.", [file]),
          ),
        ),
      make_short: ({ video, part }) =>
        receipted(
          Effect.map(editor.makeShort(video, part), (file) =>
            fileReceipt("Made the Short.", [file]),
          ),
        ),
    });
  }),
);
