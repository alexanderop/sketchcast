import { DraftStage } from "@sketchcast/contracts/state";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";

import * as Editor from "../editor/Editor.ts";
import { summaryOf } from "./editorTools.logic.ts";

const Video = Schema.String.annotate({ description: "The video's folder name under videos/." });
const Scene = Schema.Int.annotate({ description: "The scene's number, counted from 1." });

// Every tool answers with one sentence the agent can repeat to the owner. A failure is an answer
// too, so the agent can say what went wrong instead of stopping.
const Answer = Schema.String;

const GetVideo = Tool.make("get_video", {
  description:
    "What the editor knows about a video: its parts, what the check and the critic say, how many sentences have a voice, whether the render is out of date, and how many changes can be undone.",
  parameters: Schema.Struct({ video: Video }),
  success: Answer,
});

const UndoEdit = Tool.make("undo_edit", {
  description: "Put the script back to how it was before the last change, whoever made it.",
  parameters: Schema.Struct({ video: Video }),
  success: Answer,
});

const RedoEdit = Tool.make("redo_edit", {
  description: "Apply again the change that undo_edit took back.",
  parameters: Schema.Struct({ video: Video }),
  success: Answer,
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
  success: Answer,
});

const GenerateVoice = Tool.make("generate_voice", {
  description:
    "Make the AI voice for every sentence that has none. Takes about as long as the audio. Needs the owner's permission to spend.",
  parameters: Schema.Struct({ video: Video }),
  success: Answer,
});

const RenderVideo = Tool.make("render_video", {
  description:
    "Build the video, save one still per scene and render the MP4. Takes minutes. Needs the owner's permission to spend.",
  parameters: Schema.Struct({ video: Video }),
  success: Answer,
});

const MakeThumbnail = Tool.make("make_thumbnail", {
  description:
    'Make out/thumbnail.png from "thumbnail" in the script. Needs the owner\'s permission to spend.',
  parameters: Schema.Struct({ video: Video }),
  success: Answer,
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
  success: Answer,
});

export const EditorToolkit = Toolkit.make(
  GetVideo,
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

// Thin by design, like the RPC handlers: each tool calls one Editor method and puts the result
// into a sentence.
export const layerHandlers = EditorToolkit.toLayer(
  Effect.gen(function* () {
    const editor = yield* Editor.Editor;
    return EditorToolkit.of({
      get_video: ({ video }) => answered(Effect.map(editor.getVideo(video), summaryOf)),
      undo_edit: ({ video }) =>
        answered(Effect.as(editor.undoEdit(video), "Undone. The script is as it was before.")),
      redo_edit: ({ video }) => answered(Effect.as(editor.redoEdit(video), "Applied again.")),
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
        answered(
          Effect.map(
            editor.makeImage({ video, name, subject }),
            (file) => `The picture is at videos/${video}/${file}. Read it before you use it.`,
          ),
        ),
      generate_voice: ({ video }) =>
        answered(
          Effect.map(
            editor.generateVoice(video),
            (state) =>
              `Every sentence has a voice now. The video is ${Math.round(state.total)} seconds long.`,
          ),
        ),
      render_video: ({ video }) =>
        answered(
          Effect.map(editor.renderVideo(video), ({ warnings }) =>
            warnings.length
              ? `Rendered, with ${warnings.length} warning(s):\n${warnings.join("\n")}`
              : "Rendered without warnings.",
          ),
        ),
      make_thumbnail: ({ video }) =>
        answered(Effect.map(editor.makeThumbnail(video), (file) => `The thumbnail is at ${file}.`)),
      make_short: ({ video, part }) =>
        answered(Effect.map(editor.makeShort(video, part), (file) => `The Short is at ${file}.`)),
    });
  }),
);
