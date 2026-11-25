import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

// What the agent reports while it works. The `end` event of the wire contract is added by the
// conversation, once the agent has stopped.
export type AgentEvent =
  | { readonly type: "start"; readonly session: string; readonly model: string }
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "tool"; readonly text: string }
  | {
      readonly type: "done";
      readonly session: string;
      readonly cost: number;
      readonly failed: boolean;
    }
  | { readonly type: "error"; readonly text: string };

// The lines `claude -p --output-format stream-json` prints. Only the fields the panel shows.
const Line = Schema.fromJsonString(
  Schema.Union([
    Schema.Struct({
      type: Schema.tag("system"),
      subtype: Schema.tag("init"),
      session_id: Schema.String,
      model: Schema.String,
    }),
    Schema.Struct({
      type: Schema.tag("assistant"),
      message: Schema.Struct({ content: Schema.Array(Schema.Unknown) }),
    }),
    Schema.Struct({
      type: Schema.tag("result"),
      session_id: Schema.String,
      total_cost_usd: Schema.optionalKey(Schema.Number),
      is_error: Schema.optionalKey(Schema.Boolean),
    }),
  ]),
);

const Content = Schema.Union([
  Schema.Struct({ type: Schema.tag("text"), text: Schema.String }),
  Schema.Struct({
    type: Schema.tag("tool_use"),
    name: Schema.String,
    input: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
  }),
]);

const decodeLine = Schema.decodeUnknownOption(Line);
const decodeContent = Schema.decodeUnknownOption(Content);

const text = (value: unknown) => (typeof value === "string" ? value : "");

// One short line for the panel about a tool the agent used, with paths made relative to `root`.
export const describeTool = (
  root: string,
  tool: string,
  input: Readonly<Record<string, unknown>>,
) => {
  const relative = (value: string) => value.replace(`${root}/`, "");
  const file = relative(text(input.file_path) || text(input.path));
  if (tool === "Edit" || tool === "Write") return `Edited ${file}`;
  if (tool === "Read") return `Read ${file}`;
  if (tool === "Bash") return `Ran ${relative(text(input.command)).slice(0, 90)}`;
  if (tool === "Glob" || tool === "Grep") {
    return `Searched for ${text(input.pattern).slice(0, 60)}`;
  }
  return tool;
};

// The events in one line of the agent's output. A line that is not a known message gives none.
export const eventsOfLine = (root: string, line: string): ReadonlyArray<AgentEvent> =>
  Option.match(decodeLine(line), {
    onNone: () => [],
    onSome: (message): ReadonlyArray<AgentEvent> => {
      switch (message.type) {
        case "system":
          return [{ type: "start", session: message.session_id, model: message.model }];
        case "result":
          return [
            {
              type: "done",
              session: message.session_id,
              cost: message.total_cost_usd ?? 0,
              failed: message.is_error ?? false,
            },
          ];
        case "assistant":
          return message.message.content.flatMap((part): ReadonlyArray<AgentEvent> =>
            Option.match(decodeContent(part), {
              onNone: () => [],
              onSome: (content) =>
                content.type === "text"
                  ? content.text.trim()
                    ? [{ type: "text", text: content.text }]
                    : []
                  : [{ type: "tool", text: describeTool(root, content.name, content.input ?? {}) }],
            }),
          );
      }
    },
  });
