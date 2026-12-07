// The format only works when every screen carries one thing. These limits are
// what keeps a generated script watchable, so they fail the build.
export const LIMITS = {
  sayWords: 26,
  codeLines: 5,
  codeColumns: 46,
  statementWords: 8,
  keywordChars: 22,
  sketchNodes: 7,
  sketchSteps: 5,
  partScenes: 5,
  labelWords: 4,
  blocks: 4,
  blockSteps: 5,
  listItems: 5,
  itemWords: 6,
  terminalLines: 5,
  treeLines: 7,
  bars: 5,
  kickerChars: 18,
  thumbnailWords: 5,
  cuts: 6,
  marks: 3,
  gridCells: 100,
  linePoints: 6,
  compareBars: 4,
  notes: 4,
  diagramItems: 8,
  diagramFields: 5,
  logos: 12,
  quoteWords: 40,
  canvasItems: 12,
  penPoints: 80,
  // How faint a canvas item may be made: less than this is not seen, so it is not there.
  canvasOpacity: [0.1, 1],
  moveAfter: 10,
  // How many places one thing may go to while one sentence is spoken.
  movesPerSentence: 4,
  // The shortest and the longest a transition may take, in seconds.
  moveFor: [0.1, 3],
};

/** How many words a text has. Every word limit is counted this way. */
export const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;
