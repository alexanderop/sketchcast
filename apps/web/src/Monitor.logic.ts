// Pure helpers of the program monitor: the timecode, the text an element of the picture shows and
// a draft with that text changed, the zoom region from a drag, and what to tell the frames when
// the owner's playhead or the shown version changes.
import type { DraftVideo, Picked, SceneData } from "./domain/Draft.ts";
import { LIMITS } from "@sketchcast/core/limits";
import { sceneAt, updateSceneAt } from "./domain/Draft.ts";
import { type Binding, isKey, KEYMAP } from "./keys.logic.ts";
import { type Order, recordsMove, stepStarts, type Timed } from "./Place.logic.ts";
import type { IconName } from "./ui/Icon.ts";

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
  // The frame around a block is picked and dragged, but it holds no text of its own.
  if (block === undefined || key === "") return undefined;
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

// The words of an item of a canvas. Its code is edited line by line, like a code block.
const accessItem = (
  scene: SceneData,
  id: string,
  key: string,
  line: number,
): Access | undefined => {
  const items = asArray(scene.items);
  const index = items.findIndex((item) => asRecord(item)?.id === id);
  const item = asRecord(items[index]);
  if (item === undefined || key === "") return undefined;
  // A shape without words gets them here; emptied, it has none again.
  const shape = item.is === "rect" || item.is === "ellipse";
  const put = (value: string): SceneData => ({
    ...scene,
    items: replaceAt(
      items,
      index,
      withKey(item, "text", shape && value === "" ? undefined : value),
    ),
  });
  return key === "code"
    ? {
        mono: true,
        get: () => lineOf(item.text, line),
        set: (value) => put(withLine(item.text, line, value)),
      }
    : { mono: false, get: () => text(item.text), set: put };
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
  if (kind === "item") return accessItem(scene, id, key, line);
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

/**
 * What a double-click on `edit` types into. A rect or an ellipse of a canvas is clicked on its
 * frame when it has no words yet, and its words are what is typed.
 */
export const typedEdit = (draft: DraftVideo, scene: number, edit: string): string => {
  const [kind, id, key] = edit.split(":");
  if (kind !== "item" || key !== undefined) return edit;
  const item = asArray(sceneAt(draft, scene)?.items)
    .map(asRecord)
    .find((each) => each?.id === id);
  return item?.is === "rect" || item?.is === "ellipse" ? `${edit}:text` : edit;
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

// Whether a scene holds the same in two drafts, which a change that rounds away leaves it.
export const sameScene = (before: DraftVideo, after: DraftVideo, scene: number): boolean =>
  before === after ||
  JSON.stringify(sceneAt(before, scene)) === JSON.stringify(sceneAt(after, scene));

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

interface Rect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

const between = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(value, Math.max(low, high)));

/**
 * Where the inline field sits over the element it edits, in pixels of the screen, and always
 * inside it. Words of several lines (`multi`) get a box as large as the text they replace; a line
 * of code or a name gets one line, centred on it.
 */
export const fieldBox = (
  box: Rect,
  size: number,
  screen: { readonly width: number; readonly height: number },
  multi = false,
): Rect & { readonly size: number } => {
  const font = Math.min(multi ? 48 : 34, Math.max(15, size));
  // One line of text, its padding and its border.
  const line = Math.round(font * 1.25 + 16);
  const width = Math.min(screen.width - 16, Math.max(260, box.width + (multi ? 28 : 40)));
  const height = multi
    ? Math.round(Math.min(screen.height - 16, Math.max(line, box.height + 20)))
    : line;
  return {
    left: Math.round(between(box.left + box.width / 2 - width / 2, 8, screen.width - width - 8)),
    top: Math.round(between(box.top + box.height / 2 - height / 2, 8, screen.height - height - 8)),
    width: Math.round(width),
    height,
    size: font,
  };
};

/**
 * How the picture is looked at: how large it is drawn, where 1 fits it to the screen, and the
 * point of the picture in the middle of the screen, as shares of it. A view of the editor only:
 * the script and the render never see it.
 */
export interface View {
  readonly zoom: number;
  readonly x: number;
  readonly y: number;
}

export const FIT: View = { zoom: 1, x: 0.5, y: 0.5 };
const ZOOM_RANGE = [0.25, 4] as const;
// The steps of the zoom buttons and keys.
const ZOOMS = [0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4];

/**
 * A view kept inside its limits: the zoom between a quarter and four times the fitted picture,
 * and a picture larger than the screen panned only as far as its edges. A picture that fits stays
 * in the middle.
 */
export const clampView = (view: View): View => {
  const zoom = Math.min(ZOOM_RANGE[1], Math.max(ZOOM_RANGE[0], view.zoom));
  if (zoom <= 1) return { zoom, x: 0.5, y: 0.5 };
  const half = 0.5 / zoom;
  const inside = (value: number) => Math.min(1 - half, Math.max(half, value));
  return { zoom, x: inside(view.x), y: inside(view.y) };
};

/** The view at another zoom, with the point of the picture under `at` (shares of the screen) kept there. */
export const zoomAt = (view: View, zoom: number, at: Share = { x: 0.5, y: 0.5 }): View => {
  // Kept to a thousandth, so a turn of the wheel lands on a zoom the percent shows as it is.
  const next = Math.round(Math.min(ZOOM_RANGE[1], Math.max(ZOOM_RANGE[0], zoom)) * 1000) / 1000;
  const point = { x: view.x + (at.x - 0.5) / view.zoom, y: view.y + (at.y - 0.5) / view.zoom };
  return clampView({
    zoom: next,
    x: point.x - (at.x - 0.5) / next,
    y: point.y - (at.y - 0.5) / next,
  });
};

/** The next step of the zoom in or out from where it stands. */
export const steppedZoom = (view: View, by: 1 | -1, at?: Share): View => {
  const next =
    by > 0
      ? (ZOOMS.find((zoom) => zoom > view.zoom + 0.001) ?? ZOOM_RANGE[1])
      : (ZOOMS.findLast((zoom) => zoom < view.zoom - 0.001) ?? ZOOM_RANGE[0]);
  return zoomAt(view, next, at);
};

/** The view moved by `dx` and `dy` shares of the screen, as when the picture is dragged along. */
export const pannedBy = (view: View, dx: number, dy: number): View =>
  clampView({ ...view, x: view.x - dx / view.zoom, y: view.y - dy / view.zoom });

// A turn of the wheel, as the picture reports it: in pixels of the screen it turned over.
export interface Wheel {
  readonly zoom: boolean;
  readonly x: number;
  readonly y: number;
  readonly dx: number;
  readonly dy: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The view after a turn of the wheel: with Ctrl or Cmd (and a pinch on a trackpad) it zooms
 * around the pointer, otherwise it pans a picture that is larger than the screen.
 */
export const wheeled = (view: View, wheel: Wheel): View => {
  if (wheel.zoom) return zoomAt(view, view.zoom * Math.exp(-wheel.dy / 200), wheel);
  return pannedBy(view, -wheel.dx / (wheel.width || 1), -wheel.dy / (wheel.height || 1));
};

export const sameView = (a: View, b: View) => a.zoom === b.zoom && a.x === b.x && a.y === b.y;

export const zoomPercent = (view: View) => `${Math.round(view.zoom * 100)}%`;

export type Frame = 0 | 1;

// What the page inside a frame understands (`packages/core/src/program.ts`).
export type FrameMessage =
  | { readonly type: "pause" }
  | {
      readonly type: "range";
      readonly start: number;
      readonly end: number;
      readonly repeat: boolean;
    }
  | { readonly type: "play" }
  | { readonly type: "seek"; readonly time: number }
  | { readonly type: "tool"; readonly tool: string }
  | { readonly type: "undo"; readonly places: ReadonlyArray<string> }
  | { readonly type: "sync" }
  | { readonly type: "record"; readonly until: number | null }
  | { readonly type: "snap"; readonly mode: SnapMode }
  | ({ readonly type: "nudge" } & Omit<Nudged, "count">)
  | ({ readonly type: "view" } & View)
  | { readonly type: "flash"; readonly scene: number; readonly marks: ReadonlyArray<string> }
  | ({ readonly type: "pick"; readonly also: ReadonlyArray<string> } & Picked);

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
  readonly range?: { readonly start: number; readonly end: number } | undefined;
  readonly repeat?: boolean | undefined;
  readonly picked: Picked | null;
  // The other things selected with the picked one, as places of its scene.
  readonly also: ReadonlyArray<string>;
  // What a press on the picture does: "select", or the kind of item it draws.
  readonly tool: string;
  // The drags the editor did not take up: the front frame undoes what it showed of each.
  readonly refused: Refused;
  // The arrow keys pressed on the selection: the front frame shows each at once.
  readonly nudged: Nudged;
  // How large the picture is drawn and which part of it shows. Both frames show the same.
  readonly view: View;
  // While moves are recorded, the second the sentence under the playhead ends: a drag plays the
  // picture on until then. `null` while a drag only places a thing.
  readonly record: number | null;
  // What a drag on the picture snaps to (`snapModeOf`).
  readonly snap: SnapMode;
  // The agent's last change, outlined by the front frame once, when its `id` is new.
  readonly flash: FlashState | null;
}

export interface FlashState {
  readonly id: number;
  readonly scene: number;
  readonly marks: ReadonlyArray<string>;
}

// The outline of the agent's change, when it is one the front frame was not told yet.
const flashOf = (before: FrameState | undefined, next: FrameState): ReadonlyArray<FrameMessage> =>
  next.flash !== null && next.flash.id !== before?.flash?.id
    ? [{ type: "flash", scene: next.flash.scene, marks: next.flash.marks }]
    : [];

/**
 * What a drag snaps to: nothing, the picture and the things on it, or those and the safe areas
 * too, which it snaps to only while their guides are shown.
 */
export type SnapMode = "off" | "on" | "safe";

export const snapModeOf = (snap: boolean, guides: Guides): SnapMode =>
  !snap ? "off" : guides === "off" ? "on" : "safe";

// How many drags the editor did not take up, and the things the last one was of.
export interface Refused {
  readonly count: number;
  readonly places: ReadonlyArray<string>;
}

// How many times the selection was pushed by a key, and the last push, as shares of the picture.
export interface Nudged {
  readonly count: number;
  readonly scene: number;
  readonly places: ReadonlyArray<string>;
  readonly dx: number;
  readonly dy: number;
}

const pickOf = (picked: Picked | null, also: ReadonlyArray<string>): FrameMessage => ({
  type: "pick",
  ...(picked ?? { scene: -1 }),
  also,
});
const samePick = (a: FrameState, b: FrameState) =>
  JSON.stringify([a.picked, a.also]) === JSON.stringify([b.picked, b.also]);

// What a page that just loaded in the back frame is told before it takes over, so it shows the
// playhead and the pick from its first frame on. The page answers `sync` once it did all that.
export const preparing = (frame: Frame, state: FrameState | undefined): ReadonlyArray<Post> => {
  const to = (message: FrameMessage): Post => ({ frame, message });
  if (state === undefined) return [to({ type: "sync" })];
  return [
    // The length known here is the old version's: the page keeps the playhead inside its own.
    to({ type: "seek", time: Math.max(0, state.time) }),
    ...(state.picked !== null ? [to(pickOf(state.picked, state.also))] : []),
    ...(state.tool !== "select" ? [to({ type: "tool", tool: state.tool })] : []),
    ...(sameView(state.view, FIT) ? [] : [to({ type: "view", ...state.view })]),
    ...(state.record === null ? [] : [to({ type: "record", until: state.record })]),
    ...(state.snap === "on" ? [] : [to({ type: "snap", mode: state.snap })]),
    to({ type: "sync" }),
  ];
};

// The page to load in the back frame. A frame loads only when its page changes, so a page the
// back frame already holds, as after a drag back to where a thing was, is made to differ.
export const backPage = (held: string, html: string, loading: boolean): string =>
  !loading && held === html ? `${html}<!-- again -->` : html;

// What to post to the frames when the state goes from `before` to `next`. `reported` holds the
// times the front frame itself reported since `before`: a playhead that is one of them came from
// the frame, so it is not sought again.
export const postsFor = (
  before: FrameState | undefined,
  next: FrameState,
  reported: ReadonlyArray<number>,
): ReadonlyArray<Post> => {
  const to = (message: FrameMessage): Post => ({ frame: next.front, message });
  const range = to({
    type: "range",
    start: next.range?.start ?? 0,
    end: next.range?.end ?? 0,
    repeat: next.repeat === true,
  });
  // A new version took over: the old frame stops, the new one picks up at the playhead.
  if (before === undefined || before.version !== next.version) {
    return [
      ...(before !== undefined && before.front !== next.front
        ? [{ frame: before.front, message: { type: "pause" } } as const]
        : []),
      to({ type: "seek", time: Math.min(next.total, next.time) }),
      ...(next.picked !== null ? [to(pickOf(next.picked, next.also))] : []),
      ...(next.tool !== "select" ? [to({ type: "tool", tool: next.tool })] : []),
      ...(sameView(next.view, FIT) ? [] : [to({ type: "view", ...next.view })]),
      ...(next.record === null ? [] : [to({ type: "record", until: next.record })]),
      ...(next.snap === "on" ? [] : [to({ type: "snap", mode: next.snap })]),
      ...flashOf(before, next).map(to),
      ...(next.range ? [range] : []),
      ...(next.playing ? [to({ type: "play" })] : []),
    ];
  }
  const posts: Array<Post> = [];
  if (
    before.range?.start !== next.range?.start ||
    before.range?.end !== next.range?.end ||
    before.repeat !== next.repeat
  )
    posts.push(range);
  const moved = next.time !== before.time && !reported.includes(next.time);
  if (moved) posts.push(to({ type: "seek", time: Math.min(next.total, Math.max(0, next.time)) }));
  if (!samePick(before, next)) posts.push(to(pickOf(next.picked, next.also)));
  if (next.tool !== before.tool) posts.push(to({ type: "tool", tool: next.tool }));
  if (next.refused.count !== before.refused.count)
    posts.push(to({ type: "undo", places: next.refused.places }));
  if (next.nudged.count !== before.nudged.count) {
    const { count: _, ...nudge } = next.nudged;
    posts.push(to({ type: "nudge", ...nudge }));
  }
  if (!sameView(next.view, before.view)) posts.push(to({ type: "view", ...next.view }));
  if (next.record !== before.record) posts.push(to({ type: "record", until: next.record }));
  if (next.snap !== before.snap) posts.push(to({ type: "snap", mode: next.snap }));
  posts.push(...flashOf(before, next).map(to));
  if (next.playing !== before.playing) posts.push(to({ type: next.playing ? "play" : "pause" }));
  return posts;
};

// The sentence of a scene the playhead is in, and how many seconds into it.
export const stepAt = (
  program: Timed | null,
  draft: DraftVideo,
  scene: number,
  time: number,
): { readonly step: number; readonly into: number } => {
  if (program === null) return { step: 0, into: 0 };
  const starts = stepStarts(
    program,
    draft.parts.flatMap((part) => part.scenes),
    scene,
  );
  // A move happens a moment before its sentence, so the picture of a step starts there too.
  const step = Math.max(
    0,
    starts.findLastIndex((start) => time >= start - 0.06),
  );
  return { step, into: Math.max(0, time - (starts[step] ?? 0)) };
};

// Where a drag recorded as a move may play the picture on to: the end of the sentence under the
// playhead, and no further than its moves may reach. `null` when a drag there places the thing
// instead: in the first moment of a scene, or in a scene without moves.
export const recordUntil = (
  program: Timed | null,
  draft: DraftVideo,
  scene: number,
  time: number,
): number | null => {
  const target = sceneAt(draft, scene);
  const timed = program?.scenes[scene];
  if (program === null || target === undefined || timed === undefined) return null;
  if (target.type !== "canvas" && target.type !== "blocks") return null;
  const { step, into } = stepAt(program, draft, scene, time);
  if (!recordsMove(step, into)) return null;
  const starts = stepStarts(
    program,
    draft.parts.flatMap((part) => part.scenes),
    scene,
  );
  const start = starts[step] ?? timed.start;
  const end = starts[step + 1] ?? timed.start + (timed.duration ?? 0);
  return Math.min(end, start + LIMITS.moveAfter + LIMITS.moveFor[1]!);
};

// The tools of working on a canvas by hand, in the order of their buttons. The number keys pick
// them in this order too.
export const TOOLS: ReadonlyArray<readonly [tool: string, icon: IconName, label: string]> = [
  ["select", "select", "Select and move"],
  ["rect", "rect", "Draw a box"],
  ["ellipse", "ellipse", "Draw an ellipse"],
  ["line", "line", "Draw a line"],
  ["arrow", "arrow", "Draw an arrow"],
  ["pen", "pen", "Draw freehand"],
  ["text", "text", "Place a text"],
  ["code", "code", "Place code"],
  ["image", "image", "Place a picture from the media panel"],
];

// The last tool draws nothing: it opens the media panel, whose pictures are clicked or dragged
// onto the board.
export const IMAGE_TOOL = "image";

// A key as the document hears it.
export interface PressedKey {
  readonly key: string;
  readonly shift: boolean;
  readonly ctrl: boolean;
  readonly meta: boolean;
  readonly alt: boolean;
  readonly composing: boolean;
  readonly editable: boolean;
  readonly modal?: boolean | undefined;
  readonly defaultPrevented?: boolean | undefined;
}

// What the picture can do by key right now.
export interface KeyContext {
  readonly canvas: boolean;
  readonly selected: boolean;
  // Whether the selection can be pushed: blocks of a tall picture stay where the layout puts them.
  readonly movable: boolean;
  readonly canPaste: boolean;
  readonly tool: string;
  // Whether things can be worked on by hand: a canvas or a blocks scene that stands still. The
  // zoom keys work on every picture. True when left out.
  readonly hand?: boolean;
}

export type PictureKey =
  | { readonly do: "tool"; readonly tool: string }
  | { readonly do: "nudge"; readonly dx: number; readonly dy: number }
  | { readonly do: "escape" }
  | { readonly do: "copy" }
  | { readonly do: "paste" }
  | { readonly do: "duplicate" }
  | { readonly do: "selectAll" }
  | { readonly do: "order"; readonly order: Order }
  | { readonly do: "zoom"; readonly by: 1 | -1 | 0 }
  | { readonly do: "guides" };

// The direction of each arrow. Which arrows push, and with which modifiers, is in the table.
const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

const PICTURE = KEYMAP.picture;

/**
 * What a key does to the picture, or `undefined` when it is not the picture's and goes on to the
 * editor's own keys. The keys are the table's (`KEYMAP.picture` in keys.logic.ts). A key typed
 * into a field is never the picture's, so copying and pasting words keeps working there. An arrow
 * pushes the selection by a pixel, ten with Shift.
 */
export const pictureKey = (pressed: PressedKey, at: KeyContext): PictureKey | undefined => {
  if (pressed.editable || pressed.composing || pressed.modal || pressed.defaultPrevented)
    return undefined;
  const is = (binding: Binding) => isKey(binding, pressed);
  if (is(PICTURE.zoomIn)) return { do: "zoom", by: 1 };
  if (is(PICTURE.zoomOut)) return { do: "zoom", by: -1 };
  if (is(PICTURE.fit)) return { do: "zoom", by: 0 };
  if (is(PICTURE.guides)) return { do: "guides" };
  if (at.hand === false) return undefined;
  const arrow = ARROWS[pressed.key];
  const ten = is(PICTURE.nudgeTen);
  if (arrow && (ten || is(PICTURE.nudge)) && at.selected && at.movable) {
    const step = ten ? 10 : 1;
    return { do: "nudge", dx: arrow[0] * step, dy: arrow[1] * step };
  }
  if (is(PICTURE.escape)) return at.tool !== "select" || at.selected ? { do: "escape" } : undefined;
  if (!at.canvas) return undefined;
  if (is(PICTURE.tool) || is(PICTURE.imageTool)) {
    const tool = TOOLS[Number(pressed.key) - 1];
    return tool && { do: "tool", tool: tool[0] };
  }
  if (at.selected) {
    if (is(PICTURE.front)) return { do: "order", order: "front" };
    if (is(PICTURE.back)) return { do: "order", order: "back" };
    if (is(PICTURE.forward)) return { do: "order", order: "forward" };
    if (is(PICTURE.backward)) return { do: "order", order: "backward" };
    if (is(PICTURE.copy)) return { do: "copy" };
    if (is(PICTURE.duplicate)) return { do: "duplicate" };
  }
  if (is(PICTURE.paste) && at.canPaste) return { do: "paste" };
  if (is(PICTURE.selectAll)) return { do: "selectAll" };
  return undefined;
};

/**
 * The guides over the picture, which G steps through: none, the safe boxes (with a Short's title
 * and captions), and those with a grid. The editor's view only: never in the page that is rendered.
 */
export type Guides = "off" | "safe" | "grid";

export const nextGuides = (guides: Guides): Guides =>
  guides === "off" ? "safe" : guides === "safe" ? "grid" : "off";

/** Where the picture is on the screen under a view, as shares of the screen: the guides follow it. */
export const pictureBox = (view: View): { x: number; y: number; w: number; h: number } => ({
  x: 0.5 - view.x * view.zoom,
  y: 0.5 - view.y * view.zoom,
  w: view.zoom,
  h: view.zoom,
});

// The grid's cells are 120 pixels of the picture: 16 by 9 on the wide one, 9 by 16 on the tall.
export const gridOf = (tall: boolean) =>
  tall ? { columns: 9, rows: 16 } : { columns: 16, rows: 9 };

/**
 * A run of pushes by the arrows: the scene as it was before the first, the pixels pushed since,
 * and the scene the last push made. Each push is worked out from the first scene with the whole
 * run's pixels, so the rounding of a place happens once and ten pushes are ten whole pixels.
 */
export interface NudgeRun {
  readonly scene: number;
  readonly places: ReadonlyArray<string>;
  readonly time: number;
  readonly base: SceneData;
  readonly last: SceneData;
  readonly dx: number;
  readonly dy: number;
}

/**
 * Where the next push starts: from the run's first scene with the pixels added, when the push goes
 * on with the same things in the same scene at the same moment and nothing else changed it since;
 * otherwise from the scene as it is now, as a new run.
 */
export const nudgeFrom = (
  run: NudgeRun | null,
  at: {
    readonly scene: number;
    readonly places: ReadonlyArray<string>;
    readonly time: number;
    readonly current: SceneData;
  },
  dx: number,
  dy: number,
): { readonly base: SceneData; readonly dx: number; readonly dy: number } => {
  const goesOn =
    run !== null &&
    run.scene === at.scene &&
    run.time === at.time &&
    run.places.join("\n") === at.places.join("\n") &&
    JSON.stringify(run.last) === JSON.stringify(at.current);
  return goesOn
    ? { base: run.base, dx: run.dx + dx, dy: run.dy + dy }
    : { base: at.current, dx, dy };
};
