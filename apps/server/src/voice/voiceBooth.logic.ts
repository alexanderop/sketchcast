// The container of a take, from what the browser's recorder says it produced.
export const takeExtension = (contentType: string) =>
  contentType.includes("mp4") ? "mp4" : contentType.includes("wav") ? "wav" : "webm";
