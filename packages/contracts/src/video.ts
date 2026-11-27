import * as Schema from "effect/Schema";

// Field order is the order keys are written to script.json, so it follows how scripts are
// written by hand: the type first, what is said last.

const Spoken = {
  say: Schema.String,
  // `speak` overrides how the voice pronounces `say`.
  speak: Schema.optionalKey(Schema.String),
};

const Kicker = Schema.optionalKey(Schema.String);

export const Verdict = Schema.Struct({ ok: Schema.Boolean, text: Schema.String });
export interface Verdict extends Schema.Schema.Type<typeof Verdict> {}

export const KeywordScene = Schema.Struct({
  type: Schema.tag("keyword"),
  kicker: Kicker,
  text: Schema.String,
  ...Spoken,
});
export interface KeywordScene extends Schema.Schema.Type<typeof KeywordScene> {}

export const StatementScene = Schema.Struct({
  type: Schema.tag("statement"),
  kicker: Kicker,
  text: Schema.String,
  ...Spoken,
});
export interface StatementScene extends Schema.Schema.Type<typeof StatementScene> {}

export const CodeScene = Schema.Struct({
  type: Schema.tag("code"),
  lang: Schema.String,
  code: Schema.String,
  // Lines that stay bright, counted from 1.
  focus: Schema.optionalKey(Schema.Array(Schema.Number)),
  verdict: Schema.optionalKey(Verdict),
  ...Spoken,
});
export interface CodeScene extends Schema.Schema.Type<typeof CodeScene> {}

export const SketchNode = Schema.Struct({
  id: Schema.String,
  text: Schema.String,
  sub: Schema.optionalKey(Schema.String),
  box: Schema.optionalKey(Schema.Boolean),
  accent: Schema.optionalKey(Schema.Boolean),
});
export interface SketchNode extends Schema.Schema.Type<typeof SketchNode> {}

export const SketchRow = Schema.Struct({
  label: Schema.optionalKey(Schema.String),
  nodes: Schema.Array(SketchNode),
});
export interface SketchRow extends Schema.Schema.Type<typeof SketchRow> {}

export const SketchLine = Schema.Struct({
  from: Schema.String,
  to: Schema.String,
  arrow: Schema.optionalKey(Schema.Boolean),
  curve: Schema.optionalKey(Schema.Boolean),
  label: Schema.optionalKey(Schema.String),
});
export interface SketchLine extends Schema.Schema.Type<typeof SketchLine> {}

export const SketchStep = Schema.Struct({
  // Node ids, and `from-to` for a line.
  show: Schema.Array(Schema.String),
  ...Spoken,
});
export interface SketchStep extends Schema.Schema.Type<typeof SketchStep> {}

export const SketchScene = Schema.Struct({
  type: Schema.tag("sketch"),
  title: Schema.optionalKey(Schema.String),
  rows: Schema.Array(Schema.Union([SketchRow, Schema.Array(SketchNode)])),
  lines: Schema.optionalKey(Schema.Array(SketchLine)),
  steps: Schema.Array(SketchStep),
});
export interface SketchScene extends Schema.Schema.Type<typeof SketchScene> {}

// Shares of the image: 0 is the left or top edge, 1 the right or bottom.
export const Focus = Schema.Struct({
  x: Schema.Number,
  y: Schema.Number,
  w: Schema.Number,
  h: Schema.Number,
});
export interface Focus extends Schema.Schema.Type<typeof Focus> {}

export const ShotScene = Schema.Struct({
  type: Schema.tag("shot"),
  image: Schema.String,
  focus: Schema.optionalKey(Focus),
  label: Schema.optionalKey(Schema.String),
  ...Spoken,
});
export interface ShotScene extends Schema.Schema.Type<typeof ShotScene> {}

export const ClipScene = Schema.Struct({
  type: Schema.tag("clip"),
  video: Schema.String,
  from: Schema.optionalKey(Schema.Number),
  label: Schema.optionalKey(Schema.String),
  // Filmed footage keeps its own sound, gets no voice, and lasts as long as the footage.
  sound: Schema.optionalKey(Schema.Boolean),
  ...Spoken,
});
export interface ClipScene extends Schema.Schema.Type<typeof ClipScene> {}

const Id = Schema.String;
const Side = Schema.optionalKey(Schema.Literals(["left", "right"]));

export const Block = Schema.Union([
  Schema.Struct({
    id: Id,
    block: Schema.tag("code"),
    lang: Schema.String,
    code: Schema.String,
    side: Side,
  }),
  Schema.Struct({
    id: Id,
    block: Schema.tag("text"),
    text: Schema.String,
    style: Schema.optionalKey(Schema.Literals(["loud", "hand", "mono"])),
    side: Side,
  }),
  Schema.Struct({
    id: Id,
    block: Schema.tag("image"),
    image: Schema.String,
    logo: Schema.optionalKey(Schema.Boolean),
    // `false` shows the picture whole and without a frame: for an illustration drawn on the
    // video's own background.
    frame: Schema.optionalKey(Schema.Boolean),
    side: Side,
  }),
  Schema.Struct({
    id: Id,
    block: Schema.tag("list"),
    items: Schema.Array(Schema.String),
    side: Side,
  }),
  // A line that starts with `$ ` is a command and gets typed.
  Schema.Struct({
    id: Id,
    block: Schema.tag("terminal"),
    lines: Schema.Array(Schema.String),
    side: Side,
  }),
  // Two spaces of indent per level; a name that ends in `/` is a folder.
  Schema.Struct({
    id: Id,
    block: Schema.tag("tree"),
    lines: Schema.Array(Schema.String),
    side: Side,
  }),
  Schema.Struct({
    id: Id,
    block: Schema.tag("chart"),
    unit: Schema.optionalKey(Schema.String),
    best: Schema.optionalKey(Schema.Literals(["low", "high"])),
    bars: Schema.Array(Schema.Struct({ label: Schema.String, value: Schema.Number })),
    side: Side,
  }),
  Schema.Struct({
    id: Id,
    block: Schema.tag("verdict"),
    ok: Schema.Boolean,
    text: Schema.String,
    side: Side,
  }),
]);
export type Block = typeof Block.Type;

export const MoveKind = Schema.Literals([
  "enter",
  "pop",
  "dim",
  "bright",
  "leave",
  "highlight",
  "morph",
  "reveal",
]);
export type MoveKind = typeof MoveKind.Type;

export const Move = Schema.Struct({
  on: Schema.String,
  do: MoveKind,
  // `morph`: the code the block changes into.
  to: Schema.optionalKey(Schema.String),
  // `highlight`: lines that stay bright, counted from 1.
  lines: Schema.optionalKey(Schema.Array(Schema.Number)),
});
export interface Move extends Schema.Schema.Type<typeof Move> {}

export const BlocksStep = Schema.Struct({
  ...Spoken,
  moves: Schema.optionalKey(Schema.Array(Move)),
});
export interface BlocksStep extends Schema.Schema.Type<typeof BlocksStep> {}

export const BlocksScene = Schema.Struct({
  type: Schema.tag("blocks"),
  layout: Schema.optionalKey(Schema.Literals(["stack", "split"])),
  blocks: Schema.Array(Block),
  steps: Schema.Array(BlocksStep),
});
export interface BlocksScene extends Schema.Schema.Type<typeof BlocksScene> {}

export const Scene = Schema.Union([
  KeywordScene,
  StatementScene,
  CodeScene,
  SketchScene,
  ShotScene,
  ClipScene,
  BlocksScene,
]);
export type Scene = typeof Scene.Type;

export const Part = Schema.Struct({ name: Schema.String, scenes: Schema.Array(Scene) });
export interface Part extends Schema.Schema.Type<typeof Part> {}

export const Thumbnail = Schema.Struct({
  kicker: Schema.optionalKey(Schema.String),
  text: Schema.String,
  image: Schema.optionalKey(Schema.String),
});
export interface Thumbnail extends Schema.Schema.Type<typeof Thumbnail> {}

// How a video teaches. An explainer moves fast over real pages and demos; a tutorial builds one
// small example step by step.
export const VideoStyle = Schema.Literals(["explainer", "tutorial"]);
export type VideoStyle = typeof VideoStyle.Type;

export const Video = Schema.Struct({
  title: Schema.String,
  // Left out, a video is an explainer. The critic judges each style by its own measure.
  style: Schema.optionalKey(VideoStyle),
  // An article recap retells one article: `source` is its address, the critic then expects
  // screenshots of it and a length that fits a Short.
  source: Schema.optionalKey(Schema.String),
  thumbnail: Schema.optionalKey(Thumbnail),
  // Words the AI voice gets wrong, and how to spell them so it gets them right.
  pronounce: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
  sound: Schema.optionalKey(Schema.Boolean),
  music: Schema.optionalKey(
    Schema.Struct({ file: Schema.String, volume: Schema.optionalKey(Schema.Number) }),
  ),
  parts: Schema.Array(Part),
});
export interface Video extends Schema.Schema.Type<typeof Video> {}

export const decodeVideo = Schema.decodeUnknownEffect(Video);
export const decodeVideoSync = Schema.decodeUnknownSync(Video);
