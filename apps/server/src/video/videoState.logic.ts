export const roundTo = (value: number, digits: number) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

// How long a sentence takes to say when no voice exists for it yet.
export const estimateSeconds = (say: string) => Math.max(1.2, say.trim().split(/\s+/).length / 2.7);

// The preview is out of date when the script or any voice clip is newer than the last render.
export const isStale = (renderedAt: number, sourceTimes: ReadonlyArray<number>) =>
  renderedAt > 0 && sourceTimes.some((time) => time > renderedAt);

/** How many parts are recorded in full: every sentence of the part is your own voice. */
export const recordedParts = (
  parts: number,
  lines: ReadonlyArray<{ readonly part: number; readonly recorded: boolean }>,
) =>
  Array.from({ length: parts }, (_, part) => lines.filter((line) => line.part === part)).filter(
    (own) => own.length > 0 && own.every((line) => line.recorded),
  ).length;

export const takesPerPart = (parts: number, takes: ReadonlyArray<string>) =>
  Array.from(
    { length: parts },
    (_, part) => takes.filter((take) => take.startsWith(`part-${part + 1}-`)).length,
  );
