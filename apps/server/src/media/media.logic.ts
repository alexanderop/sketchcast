const TYPES: Readonly<Record<string, string>> = {
  wav: "audio/wav",
  m4a: "audio/mp4",
  mov: "video/quicktime",
  mp3: "audio/mpeg",
  mp4: "video/mp4",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  webm: "video/webm",
  woff2: "font/woff2",
};

export const contentTypeOf = (file: string) =>
  TYPES[file.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream";

// A file name that cannot leave its folder.
export const safeName = (name: string) => name.replace(/[^\w.-]/g, "");

// Pictures go to shots/, recordings to clips/, music to music/.
export const uploadFolderOf = (file: string) =>
  /\.(webm|mp4|mov)$/i.test(file) ? "clips" : /\.(mp3|wav|m4a)$/i.test(file) ? "music" : "shots";

export const isVideoMedia = (file: string) =>
  /\.(png|jpe?g|webp|webm|mp4|mov|mp3|wav|m4a)$/i.test(file);

export interface ByteRange {
  readonly start: number;
  readonly end: number;
}

// The part of a file a browser asks for when it seeks in audio or video.
export const byteRangeOf = (header: string | undefined, size: number): ByteRange | undefined => {
  const match = /bytes=(\d+)-(\d*)/.exec(header ?? "");
  if (!match) return undefined;
  const start = Number(match[1]);
  const end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return start <= end ? { start, end } : undefined;
};

// What the transcript of filmed footage becomes as a caption.
export const captionOf = (words: ReadonlyArray<string>) =>
  words
    .map((word) => word.trim())
    .join(" ")
    .replace(/\s+([.,!?])/g, "$1")
    .trim();
