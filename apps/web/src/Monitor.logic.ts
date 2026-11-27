// Pure helpers of the program monitor: the timecode, the text an element of the picture shows and
// a draft with that text changed, the zoom region from a drag, and what to tell the frames when
// the owner's playhead or the shown version changes.
import type { DraftVideo, Picked, SceneData } from "./domain/Draft.ts";
import { sceneAt, updateSceneAt } from "./domain/Draft.ts";

const FPS = 30;

// Where a screenshot sits inside the 1920 x 1080 picture, as shares of it.
export const SHOT = { left: 160 / 1920, top: 90 / 1080, width: 1600 / 1920, height: 900 / 1080 };

export const timecode = (seconds: number): string => {
  const frame = Math.round(seconds * FPS);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(Math.floor(frame / FPS / 60))}:${two(Math.floor(frame / FPS) % 60)}:${two(frame % FPS)}`;
};

type Fields = Readonly<Record<string, unknown>>;

const asRecord = (value: unknown): Fields | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Fields)
    : undefined;
const asArray = (value: unknown): ReadonlyArray<unknown> => (Array.isArray(value) ? value : []);
const text = (value: unknown): string =>
  value === undefined || value === null ? "" : String(value);

// A copy of `record` with `key` set, or without it for `undefined`.
const withKey = <T extends Fields>(record: T, key: string, value: unknown): T => {
  if (value !== undefined) return { ...record, [key]: value };
  const { [key]: _dropped, ...rest } = record;
  return rest as T;
};

const lineOf = (code: unknown, line: number) => text(code).split("\n")[line - 1] ?? "";
const withLine = (code: unknown, line: number, value: string) => {
  const lines = text(code).split("\n");
  lines[line - 1] = value;
  return lines.join("\n");
};
const replaceAt = <T>(list: ReadonlyArray<T>, index: number, value: T): ReadonlyArray<T> =>
  list.map((each, i) => (i === index ? value : each));

// One editable piece of a scene: how it reads, and the scene with it changed.
interface Access {
  readonly mono: boolean;
  readonly get: () => string;
  readonly set: (value: string) => SceneData;
}

// The nodes of a diagram, from its rows: a row is a list of nodes or `{ nodes }`.
const nodeRows = (scene: SceneData) =>
  asArray(scene.rows).map((row) => (Array.isArray(row) ? row : asArray(asRecord(row)?.nodes)));

const withNode = (scene: SceneData, id: string, change: (node: Fields) => Fields): SceneData => ({
  ...scene,
  rows: asArray(scene.rows).map((row) => {
    const swap = (nodes: ReadonlyArray<unknown>) =>
      nodes.map((node) => (asRecord(node)?.id === id ? change(asRecord(node)!) : node));
    if (Array.isArray(row)) return swap(row);
    const record = asRecord(row);
    return record === undefined ? row : { ...record, nodes: swap(asArray(record.nodes)) };
  }),
});

const accessBlock = (
  scene: SceneData,
  id: string,
  key: string,
  line: number,
): Access | undefined => {
  const blocks = asArray(scene.blocks);
  const index = blocks.findIndex((block) => asRecord(block)?.id === id);
  const block = asRecord(blocks[index]);
  if (block === undefined) return undefined;
  const put = (next: Fields): SceneData => ({ ...scene, blocks: replaceAt(blocks, index, next) });
  if (key === "code")
    return {
      mono: true,
      get: () => lineOf(block.code, line),
      set: (value) => put({ ...block, code: withLine(block.code, line, value) }),
    };
  // A row of a list, a terminal or a file tree. A chart shows the label of its bar.
  if (key === "items" || key === "lines") {
    const rows = asArray(block[key]);
    return {
      mono: true,
      get: () => text(rows[line - 1]),
      set: (value) => put({ ...block, [key]: replaceAt(rows, line - 1, value) }),
    };
  }
  if (key === "bars") {
    const bars = asArray(block.bars);
    const bar = asRecord(bars[line - 1]) ?? {};
    return {
      mono: true,
      get: () => text(bar.label),
      set: (value) => put({ ...block, bars: replaceAt(bars, line - 1, { ...bar, label: value }) }),
    };
  }
  return {
    mono: block.style === "mono",
    get: () => text(block.text),
    set: (value) => put({ ...block, text: value }),
  };
};

const access = (scene: SceneData, edit: string, line = 1): Access | undefined => {
  const [kind, id = "", key = ""] = edit.split(":");
  if (kind === "code")
    return {
      mono: true,
      get: () => lineOf(scene.code, line),
      set: (value) => ({ ...scene, code: withLine(scene.code, line, value) }),
    };
  if (kind === "block") return accessBlock(scene, id, key, line);
  if (kind === "node") {
    const node = nodeRows(scene)
      .flat()
      .map(asRecord)
      .find((each) => each?.id === id);
    return (
      node && {
        mono: false,
        get: () => text(node[key]),
        set: (value) =>
          withNode(scene, id, (each) =>
            withKey(each, key, key === "sub" && !value ? undefined : value),
          ),
      }
    );
  }
  if (kind === "line") {
    const lines = asArray(scene.lines);
    const index = lines.findIndex((each) => {
      const record = asRecord(each);
      return record !== undefined && `${text(record.from)}-${text(record.to)}` === id;
    });
    const found = asRecord(lines[index]);
    return (
      found && {
        mono: false,
        get: () => text(found.label),
        set: (value) => ({
          ...scene,
          lines: replaceAt(lines, index, withKey(found, "label", value || undefined)),
        }),
      }
    );
  }
  if (edit === "verdict.text") {
    const verdict = asRecord(scene.verdict) ?? {};
    return {
      mono: false,
      get: () => text(verdict.text),
      set: (value) => ({ ...scene, verdict: { ...verdict, text: value } }),
    };
  }
  if (edit === "text" || edit === "label" || edit === "title" || edit === "kicker")
    return {
      mono: scene.type === "keyword",
      get: () => text(scene[edit]),
      set: (value) => withKey(scene, edit, value || (edit === "text" ? "" : undefined)),
    };
  return undefined;
};

// What the element with `data-edit="<edit>"` (and `data-line`) on the picture shows, or
// `undefined` when it is not something the script holds as text.
export const readField = (
  draft: DraftVideo,
  scene: number,
  edit: string,
  line?: number,
): { readonly value: string; readonly mono: boolean } | undefined => {
  const target = sceneAt(draft, scene);
  const found = target && access(target, edit, line);
  return found && { value: found.get(), mono: found.mono };
};

// The draft with that element's text changed. A field it cannot reach leaves the draft as it was.
export const writeField = (
  draft: DraftVideo,
  scene: number,
  edit: string,
  line: number | undefined,
  value: string,
): DraftVideo =>
  updateSceneAt(draft, scene, (target) => access(target, edit, line)?.set(value) ?? target);

export interface Share {
  readonly x: number;
  readonly y: number;
}
export interface Region {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const round = (value: number) => Math.round(value * 1000) / 1000;

// The zoom region between where a drag started and where the pointer is, or `undefined` while it
// is too small to mean anything.
export const regionBetween = (from: Share, to: Share): Region | undefined => {
  const w = Math.abs(to.x - from.x);
  const h = Math.abs(to.y - from.y);
  return w > 0.03 && h > 0.03
    ? {
        x: round(Math.min(to.x, from.x)),
        y: round(Math.min(to.y, from.y)),
        w: round(w),
        h: round(h),
      }
    : undefined;
};

// Where the inline field sits over the element it edits, in pixels of the screen.
export const fieldBox = (
  box: {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
  },
  size: number,
  screenWidth: number,
) => {
  const width = Math.max(260, box.width + 40);
  return {
    left: Math.max(8, Math.min(box.left + box.width / 2 - width / 2, screenWidth - width - 8)),
    top: box.top + box.height / 2,
    width,
    size: Math.min(34, Math.max(15, size)),
  };
};

export type Frame = 0 | 1;

// What the page inside a frame understands (`packages/core/src/program.ts`).
export type FrameMessage =
  | { readonly type: "pause" }
  | { readonly type: "play" }
  | { readonly type: "seek"; readonly time: number }
  | ({ readonly type: "pick" } & Picked);

export interface Post {
  readonly frame: Frame;
  readonly message: FrameMessage;
}

// What the frames are told to follow: the front frame, which version it shows (a count of
// take-overs), that version's length, and the owner's playhead, playback and pick.
export interface FrameState {
  readonly front: Frame;
  readonly version: number;
  readonly total: number;
  readonly time: number;
  readonly playing: boolean;
  readonly picked: Picked | null;
}

const pickOf = (picked: Picked | null): FrameMessage => ({
  type: "pick",
  ...(picked ?? { scene: -1 }),
});
const samePick = (a: Picked | null, b: Picked | null) => JSON.stringify(a) === JSON.stringify(b);

// What to post to the frames when the state goes from `before` to `next`. `reported` holds the
// times the front frame itself reported since `before`: a playhead that is one of them came from
// the frame, so it is not sought again.
export const postsFor = (
  before: FrameState | undefined,
  next: FrameState,
  reported: ReadonlyArray<number>,
): ReadonlyArray<Post> => {
  const to = (message: FrameMessage): Post => ({ frame: next.front, message });
  // A new version took over: the old frame stops, the new one picks up at the playhead.
  if (before === undefined || before.version !== next.version) {
    return [
      ...(before !== undefined && before.front !== next.front
        ? [{ frame: before.front, message: { type: "pause" } } as const]
        : []),
      to({ type: "seek", time: Math.min(next.total, next.time) }),
      ...(next.picked !== null ? [to(pickOf(next.picked))] : []),
      ...(next.playing ? [to({ type: "play" })] : []),
    ];
  }
  const posts: Array<Post> = [];
  const moved = next.time !== before.time && !reported.includes(next.time);
  if (moved) posts.push(to({ type: "seek", time: Math.min(next.total, Math.max(0, next.time)) }));
  if (!samePick(before.picked, next.picked)) posts.push(to(pickOf(next.picked)));
  if (next.playing !== before.playing) posts.push(to({ type: next.playing ? "play" : "pause" }));
  return posts;
};
