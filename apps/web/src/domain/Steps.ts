import * as Schema from "effect/Schema";

// The path a video takes, shown as one row in the editor's header. `App.logic.ts` builds the
// steps (`stepsOf`); these Schemas let a component take them as props.
export const StepId = Schema.Literals(["voice", "record", "render", "export"]);
export type StepId = typeof StepId.Type;

export const Step = Schema.Struct({
  id: StepId,
  label: Schema.String,
  // Short, for the header: "12/34".
  detail: Schema.String,
  // The same in words, for a screen reader: "12 of 34 sentences recorded".
  says: Schema.String,
  // What a click does, as a tooltip.
  action: Schema.String,
  done: Schema.Boolean,
  next: Schema.Boolean,
  // Rendering and exporting are blocked while the check finds problems.
  blocked: Schema.Boolean,
});
export type Step = typeof Step.Type;
