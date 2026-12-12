import * as Schema from "effect/Schema";

export class VideoNotFound extends Schema.TaggedError<VideoNotFound>()("VideoNotFound", {
  video: Schema.String,
}) {
  override get message(): string {
    return `There is no video called "${this.video}".`;
  }
}

export class VideoNameRejected extends Schema.TaggedError<VideoNameRejected>()(
  "VideoNameRejected",
  { reason: Schema.Literals(["empty", "taken"]), video: Schema.String },
) {
  override get message(): string {
    return this.reason === "empty"
      ? "Give the video a name."
      : `There is already a video called "${this.video}".`;
  }
}

export class ScriptUnreadable extends Schema.TaggedError<ScriptUnreadable>()("ScriptUnreadable", {
  video: Schema.String,
  detail: Schema.String,
}) {
  override get message(): string {
    return `videos/${this.video}/script.json cannot be read: ${this.detail}`;
  }
}

export class NothingToRestore extends Schema.TaggedError<NothingToRestore>()("NothingToRestore", {
  direction: Schema.Literals(["undo", "redo"]),
}) {
  override get message(): string {
    return `There is nothing to ${this.direction}.`;
  }
}

// The agent's edit_script found its old text nowhere, or in more than one place.
export class EditNotApplied extends Schema.TaggedError<EditNotApplied>()("EditNotApplied", {
  video: Schema.String,
  found: Schema.Number,
  protectedScene: Schema.optionalKey(Schema.Number),
}) {
  override get message(): string {
    if (this.protectedScene !== undefined)
      return `Scene ${this.protectedScene} is approved or contains a protected layer. The owner can unlock it in the editor.`;
    return this.found === 0
      ? `old_text is not in videos/${this.video}/script.json. Read the file again and copy the text exactly.`
      : `old_text is in videos/${this.video}/script.json ${this.found} times. Give more of the text around it, or set replace_all.`;
  }
}

export class LineNotFound extends Schema.TaggedError<LineNotFound>()("LineNotFound", {
  video: Schema.String,
  line: Schema.Number,
}) {
  override get message(): string {
    return `Video "${this.video}" has no sentence ${this.line + 1}.`;
  }
}

// A step of the pipeline (voice, build, render, thumbnail, short) that did not finish.
export class PipelineFailed extends Schema.TaggedError<PipelineFailed>()("PipelineFailed", {
  operation: Schema.String,
  detail: Schema.String,
}) {
  override get message(): string {
    return this.detail;
  }
}

export const VideoError = Schema.Union([VideoNotFound, ScriptUnreadable]);
export type VideoError = typeof VideoError.Type;
