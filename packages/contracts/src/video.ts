import * as Schema from "effect/Schema";

// Field order is the order keys are written to script.json, so it follows how scripts are
// written by hand: the type first, what is said last.

const Spoken = {
  say: Schema.String,
  recordingText: Schema.optionalKey(Schema.String),
  silent: Schema.optionalKey(Schema.Boolean),
  // `speak` overrides how the voice pronounces `say`.
  speak: Schema.optionalKey(Schema.String),
};

const Kicker = Schema.optionalKey(Schema.String);

// How a scene takes over from the one before it. Left out, it is a hard cut. The scene before
// goes out the same way in its last moments, so the two read as one transition.
export const SceneTransition = Schema.Literals([
  "fade",
  "push",
  "rise",
  "wipe",
  "dissolve",
  "zoom",
]);
export type SceneTransition = typeof SceneTransition.Type;
const Into = Schema.optionalKey(SceneTransition);

// You on camera, filmed with the voice in the teleprompter, over a scene. `size` is how much of
// the picture the bubble takes ("full" is all of it), `x` and `y` are where its middle is, as
// shares of the picture, and `mask` its shape. A Short puts the camera in its lower half instead,
// or over the whole tall picture when its size is "full".
export const CameraSize = Schema.Literals(["small", "large", "full"]);
export type CameraSize = typeof CameraSize.Type;
export const CameraMask = Schema.Literals(["circle", "round"]);
export type CameraMask = typeof CameraMask.Type;
export const CameraLook = Schema.Struct({
  size: Schema.optionalKey(CameraSize),
  x: Schema.optionalKey(Schema.Number),
  y: Schema.optionalKey(Schema.Number),
  mask: Schema.optionalKey(CameraMask),
});
export interface CameraLook extends Schema.Schema.Type<typeof CameraLook> {}
// Where the camera is when nothing says otherwise: a small circle in the lower right corner.
export const CAMERA_DEFAULT: Required<CameraLook> = {
  size: "small",
  x: 0.86,
  y: 0.76,
  mask: "circle",
};
// Left out, a scene shows the camera the way the video does. "off" hides it for this scene.
export const Camera = Schema.Union([CameraLook, Schema.Literal("off")]);
export type Camera = typeof Camera.Type;
const OnCamera = Schema.optionalKey(Camera);

export const Verdict = Schema.Struct({ ok: Schema.Boolean, text: Schema.String });
export interface Verdict extends Schema.Schema.Type<typeof Verdict> {}

export const KeywordScene = Schema.Struct({
  type: Schema.tag("keyword"),
  into: Into,
  camera: OnCamera,
  kicker: Kicker,
  text: Schema.String,
  ...Spoken,
});
export interface KeywordScene extends Schema.Schema.Type<typeof KeywordScene> {}

export const StatementScene = Schema.Struct({
  type: Schema.tag("statement"),
  into: Into,
  camera: OnCamera,
  kicker: Kicker,
  text: Schema.String,
  ...Spoken,
});
export interface StatementScene extends Schema.Schema.Type<typeof StatementScene> {}

export const CodeScene = Schema.Struct({
  type: Schema.tag("code"),
  into: Into,
  camera: OnCamera,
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
  into: Into,
  camera: OnCamera,
  title: Schema.optionalKey(Schema.String),
  rows: Schema.Array(Schema.Union([SketchRow, Schema.Array(SketchNode)])),
  lines: Schema.optionalKey(Schema.Array(SketchLine)),
  steps: Schema.Array(SketchStep),
});
export interface SketchScene extends Schema.Schema.Type<typeof SketchScene> {}

const Named = { id: Schema.String, text: Schema.String };

// A diagram that is more than boxes and arrows. Every item has an id, and a step shows items by
// their ids, as a step of a sketch does.
export const Diagram = Schema.Union([
  // Who sends what to whom, top to bottom. A `reply` is written smaller.
  Schema.Struct({
    kind: Schema.tag("sequence"),
    actors: Schema.Array(Schema.Struct(Named)),
    messages: Schema.Array(
      Schema.Struct({
        ...Named,
        from: Schema.String,
        to: Schema.String,
        reply: Schema.optionalKey(Schema.Boolean),
      }),
    ),
  }),
  // What happened when, left to right. `when` is a year, a date or a version.
  Schema.Struct({
    kind: Schema.tag("timeline"),
    events: Schema.Array(Schema.Struct({ ...Named, when: Schema.String })),
  }),
  // How long things take and what overlaps: one bar per row, from and to on one scale.
  Schema.Struct({
    kind: Schema.tag("gantt"),
    unit: Schema.optionalKey(Schema.String),
    bars: Schema.Array(Schema.Struct({ ...Named, from: Schema.Number, to: Schema.Number })),
  }),
  // How a whole splits.
  Schema.Struct({
    kind: Schema.tag("pie"),
    slices: Schema.Array(Schema.Struct({ ...Named, value: Schema.Number })),
  }),
  // How an idea branches: the idea, its branches, and a few leaves on each.
  Schema.Struct({
    kind: Schema.tag("mindmap"),
    root: Schema.String,
    branches: Schema.Array(
      Schema.Struct({ ...Named, leaves: Schema.optionalKey(Schema.Array(Schema.Struct(Named))) }),
    ),
  }),
  // Where things sit on two scales. `x` and `y` name the low and the high end; a point's place
  // is a share from 0 to 1 on each.
  Schema.Struct({
    kind: Schema.tag("quadrant"),
    x: Schema.Tuple([Schema.String, Schema.String]),
    y: Schema.Tuple([Schema.String, Schema.String]),
    points: Schema.Array(Schema.Struct({ ...Named, x: Schema.Number, y: Schema.Number })),
  }),
  // What records hold and how they point at each other. A step shows a link as `from-to`.
  Schema.Struct({
    kind: Schema.tag("entities"),
    entities: Schema.Array(
      Schema.Struct({
        id: Schema.String,
        title: Schema.String,
        fields: Schema.Array(Schema.String),
      }),
    ),
    links: Schema.Array(
      Schema.Struct({
        from: Schema.String,
        to: Schema.String,
        text: Schema.optionalKey(Schema.String),
      }),
    ),
  }),
  // The C4 model: the people and the software of a system, at one level of zoom. `rows` places
  // the elements, a `boundary` frames the ones that belong to one system, and a step shows a
  // link as `from-to`. `external` marks what is not yours.
  Schema.Struct({
    kind: Schema.tag("c4"),
    rows: Schema.Array(
      Schema.Array(
        Schema.Struct({
          ...Named,
          is: Schema.Literals(["person", "system", "container", "component", "database", "queue"]),
          // A small drawn picture in the corner of the card.
          icon: Schema.optionalKey(
            Schema.Literals([
              "browser",
              "mobile",
              "server",
              "cloud",
              "clock",
              "mail",
              "lock",
              "gear",
            ]),
          ),
          tech: Schema.optionalKey(Schema.String),
          about: Schema.optionalKey(Schema.String),
          external: Schema.optionalKey(Schema.Boolean),
        }),
      ),
    ),
    boundary: Schema.optionalKey(
      Schema.Struct({ text: Schema.String, holds: Schema.Array(Schema.String) }),
    ),
    links: Schema.Array(
      Schema.Struct({
        from: Schema.String,
        to: Schema.String,
        text: Schema.optionalKey(Schema.String),
        // How it talks, written under the label as "[HTTPS]".
        tech: Schema.optionalKey(Schema.String),
        // An arrow head at both ends.
        both: Schema.optionalKey(Schema.Boolean),
      }),
    ),
  }),
]);
export type Diagram = typeof Diagram.Type;

export const DiagramScene = Schema.Struct({
  type: Schema.tag("diagram"),
  into: Into,
  camera: OnCamera,
  title: Schema.optionalKey(Schema.String),
  diagram: Diagram,
  steps: Schema.Array(SketchStep),
});
export interface DiagramScene extends Schema.Schema.Type<typeof DiagramScene> {}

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
  into: Into,
  camera: OnCamera,
  image: Schema.String,
  focus: Schema.optionalKey(Focus),
  label: Schema.optionalKey(Schema.String),
  ...Spoken,
});
export interface ShotScene extends Schema.Schema.Type<typeof ShotScene> {}

export const ClipScene = Schema.Struct({
  type: Schema.tag("clip"),
  into: Into,
  camera: OnCamera,
  video: Schema.String,
  from: Schema.optionalKey(Schema.Number),
  label: Schema.optionalKey(Schema.String),
  // Filmed footage keeps its own sound, gets no voice, and lasts as long as the footage.
  sound: Schema.optionalKey(Schema.Boolean),
  ...Spoken,
});
export interface ClipScene extends Schema.Schema.Type<typeof ClipScene> {}

// A picture that is drawn, not captured: for a fact that has no page to show.
export const Graphic = Schema.Union([
  // Cells numbered from `from`, some of them lit: "these, out of all of those".
  Schema.Struct({
    kind: Schema.tag("grid"),
    count: Schema.Number,
    from: Schema.optionalKey(Schema.Number),
    lit: Schema.Array(Schema.Number),
    label: Schema.optionalKey(Schema.String),
  }),
  // A line of numbers or dates with points on it, and an optional stretch that is shaded.
  Schema.Struct({
    kind: Schema.tag("line"),
    from: Schema.Number,
    to: Schema.Number,
    points: Schema.Array(Schema.Struct({ at: Schema.Number, label: Schema.String })),
    band: Schema.optionalKey(
      Schema.Struct({ from: Schema.Number, to: Schema.Number, label: Schema.String }),
    ),
    label: Schema.optionalKey(Schema.String),
  }),
  // Bars that grow one after the other. `text` is what stands on the bar, such as "24 years".
  Schema.Struct({
    kind: Schema.tag("compare"),
    bars: Schema.Array(
      Schema.Struct({ label: Schema.String, value: Schema.Number, text: Schema.String }),
    ),
  }),
  // One number that counts up.
  Schema.Struct({
    kind: Schema.tag("count"),
    to: Schema.Number,
    prefix: Schema.optionalKey(Schema.String),
    unit: Schema.String,
  }),
  // Logos on the dark ground: one, two with a joiner between them, or a wall that fills up.
  Schema.Struct({
    kind: Schema.tag("logos"),
    logos: Schema.Array(Schema.String),
    joiner: Schema.optionalKey(Schema.Literals(["+", "vs", "to"])),
    label: Schema.optionalKey(Schema.String),
  }),
  // What someone wrote or said, set again as a card that can be read. `mark` is the part of
  // `text` the marker runs over, and `by` is who said it.
  Schema.Struct({
    kind: Schema.tag("quote"),
    text: Schema.String,
    mark: Schema.optionalKey(Schema.String),
    by: Schema.String,
  }),
]);
export type Graphic = typeof Graphic.Type;

const Point = { x: Schema.Number, y: Schema.Number };

// Something drawn onto a picture by hand, as shares of the picture like a region.
export const Note = Schema.Union([
  // An arrow that draws itself from `from` to `to`, with a few handwritten words at its tail.
  Schema.Struct({
    note: Schema.tag("arrow"),
    from: Schema.Struct(Point),
    to: Schema.Struct(Point),
    text: Schema.optionalKey(Schema.String),
  }),
  // A red outline around a region.
  Schema.Struct({ note: Schema.tag("box"), ...Point, w: Schema.Number, h: Schema.Number }),
  // A coloured label stuck on at an angle. `turn` is in degrees.
  Schema.Struct({
    note: Schema.tag("sticker"),
    text: Schema.String,
    ...Point,
    color: Schema.optionalKey(Schema.Literals(["red", "yellow", "green"])),
    turn: Schema.optionalKey(Schema.Number),
  }),
  // A pointer that lands next to a spot and nudges at it.
  Schema.Struct({
    note: Schema.tag("point"),
    ...Point,
    from: Schema.optionalKey(Schema.Literals(["left", "right"])),
  }),
]);
export type Note = typeof Note.Type;

// One picture of a `cuts` scene: a still or a recording that fills the frame, or a graphic.
export const Cut = Schema.Struct({
  // Exactly one of the three.
  image: Schema.optionalKey(Schema.String),
  video: Schema.optionalKey(Schema.String),
  graphic: Schema.optionalKey(Graphic),
  // The page floats at an angle on the dark ground, in place of filling the frame.
  tilt: Schema.optionalKey(Schema.Boolean),
  from: Schema.optionalKey(Schema.Number),
  // The word of `say` on which this picture comes in. Left out, the pictures share the sentence
  // evenly. The first picture is there from the start.
  on: Schema.optionalKey(Schema.String),
  // The picture pushes in on this region while it shows.
  zoom: Schema.optionalKey(Focus),
  // Regions a marker pen runs over, like a highlighted quote.
  marks: Schema.optionalKey(Schema.Array(Focus)),
  // A few loud words over the picture.
  caption: Schema.optionalKey(Schema.String),
  // A name tag in the lower corner: who or what this is.
  tag: Schema.optionalKey(Schema.String),
  // A picture with a transparent background that pops up from the bottom edge.
  cutout: Schema.optionalKey(Schema.String),
  cutoutSide: Schema.optionalKey(Schema.Literals(["left", "center", "right"])),
  // A label across the top that says which of two things this picture is.
  header: Schema.optionalKey(Schema.String),
  // Darkens the picture, so the words on top carry it.
  dim: Schema.optionalKey(Schema.Boolean),
  // How the picture comes in. Left out, a report picks for you: most pictures cut hard, about
  // one in three moves in. "push" slides the old picture out to the left as this one comes from
  // the right, "rise" does it upwards, "zoom" pops it in from small, "wipe" uncovers it from the
  // left, "glitch" jolts it into place, and "cut" is a hard cut.
  in: Schema.optionalKey(Schema.Literals(["cut", "push", "rise", "zoom", "wipe", "glitch"])),
  // The picture snaps in from a little too large. For the cut that lands a punchline.
  punch: Schema.optionalKey(Schema.Boolean),
  // Arrows, boxes, stickers and a pointer drawn onto the picture, one after the other.
  notes: Schema.optionalKey(Schema.Array(Note)),
});
export interface Cut extends Schema.Schema.Type<typeof Cut> {}

// Several pictures under one sentence, cut hard from one to the next.
export const CutsScene = Schema.Struct({
  type: Schema.tag("cuts"),
  into: Into,
  camera: OnCamera,
  cuts: Schema.Array(Cut),
  ...Spoken,
});
export interface CutsScene extends Schema.Schema.Type<typeof CutsScene> {}

const Id = Schema.String;
const Side = Schema.optionalKey(Schema.Literals(["left", "right"]));
// How far a block is pushed from where the layout puts it, as shares of the picture. It is set by
// dragging the block on the picture, and the vertical Short ignores it.
export const Nudge = Schema.Struct({ x: Schema.Number, y: Schema.Number });
export interface Nudge extends Schema.Schema.Type<typeof Nudge> {}
const Placed = { side: Side, nudge: Schema.optionalKey(Nudge) };

export const Block = Schema.Union([
  Schema.Struct({
    id: Id,
    block: Schema.tag("code"),
    lang: Schema.String,
    code: Schema.String,
    ...Placed,
  }),
  Schema.Struct({
    id: Id,
    block: Schema.tag("text"),
    text: Schema.String,
    style: Schema.optionalKey(Schema.Literals(["loud", "hand", "mono"])),
    ...Placed,
  }),
  Schema.Struct({
    id: Id,
    block: Schema.tag("image"),
    image: Schema.String,
    logo: Schema.optionalKey(Schema.Boolean),
    // `false` shows the picture whole and without a frame: for an illustration drawn on the
    // video's own background.
    frame: Schema.optionalKey(Schema.Boolean),
    ...Placed,
  }),
  Schema.Struct({
    id: Id,
    block: Schema.tag("list"),
    items: Schema.Array(Schema.String),
    ...Placed,
  }),
  // A line that starts with `$ ` is a command and gets typed.
  Schema.Struct({
    id: Id,
    block: Schema.tag("terminal"),
    lines: Schema.Array(Schema.String),
    ...Placed,
  }),
  // Two spaces of indent per level; a name that ends in `/` is a folder.
  Schema.Struct({
    id: Id,
    block: Schema.tag("tree"),
    lines: Schema.Array(Schema.String),
    ...Placed,
  }),
  Schema.Struct({
    id: Id,
    block: Schema.tag("chart"),
    unit: Schema.optionalKey(Schema.String),
    best: Schema.optionalKey(Schema.Literals(["low", "high"])),
    bars: Schema.Array(Schema.Struct({ label: Schema.String, value: Schema.Number })),
    ...Placed,
  }),
  Schema.Struct({
    id: Id,
    block: Schema.tag("verdict"),
    ok: Schema.Boolean,
    text: Schema.String,
    ...Placed,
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
  "move",
  "swap",
]);
export type MoveKind = typeof MoveKind.Type;

// How something comes in with an `enter`, goes out with a `leave`, or gives way to another with
// a `swap`. "draw" is the pen drawing a shape of a canvas, "type" writes a text or code out from
// the left. "push", "morph" and "shift" belong to a swap, and "dissolve" fits all three. "shift"
// turns words into words: the ones both share travel, the others fade.
export const How = Schema.Literals([
  "rise",
  "fade",
  "slide",
  "zoom",
  "wipe",
  "type",
  "draw",
  "dissolve",
  "push",
  "morph",
  "shift",
]);
export type How = typeof How.Type;

// The feel of a transition. "soft" eases out of an entrance, into an exit and both ways in a
// move, "sharp" does the same harder, "even" keeps one speed. "in" starts slow, "out" ends slow
// and "inOut" does both, whatever the transition. "back" overshoots and settles, "bounce" lands
// and bounces, "elastic" springs, and "snap" arrives at once and creeps the last bit.
export const EASES = [
  "soft",
  "sharp",
  "bounce",
  "even",
  "in",
  "out",
  "inOut",
  "back",
  "elastic",
  "snap",
] as const;
export const Ease = Schema.Literals(EASES);
export type Ease = typeof Ease.Type;

// The seven colours of the palette, which a video should keep to.
export const CanvasPaletteColor = Schema.Literals([
  "ink",
  "accent",
  "quiet",
  "good",
  "bad",
  "blue",
  "yellow",
]);
export type CanvasPaletteColor = typeof CanvasPaletteColor.Type;

// A colour of a canvas item: a name of the palette, or any other as "#rrggbb". The rules check
// that a hex colour has its six digits.
export const CanvasColor = Schema.Union([
  CanvasPaletteColor,
  Schema.TemplateLiteral(["#", Schema.String]),
]);
export type CanvasColor = typeof CanvasColor.Type;

// Where a `move` takes something: only what is named changes. For an item of a canvas `x` and `y`
// are its new place, for a block they are its new nudge. `turn` is in degrees, `scale` and
// `opacity` are shares of the usual. Only an item of a canvas takes `w` and `h`, its new size as
// shares of the picture like its own, and `color`, its new colour.
export const Place = Schema.Struct({
  x: Schema.optionalKey(Schema.Number),
  y: Schema.optionalKey(Schema.Number),
  w: Schema.optionalKey(Schema.Number),
  h: Schema.optionalKey(Schema.Number),
  scale: Schema.optionalKey(Schema.Number),
  turn: Schema.optionalKey(Schema.Number),
  opacity: Schema.optionalKey(Schema.Number),
  color: Schema.optionalKey(CanvasColor),
});
export interface Place extends Schema.Schema.Type<typeof Place> {}

export const Move = Schema.Struct({
  on: Schema.String,
  do: MoveKind,
  // `morph`: the code the block changes into.
  to: Schema.optionalKey(Schema.String),
  // `highlight`: lines that stay bright, counted from 1.
  lines: Schema.optionalKey(Schema.Array(Schema.Number)),
  // `swap`: the item that takes its place.
  with: Schema.optionalKey(Schema.String),
  // `enter`, `leave` and `swap`: the transition.
  how: Schema.optionalKey(How),
  // `move`: where it goes.
  place: Schema.optionalKey(Place),
  // Seconds after the sentence starts. Left out, the move happens as the sentence starts.
  after: Schema.optionalKey(Schema.Number),
  // How long the transition takes, in seconds. Left out, each kind has its own length.
  for: Schema.optionalKey(Schema.Number),
  ease: Schema.optionalKey(Ease),
});
export interface Move extends Schema.Schema.Type<typeof Move> {}

export const BlocksStep = Schema.Struct({
  ...Spoken,
  moves: Schema.optionalKey(Schema.Array(Move)),
});
export interface BlocksStep extends Schema.Schema.Type<typeof BlocksStep> {}

export const BlocksScene = Schema.Struct({
  type: Schema.tag("blocks"),
  into: Into,
  camera: OnCamera,
  layout: Schema.optionalKey(Schema.Literals(["stack", "split"])),
  blocks: Schema.Array(Block),
  steps: Schema.Array(BlocksStep),
});
export interface BlocksScene extends Schema.Schema.Type<typeof BlocksScene> {}

export const CanvasKind = Schema.Literals([
  "rect",
  "ellipse",
  "line",
  "arrow",
  "pen",
  "text",
  "code",
  "image",
]);
export type CanvasKind = typeof CanvasKind.Type;

export const CanvasStroke = Schema.Literals(["thin", "bold"]);
export type CanvasStroke = typeof CanvasStroke.Type;

export const CanvasTextSize = Schema.Literals(["small", "large"]);
export type CanvasTextSize = typeof CanvasTextSize.Type;

export const CanvasCorner = Schema.Literals(["round", "pill"]);
export type CanvasCorner = typeof CanvasCorner.Type;

export const CanvasRough = Schema.Literals(["clean", "wild"]);
export type CanvasRough = typeof CanvasRough.Type;

export const CanvasFont = Schema.Literals(["hand", "sans", "mono", "serif"]);
export type CanvasFont = typeof CanvasFont.Type;

export const CanvasAlign = Schema.Literals(["left", "center", "right"]);
export type CanvasAlign = typeof CanvasAlign.Type;

export const CanvasMask = Schema.Literals(["circle", "round"]);
export type CanvasMask = typeof CanvasMask.Type;

// One thing on a canvas, placed by hand. `x`, `y`, `w` and `h` are shares of the picture: its
// left and top edge and its size. A line or an arrow runs from (x, y) to (x + w, y + h), so its
// `w` and `h` may be negative. A text is as tall as `h` and as wide as its words.
export const CanvasItem = Schema.Struct({
  id: Id,
  is: CanvasKind,
  x: Schema.Number,
  y: Schema.Number,
  w: Schema.Number,
  h: Schema.Number,
  // The words of a text, the words inside a rect or an ellipse, or the code.
  text: Schema.optionalKey(Schema.String),
  lang: Schema.optionalKey(Schema.String),
  image: Schema.optionalKey(Schema.String),
  // A pen stroke: x and y in turn, as shares of the item's own box.
  points: Schema.optionalKey(Schema.Array(Schema.Number)),
  color: Schema.optionalKey(CanvasColor),
  // A rect or an ellipse filled with pen lines (`true`), or one of those, or a pen, filled flat.
  fill: Schema.optionalKey(Schema.Union([Schema.Boolean, Schema.Literals(["solid"])])),
  // How heavy the pen line of a shape is, and whether it is dashed. Left out, the usual line.
  stroke: Schema.optionalKey(CanvasStroke),
  dash: Schema.optionalKey(Schema.Boolean),
  // The corners of a rect, rounded or as round as they go. Left out, the usual square corner.
  corner: Schema.optionalKey(CanvasCorner),
  // How steady the pen of a shape is: straight and precise, or shakier. Left out, the usual pen.
  rough: Schema.optionalKey(CanvasRough),
  // The words inside a rect or an ellipse, smaller or larger than the size fitted to it.
  textSize: Schema.optionalKey(CanvasTextSize),
  // The font of a text and of the words inside a rect or an ellipse. Left out, the hand.
  font: Schema.optionalKey(CanvasFont),
  // A text in bold, and how its lines line up with each other.
  weight: Schema.optionalKey(Schema.Literals(["bold"])),
  align: Schema.optionalKey(CanvasAlign),
  // How much of it shows, from 0.1 to 1, before any move dims or fades it.
  opacity: Schema.optionalKey(Schema.Number),
  // Degrees it is turned by.
  turn: Schema.optionalKey(Schema.Number),
  // A soft shadow under it, and a gentle bob all the time it is on the picture.
  shadow: Schema.optionalKey(Schema.Boolean),
  float: Schema.optionalKey(Schema.Boolean),
  // A picture cut to a circle or to a rectangle with round corners.
  mask: Schema.optionalKey(CanvasMask),
});
export interface CanvasItem extends Schema.Schema.Type<typeof CanvasItem> {}

// A whiteboard: shapes, words, code and pictures placed freely, with the moves of a blocks scene
// on each sentence.
export const CanvasScene = Schema.Struct({
  type: Schema.tag("canvas"),
  into: Into,
  camera: OnCamera,
  items: Schema.Array(CanvasItem),
  steps: Schema.Array(BlocksStep),
});
export interface CanvasScene extends Schema.Schema.Type<typeof CanvasScene> {}

// You on camera, filling the whole picture, and nothing else. The footage is the take filmed with
// the voice in the teleprompter; until it is filmed, the scene shows that it is waiting for it.
// Its `camera` field is kept for the shape (a circle or a rounded box) of a Short; the size is
// always "full".
export const CameraScene = Schema.Struct({
  type: Schema.tag("camera"),
  into: Into,
  camera: OnCamera,
  ...Spoken,
});
export interface CameraScene extends Schema.Schema.Type<typeof CameraScene> {}

export const Scene = Schema.Union([
  KeywordScene,
  StatementScene,
  CodeScene,
  SketchScene,
  DiagramScene,
  ShotScene,
  ClipScene,
  CutsScene,
  BlocksScene,
  CanvasScene,
  CameraScene,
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
// small example step by step; a report tells a news story with a new picture every few seconds.
export const VideoStyle = Schema.Literals(["explainer", "tutorial", "report"]);
export type VideoStyle = typeof VideoStyle.Type;

// What is made of a video. Left out, both: the wide video, and Shorts cut from it. "full" is only
// the wide video; "short" is only the vertical Short of all of it, which renders in its place.
export const VideoFormat = Schema.Literals(["full", "short"]);
export type VideoFormat = typeof VideoFormat.Type;

export const Video = Schema.Struct({
  title: Schema.String,
  // Left out, a video is an explainer. The critic judges each style by its own measure.
  manual: Schema.optionalKey(Schema.Boolean),
  style: Schema.optionalKey(VideoStyle),
  format: Schema.optionalKey(VideoFormat),
  targetSeconds: Schema.optionalKey(Schema.Number),
  // An article recap retells one article: `source` is its address, the critic then expects
  // screenshots of it and a length that fits a Short.
  source: Schema.optionalKey(Schema.String),
  thumbnail: Schema.optionalKey(Thumbnail),
  // Words the AI voice gets wrong, and how to spell them so it gets them right.
  pronounce: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
  // How fast the AI voice speaks: 1 is as generated, 1.2 is a fifth faster. Your own recording
  // is never changed.
  speed: Schema.optionalKey(Schema.Number),
  sound: Schema.optionalKey(Schema.Boolean),
  // A Short shows each spoken sentence as a caption; false leaves them out.
  captions: Schema.optionalKey(Schema.Boolean),
  music: Schema.optionalKey(
    Schema.Struct({ file: Schema.String, volume: Schema.optionalKey(Schema.Number) }),
  ),
  // How the camera looks on every scene that does not say otherwise; "off" hides it everywhere.
  camera: OnCamera,
  parts: Schema.Array(Part),
});
export interface Video extends Schema.Schema.Type<typeof Video> {}

export const decodeVideo = Schema.decodeUnknownEffect(Video);
export const decodeVideoSync = Schema.decodeUnknownSync(Video);
