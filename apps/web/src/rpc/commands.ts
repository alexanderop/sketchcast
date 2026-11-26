import { TakeOutcome, UploadOutcome } from "@sketchcast/contracts/state";
import type { ChatEvent, ChatModel, RunLevel, ViewCommand } from "@sketchcast/contracts/state";
import { Video } from "@sketchcast/contracts/video";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { plainOf, type DraftVideo } from "../types";
import { EditorClient, runWithClient } from "./client";

const decodeVideo = Schema.decodeUnknownEffect(Video);
const decodeDraft = (draft: DraftVideo) => decodeVideo(plainOf(draft));
const decodeTakeOutcome = Schema.decodeUnknownEffect(TakeOutcome);
const decodeUploadOutcome = Schema.decodeUnknownEffect(UploadOutcome);
const ErrorBody = Schema.Struct({ error: Schema.String });
const decodeErrorBody = Schema.decodeUnknownOption(ErrorBody);

// Takes and dropped files are binary, so they go over plain HTTP and not through the socket.
const upload = async (path: string, body: Blob, headers: Record<string, string>) => {
  const response = await fetch(path, { method: "POST", headers, body });
  const data: unknown = await response.json();
  if (response.ok) return data;
  const failure = decodeErrorBody(data);
  throw new Error(
    failure._tag === "Some" ? failure.value.error : `Request failed (${response.status})`,
  );
};

const call = <A, E>(use: (client: EditorClient["Service"]) => Effect.Effect<A, E>) =>
  runWithClient(Effect.flatMap(Effect.service(EditorClient), use));

// Every command resolves with what the server answered, or rejects with a message to show.
export const api = {
  create: (name: string, title: string) => call((client) => client("createVideo", { name, title })),
  load: (name: string) => call((client) => client("getVideo", { name })),
  save: (name: string, draft: DraftVideo) =>
    call((client) =>
      Effect.flatMap(decodeDraft(draft), (video) => client("saveScript", { name, video })),
    ),
  version: (name: string) => call((client) => client("scriptVersion", { name })),
  undoEdit: (name: string) => call((client) => client("undoEdit", { name })),
  redoEdit: (name: string) => call((client) => client("redoEdit", { name })),
  program: (name: string, draft?: DraftVideo, tall = false) =>
    call((client) =>
      Effect.flatMap(draft ? decodeDraft(draft) : Effect.undefined, (video) =>
        client("buildProgram", {
          name,
          format: tall ? "tall" : "wide",
          ...(video ? { draft: video } : {}),
        }),
      ),
    ),
  voice: (name: string) => call((client) => client("generateVoice", { name })),
  peaks: (name: string) => call((client) => client("voicePeaks", { name })),
  use: (name: string, line: number, source: "ai" | "recorded") =>
    call((client) => client("chooseVoice", { name, line, source })),
  removeLine: (name: string, line: number) =>
    call((client) => client("removeRecording", { name, line })),
  undo: (name: string, part: number) => call((client) => client("undoTake", { name, part })),
  discard: (name: string, part: number) =>
    call((client) => client("discardPartRecording", { name, part })),
  thumbnail: (name: string) => call((client) => client("makeThumbnail", { name })),
  short: (name: string, part?: number) =>
    call((client) => client("makeShort", { name, ...(part ? { part } : {}) })),
  render: (name: string) => call((client) => client("renderVideo", { name })),
  take: async (name: string, part: number, audio: Blob) =>
    Effect.runPromise(
      decodeTakeOutcome(
        await upload(`/api/videos/${name}/takes/${part}`, audio, {
          "Content-Type": audio.type || "audio/webm",
        }),
      ),
    ),
  upload: async (name: string, file: File) =>
    Effect.runPromise(
      decodeUploadOutcome(
        await upload(`/api/videos/${name}/media`, file, { "x-filename": file.name }),
      ),
    ),
  // Sends a request to the agent and calls `on` for everything it reports. Aborting `signal`
  // stops the agent.
  chat: (
    name: string,
    body: { prompt: string; session?: string | undefined; model: ChatModel; level: RunLevel },
    on: (event: ChatEvent) => void,
    signal: AbortSignal,
  ) =>
    runWithClient(
      Effect.flatMap(Effect.service(EditorClient), (client) =>
        client("chat", {
          name,
          prompt: body.prompt,
          model: body.model,
          level: body.level,
          ...(body.session ? { session: body.session } : {}),
        }).pipe(Stream.runForEach((event) => Effect.sync(() => on(event)))),
      ),
      signal,
    ),
  // Calls `on` for everything the agent asks this editor to show, until `signal` aborts.
  watchView: (name: string, on: (command: ViewCommand) => void, signal: AbortSignal) =>
    runWithClient(
      Effect.flatMap(Effect.service(EditorClient), (client) =>
        client("watchView", { name }).pipe(
          Stream.runForEach((command) => Effect.sync(() => on(command))),
        ),
      ),
      signal,
    ),
};
