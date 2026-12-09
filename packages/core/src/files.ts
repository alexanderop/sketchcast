// What the rules ask about the files a script names. Paths are relative to the video's folder.
export interface Files {
  readonly has: (path: string) => boolean;
}

// No folder to look in: every named file counts as there.
export const noFiles: Files = { has: () => true };

export const filesOf = (paths: Iterable<string>): Files => {
  const known = new Set(paths);
  return { has: (path) => known.has(path) };
};
