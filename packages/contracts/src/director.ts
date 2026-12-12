import * as Schema from "effect/Schema";

export const Direction = {
  sceneId: Schema.optionalKey(Schema.String),
  intent: Schema.optionalKey(Schema.String),
  approved: Schema.optionalKey(Schema.Boolean),
};
export const Lens = Schema.Struct({
  target: Schema.String,
  zoom: Schema.Finite,
  cue: Schema.optionalKey(Schema.String),
  after: Schema.optionalKey(Schema.Finite),
  for: Schema.optionalKey(Schema.Finite),
});
export type Lens = typeof Lens.Type;

export const illustrations = [
  "agent",
  "browser",
  "branch",
  "queue",
  "object",
  "astronaut",
  "rocket",
  "ticket",
  "database",
  "terminal",
  "server",
  "envelope",
  "shield",
  "orbit",
  "burst",
  "underline",
] as const;
export const expressions = ["idle", "working", "success", "error"] as const;
export const Illustration = Schema.Struct({
  kind: Schema.Literals(illustrations),
  state: Schema.optionalKey(Schema.Literals(expressions)),
});
export type Illustration = typeof Illustration.Type;
