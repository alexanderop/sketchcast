import { EditorRpcGroup } from "@sketchcast/contracts/rpc";
import * as Effect from "effect/Effect";

import * as Editor from "./editor/Editor.ts";

// Thin by design: each handler unpacks the request and calls one Editor method.
export const layer = EditorRpcGroup.toLayer(
  Effect.gen(function* () {
    const editor = yield* Editor.Editor;
    return EditorRpcGroup.of({
      listVideos: () => editor.listVideos,
      listSummaries: () => editor.listSummaries,
      findReferences: ({ idea }) => editor.findReferences(idea),
      createVideo: (input) => editor.createVideo(input),
      getVideo: ({ name }) => editor.getVideo(name),
      saveScript: ({ name, video }) => editor.saveScript(name, video),
      scriptVersion: ({ name }) =>
        Effect.map(editor.scriptVersion(name), (version) => ({ version })),
      undoEdit: ({ name }) => Effect.map(editor.undoEdit(name, "you"), ({ state }) => state),
      redoEdit: ({ name }) => Effect.map(editor.redoEdit(name, "you"), ({ state }) => state),
      buildProgram: (input) => editor.buildProgram(input),
      generateVoice: ({ name }) => editor.generateVoice(name),
      voicePeaks: ({ name }) => editor.voicePeaks(name),
      chooseVoice: ({ name, line, source }) => editor.chooseVoice(name, line, source),
      removeRecording: ({ name, line }) => editor.removeRecording(name, line),
      undoTake: ({ name, part }) => editor.undoTake(name, part),
      discardPartRecording: ({ name, part }) => editor.discardPartRecording(name, part),
      makeThumbnail: ({ name }) => Effect.map(editor.makeThumbnail(name), (file) => ({ file })),
      makeShort: ({ name, part }) => Effect.map(editor.makeShort(name, part), (file) => ({ file })),
      renderVideo: ({ name }) => editor.renderVideo(name),
      chat: (request) => editor.chat(request),
      watchView: ({ name }) => editor.watchView(name),
    });
  }),
);
