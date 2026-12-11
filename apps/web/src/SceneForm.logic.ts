// Every edit the scene form makes, as a pure function from the scene to the new scene. The draft
// may be half filled in, so each one reads its fields loosely and never throws.
import { fieldOf, setField, type SceneData } from "./domain/Draft.ts";
import { LIMITS, wordsIn } from "./scenes.ts";

/** How long a sentence is against the most words one may have, in words a reader takes in. */
export const wordCountOf = (say: string) => {
  const words = wordsIn(say);
  return {
    over: words > LIMITS.sayWords,
    text: `${words} of ${LIMITS.sayWords} words`,
    title: `A sentence has at most ${LIMITS.sayWords} words, so it fits one breath`,
  };
};

export const LANGS = ["ts", "js", "vue", "vue-html", "html", "css", "json", "bash"] as const;

export interface SketchNode {
  readonly id: string;
  readonly text: string;
  readonly sub?: string;
  readonly box?: boolean;
  readonly accent?: boolean;
}
// A row is stored as a list of nodes, or as `{ nodes }` with settings of its own.
type SketchRow = ReadonlyArray<SketchNode> | { readonly nodes: ReadonlyArray<SketchNode> };
export interface SketchLine {
  readonly from: string;
  readonly to: string;
  readonly label?: string;
  readonly arrow?: boolean;
}
export interface SketchStep {
  readonly say: string;
  readonly show: ReadonlyArray<string>;
}
export interface Region {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const arrayOf = <T>(value: unknown): ReadonlyArray<T> =>
  Array.isArray(value) ? (value as ReadonlyArray<T>) : [];

export const textOf = (scene: SceneData, key: string): string => {
  const value = fieldOf(scene, key);
  return typeof value === "string" ? value : "";
};

// A text field. An optional one (`kicker`, `label`) is dropped when it is emptied.
export const setText = (
  scene: SceneData,
  key: string,
  value: string,
  optional = false,
): SceneData => setField(scene, key, optional && value === "" ? undefined : value);

export const codeLinesOf = (scene: SceneData): ReadonlyArray<string> =>
  String(fieldOf(scene, "code") ?? "").split("\n");

export const focusLinesOf = (scene: SceneData): ReadonlyArray<number> =>
  arrayOf<number>(fieldOf(scene, "focus"));

export const toggleFocusLine = (scene: SceneData, line: number): SceneData => {
  const focus = new Set(focusLinesOf(scene));
  if (!focus.delete(line)) focus.add(line);
  return setField(scene, "focus", focus.size ? [...focus].sort((a, b) => a - b) : undefined);
};

export interface Verdict {
  readonly ok: boolean;
  readonly text: string;
}
export const verdictOf = (scene: SceneData): Verdict | undefined => {
  const verdict = fieldOf(scene, "verdict");
  return typeof verdict === "object" && verdict !== null ? (verdict as Verdict) : undefined;
};

export const chooseVerdict = (scene: SceneData, choice: "none" | "ok" | "no"): SceneData =>
  setField(
    scene,
    "verdict",
    choice === "none"
      ? undefined
      : { ok: choice === "ok", text: verdictOf(scene)?.text ?? "say it in four words" },
  );

export const setVerdictText = (scene: SceneData, text: string): SceneData => {
  const verdict = verdictOf(scene);
  return verdict ? setField(scene, "verdict", { ...verdict, text }) : scene;
};

// The zoom of a screenshot scene, when it has one.
export const regionOf = (scene: SceneData): Region | undefined => {
  const focus = fieldOf(scene, "focus");
  return typeof focus === "object" && focus !== null && !Array.isArray(focus)
    ? (focus as Region)
    : undefined;
};

const round = (value: number) => Math.round(value * 1000) / 1000;

// The region between where a drag started and where it is now, both as shares of the image. A
// tiny rectangle is a click, not a region.
export const regionBetween = (
  start: { readonly x: number; readonly y: number },
  now: { readonly x: number; readonly y: number },
): Region | undefined => {
  const w = Math.abs(now.x - start.x);
  const h = Math.abs(now.y - start.y);
  if (w <= 0.03 || h <= 0.03) return undefined;
  return {
    x: round(Math.min(now.x, start.x)),
    y: round(Math.min(now.y, start.y)),
    w: round(w),
    h: round(h),
  };
};

// The recording plays from here. Zero is the start, so the key goes.
export const trimClip = (scene: SceneData, seconds: number): SceneData =>
  setField(scene, "from", seconds || undefined);

// Filmed footage of the owner keeps its sound and plays from its start.
export const filmedClip = (scene: SceneData): SceneData =>
  setField(setField(scene, "sound", true), "from", undefined);

export const setFlag = (scene: SceneData, key: string, checked: boolean): SceneData =>
  setField(scene, key, checked || undefined);

const rowNodes = (row: SketchRow): ReadonlyArray<SketchNode> =>
  Array.isArray(row) ? row : (row as { nodes: ReadonlyArray<SketchNode> }).nodes;
const withRowNodes = (row: SketchRow, nodes: ReadonlyArray<SketchNode>): SketchRow =>
  Array.isArray(row) ? nodes : { ...row, nodes };

export const rowsOf = (scene: SceneData): ReadonlyArray<ReadonlyArray<SketchNode>> =>
  arrayOf<SketchRow>(fieldOf(scene, "rows")).map(rowNodes);
export const nodesOf = (scene: SceneData): ReadonlyArray<SketchNode> => rowsOf(scene).flat();
export const linesOf = (scene: SceneData): ReadonlyArray<SketchLine> =>
  arrayOf<SketchLine>(fieldOf(scene, "lines"));
export const sketchStepsOf = (scene: SceneData): ReadonlyArray<SketchStep> =>
  (scene.steps ?? []).map((step) => ({ ...step, show: arrayOf<string>(step["show"]) }));
export const lineId = (line: SketchLine) => `${line.from}-${line.to}`;

const withRows = (scene: SceneData, change: (rows: ReadonlyArray<SketchRow>) => unknown) =>
  setField(scene, "rows", change(arrayOf<SketchRow>(fieldOf(scene, "rows"))));
const withSteps = (scene: SceneData, change: (steps: ReadonlyArray<SketchStep>) => unknown) =>
  setField(scene, "steps", change(sketchStepsOf(scene)));
const showIn = (steps: ReadonlyArray<SketchStep>, at: number, id: string) =>
  steps.map((step, i) => (i === at ? { ...step, show: [...step.show, id] } : step));

const freeNodeId = (scene: SceneData) => {
  const nodes = nodesOf(scene);
  let n = nodes.length + 1;
  while (nodes.some((node) => node.id === `n${n}`)) n++;
  return `n${n}`;
};

// A new node has to be drawn by some step, or the check rejects the diagram: the last one draws it.
export const addNode = (scene: SceneData, row: number): SceneData => {
  const id = freeNodeId(scene);
  const added = withRows(scene, (rows) =>
    rows.map((each, r) =>
      r === row ? withRowNodes(each, [...rowNodes(each), { id, text: "New" }]) : each,
    ),
  );
  return withSteps(added, (steps) => showIn(steps, steps.length - 1, id));
};

export const addRow = (scene: SceneData): SceneData => {
  const rows = withRows(scene, (rows) => [...rows, []]);
  return addNode(rows, rowsOf(rows).length - 1);
};

export const removeNode = (scene: SceneData, id: string): SceneData => {
  const gone = (shown: string) =>
    shown === id || shown.startsWith(`${id}-`) || shown.endsWith(`-${id}`);
  const rows = withRows(scene, (rows) =>
    rows
      .map((row) =>
        withRowNodes(
          row,
          rowNodes(row).filter((node) => node.id !== id),
        ),
      )
      .filter((row) => rowNodes(row).length),
  );
  const lines = setField(
    rows,
    "lines",
    linesOf(rows).filter((line) => line.from !== id && line.to !== id),
  );
  return withSteps(lines, (steps) =>
    steps.map((step) => ({ ...step, show: step.show.filter((shown) => !gone(shown)) })),
  );
};

// Renames a node everywhere it is used: in lines and in the steps that draw it. A name that is
// empty or taken changes nothing.
export const renameNode = (scene: SceneData, from: string, to: string): SceneData => {
  const id = to.trim().replace(/[^\w]/g, "");
  if (!id || id === from || nodesOf(scene).some((node) => node.id === id)) return scene;
  const swap = (value: string) =>
    value
      .split("-")
      .map((part) => (part === from ? id : part))
      .join("-");
  const rows = withRows(scene, (rows) =>
    rows.map((row) =>
      withRowNodes(
        row,
        rowNodes(row).map((node) => (node.id === from ? { ...node, id } : node)),
      ),
    ),
  );
  const lines =
    fieldOf(rows, "lines") === undefined
      ? rows
      : setField(
          rows,
          "lines",
          linesOf(rows).map((line) => ({
            ...line,
            from: line.from === from ? id : line.from,
            to: line.to === from ? id : line.to,
          })),
        );
  return withSteps(lines, (steps) => steps.map((step) => ({ ...step, show: step.show.map(swap) })));
};

// One field of a node; an emptied `sub` and an unchecked flag go away.
export const setNodeField = (
  scene: SceneData,
  id: string,
  key: "text" | "sub" | "box" | "accent",
  value: string | boolean,
): SceneData =>
  withRows(scene, (rows) =>
    rows.map((row) =>
      withRowNodes(
        row,
        rowNodes(row).map((node) => {
          if (node.id !== id) return node;
          const next = { ...node, [key]: value } as Record<string, unknown>;
          if (key !== "text" && (value === "" || value === false)) delete next[key];
          return next as unknown as SketchNode;
        }),
      ),
    ),
  );

export const addLine = (scene: SceneData): SceneData => {
  const [a, b] = nodesOf(scene);
  if (!a || !b) return scene;
  const line = { from: a.id, to: b.id };
  const lines = setField(scene, "lines", [...linesOf(scene), line]);
  return withSteps(lines, (steps) => showIn(steps, steps.length - 1, lineId(line)));
};

// Moves one end of a line. The steps that drew it draw it under its new id.
export const changeLineEnd = (
  scene: SceneData,
  index: number,
  end: "from" | "to",
  to: string,
): SceneData => {
  const line = linesOf(scene)[index];
  if (!line) return scene;
  const next = { ...line, [end]: to };
  const lines = setField(
    scene,
    "lines",
    linesOf(scene).map((each, i) => (i === index ? next : each)),
  );
  return withSteps(lines, (steps) =>
    steps.map((step) => ({
      ...step,
      show: step.show.map((id) => (id === lineId(line) ? lineId(next) : id)),
    })),
  );
};

export const setLineField = (
  scene: SceneData,
  index: number,
  key: "label" | "arrow",
  value: string | boolean,
): SceneData =>
  setField(
    scene,
    "lines",
    linesOf(scene).map((line, i) => {
      if (i !== index) return line;
      const next = { ...line, [key]: value } as Record<string, unknown>;
      if (key === "label" && value === "") delete next[key];
      return next as unknown as SketchLine;
    }),
  );

export const removeLine = (scene: SceneData, index: number): SceneData => {
  const line = linesOf(scene)[index];
  if (!line) return scene;
  const lines = setField(
    scene,
    "lines",
    linesOf(scene).filter((_, i) => i !== index),
  );
  return withSteps(lines, (steps) =>
    steps.map((step) => ({ ...step, show: step.show.filter((id) => id !== lineId(line)) })),
  );
};

// Each node and line is drawn by exactly one step, so picking a step moves it there.
export const drawIn = (scene: SceneData, at: number, id: string): SceneData =>
  withSteps(scene, (steps) =>
    steps.map((step, i) => {
      const show = step.show.filter((shown) => shown !== id);
      return { ...step, show: i === at ? [...show, id] : show };
    }),
  );

export const setStepSay = (scene: SceneData, at: number, say: string): SceneData =>
  setField(
    scene,
    "steps",
    (scene.steps ?? []).map((step, i) => (i === at ? { ...step, say } : step)),
  );

export const addSketchStep = (scene: SceneData): SceneData =>
  withSteps(scene, (steps) => [...steps, { show: [], say: "Say what appears now." }]);

// What the removed step drew moves to the step before it, so nothing is left undrawn.
export const removeSketchStep = (scene: SceneData, at: number): SceneData =>
  withSteps(scene, (steps) => {
    const removed = steps[at];
    if (!removed) return steps;
    const rest = steps.filter((_, i) => i !== at);
    const target = Math.max(0, at - 1);
    return rest.map((step, i) =>
      i === target ? { ...step, show: [...step.show, ...removed.show] } : step,
    );
  });

// For a code textarea: where line `line` (from 1) starts and ends in `text`.
export const lineRange = (text: string, line: number): readonly [number, number] => {
  const lines = text.split("\n");
  const start = lines.slice(0, line - 1).reduce((sum, each) => sum + each.length + 1, 0);
  return [start, start + (lines[line - 1]?.length ?? 0)];
};

// A scene of several pictures under one sentence. Each picture is an image or a recording.
export interface CutData {
  readonly image?: string;
  readonly video?: string;
  readonly on?: string;
  readonly caption?: string;
  readonly tag?: string;
  readonly [key: string]: unknown;
}

export const cutsOf = (scene: SceneData): ReadonlyArray<CutData> => {
  const cuts = fieldOf(scene, "cuts");
  return Array.isArray(cuts) ? (cuts as ReadonlyArray<CutData>) : [];
};

const withCuts = (scene: SceneData, cuts: ReadonlyArray<CutData>): SceneData =>
  setField(scene, "cuts", cuts);

/** One text of a picture. Emptied, it goes away. */
export const setCutText = (
  scene: SceneData,
  index: number,
  key: "on" | "caption" | "tag",
  value: string,
): SceneData =>
  withCuts(
    scene,
    cutsOf(scene).map((cut, at) => {
      if (at !== index) return cut;
      const { [key]: _dropped, ...rest } = cut;
      return value === "" ? rest : { ...rest, [key]: value };
    }),
  );

/** The file a picture shows. A recording cannot zoom, so a picture that becomes one loses it. */
export const setCutFile = (scene: SceneData, index: number, path: string): SceneData =>
  withCuts(
    scene,
    cutsOf(scene).map((cut, at) => {
      if (at !== index) return cut;
      const { image: _image, video: _video, zoom, ...rest } = cut;
      return path.startsWith("clips/")
        ? { video: path, ...rest }
        : { image: path, ...rest, ...(zoom === undefined ? {} : { zoom }) };
    }),
  );

export const addCut = (scene: SceneData, shots: ReadonlyArray<string>): SceneData =>
  withCuts(scene, [...cutsOf(scene), { image: shots[0] ? `shots/${shots[0]}` : "" }]);

/** The first picture is there from the start, so the one that moves up loses its word. */
export const removeCut = (scene: SceneData, index: number): SceneData =>
  withCuts(
    scene,
    cutsOf(scene)
      .filter((_, at) => at !== index)
      .map((cut, at) => {
        if (at !== 0) return cut;
        const { on: _dropped, ...rest } = cut;
        return rest;
      }),
  );
