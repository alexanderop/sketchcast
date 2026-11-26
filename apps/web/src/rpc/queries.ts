import { AsyncResult } from "@effect/atom-vue";

import { EditorClient, registry } from "./client";

// Server state that more than one component reads lives in atoms, fed by the connection.
export const videosAtom = EditorClient.query("listVideos", undefined);

const NO_VIDEOS: ReadonlyArray<string> = [];

export const namesOf = (result: AsyncResult.AsyncResult<ReadonlyArray<string>, unknown>) =>
  AsyncResult.getOrElse(result, () => NO_VIDEOS);

// The list could not be loaded: the server is not there, or not there yet.
export const isUnreachable = (result: AsyncResult.AsyncResult<unknown, unknown>) =>
  AsyncResult.isFailure(result);

export const refreshVideos = () => registry.refresh(videosAtom);
