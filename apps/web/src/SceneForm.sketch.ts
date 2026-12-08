// The diagram fields of SceneForm: its nodes by row, its lines, and the steps that draw them.
import { SceneFormDef, SceneFormMessage } from "./SceneForm.def.ts";
import { counted } from "./SceneForm.fields.ts";
import {
  lineId,
  linesOf,
  nodesOf,
  rowsOf,
  sketchStepsOf,
  type SketchLine,
  type SketchNode,
} from "./SceneForm.logic.ts";
import { LIMITS, wordsIn } from "./scenes.ts";
import { Icon } from "./ui/Icon.ts";

const firstLine = (node: SketchNode) => node.text.split("\n")[0] ?? "";

const nodeEditor = SceneFormDef.fragment((h, node: SketchNode, alone: boolean) =>
  h.div
    .key(node.id)
    .class("node")
    .children(
      h.textarea
        .attr("data-field", `node:${node.id}:text`)
        .attr("rows", "1")
        .attr("aria-label", "Node text")
        .value(node.text)
        .on("input", ({ value }) => SceneFormMessage.UpdatedNodeText({ id: node.id, value })),
      h.input
        .attr("data-field", `node:${node.id}:sub`)
        .attr("placeholder", "small line")
        .attr("aria-label", "Small line")
        .value(node.sub ?? "")
        .on("input", ({ value }) => SceneFormMessage.UpdatedNodeSub({ id: node.id, value })),
      h.div.class("node-tools").children(
        h.input
          .class("id", "mono")
          .attr("aria-label", "Node id")
          .value(node.id)
          .on("change", ({ value }) => SceneFormMessage.ChangedNodeId({ id: node.id, value })),
        h.label.class("check").children(
          h.input
            .attr("type", "checkbox")
            .checked(node.box === true)
            .on("change", ({ checked }) =>
              SceneFormMessage.ToggledNodeBox({ id: node.id, checked }),
            ),
          " box",
        ),
        h.label.class("check").children(
          h.input
            .attr("type", "checkbox")
            .checked(node.accent === true)
            .on("change", ({ checked }) =>
              SceneFormMessage.ToggledNodeAccent({ id: node.id, checked }),
            ),
          " pink",
        ),
        h.button
          .attr("type", "button")
          .class("btn", "ghost", "small")
          .attr("aria-label", "Remove node")
          .disabled(alone)
          .on("click", SceneFormMessage.ClickedRemoveNode({ id: node.id }))
          .children(Icon(h, "close")),
      ),
    ),
);

const nodeOptions = SceneFormDef.fragment((h, nodes: ReadonlyArray<SketchNode>) =>
  nodes.map((node) => h.option.key(node.id).attr("value", node.id).children(firstLine(node))),
);

const lineEditor = SceneFormDef.fragment(
  (h, line: SketchLine, index: number, nodes: ReadonlyArray<SketchNode>) =>
    h.div
      .key(String(index))
      .class("line")
      .children(
        h.select
          .attr("aria-label", "From")
          .value(line.from)
          .on("change", ({ value }) => SceneFormMessage.ChangedLineFrom({ index, value }))
          .children(nodeOptions(h, nodes)),
        h.span("→"),
        h.select
          .attr("aria-label", "To")
          .value(line.to)
          .on("change", ({ value }) => SceneFormMessage.ChangedLineTo({ index, value }))
          .children(nodeOptions(h, nodes)),
        h.input
          .attr("data-field", `line:${lineId(line)}:label`)
          .attr("placeholder", "label")
          .attr("aria-label", "Line label")
          .value(line.label ?? "")
          .on("input", ({ value }) => SceneFormMessage.UpdatedLineLabel({ index, value })),
        h.label.class("check").children(
          h.input
            .attr("type", "checkbox")
            .checked(line.arrow === true)
            .on("change", ({ checked }) => SceneFormMessage.ToggledLineArrow({ index, checked })),
          " arrow",
        ),
        h.button
          .attr("type", "button")
          .class("btn", "ghost", "small")
          .attr("aria-label", "Remove line")
          .on("click", SceneFormMessage.ClickedRemoveLine({ index }))
          .children(Icon(h, "close")),
      ),
);

export const sketchFields = SceneFormDef.fragment((h) => {
  const scene = h.props.scene;
  const nodes = nodesOf(scene);
  const lines = linesOf(scene);
  const lineIds = lines.map(lineId);
  const steps = sketchStepsOf(scene);
  return [
    h.div.class("field").children(
      h.span(
        "Nodes ",
        counted(h, nodes.length > LIMITS.sketchNodes, `${nodes.length} / ${LIMITS.sketchNodes}`),
      ),
      rowsOf(scene).map((row, r) =>
        h.div
          .key(String(r))
          .class("row")
          .children(
            h.span.class("meta").children(`Row ${r + 1}`),
            row.map((node) => nodeEditor(h, node, nodes.length === 1)),
            h.button
              .attr("type", "button")
              .class("btn", "ghost", "small")
              .on("click", SceneFormMessage.ClickedAddNode({ row: r }))
              .children("+ node"),
          ),
      ),
      h.button
        .attr("type", "button")
        .class("btn", "ghost", "small")
        .on("click", SceneFormMessage.ClickedAddRow())
        .children("+ row"),
    ),
    h.div.class("field").children(
      h.span("Lines"),
      lines.map((line, l) => lineEditor(h, line, l, nodes)),
      h.button
        .attr("type", "button")
        .class("btn", "ghost", "small")
        .disabled(nodes.length < 2)
        .on("click", SceneFormMessage.ClickedAddLine())
        .children("+ line"),
    ),
    h.div.class("field").children(
      h.span(
        "Steps ",
        counted(
          h,
          steps.length > LIMITS.sketchSteps,
          `${steps.length} / ${LIMITS.sketchSteps}, one sentence each`,
        ),
      ),
      steps.map((step, s) =>
        h.div
          .key(String(s))
          .class("step")
          .children(
            h.span
              .class("meta")
              .children(
                `Step ${s + 1} says `,
                counted(
                  h,
                  wordsIn(step.say) > LIMITS.sayWords,
                  `${wordsIn(step.say)} / ${LIMITS.sayWords}`,
                ),
              ),
            h.textarea
              .attr("rows", "2")
              .attr("aria-label", `Step ${s + 1} says`)
              .value(step.say)
              .on("input", ({ value }) => SceneFormMessage.UpdatedStepSay({ step: s, value })),
            h.span.class("meta").children("and draws"),
            h.div.class("chips").children(
              nodes.map((node) =>
                h.button
                  .key(node.id)
                  .attr("type", "button")
                  .class("chip", "wide", step.show.includes(node.id) && "on")
                  .on("click", SceneFormMessage.ClickedDrawIn({ step: s, id: node.id }))
                  .children(firstLine(node)),
              ),
              lineIds.map((id) =>
                h.button
                  .key(`line:${id}`)
                  .attr("type", "button")
                  .class("chip", "wide", "mono", step.show.includes(id) && "on")
                  .on("click", SceneFormMessage.ClickedDrawIn({ step: s, id }))
                  .children(id.replace("-", " → ")),
              ),
            ),
            steps.length > 1 &&
              h.button
                .attr("type", "button")
                .class("btn", "ghost", "small")
                .on("click", SceneFormMessage.ClickedRemoveStep({ step: s }))
                .children("Remove step"),
          ),
      ),
      h.button
        .attr("type", "button")
        .class("btn", "ghost", "small")
        .on("click", SceneFormMessage.ClickedAddStep())
        .children("+ step"),
    ),
  ];
});

// A diagram of another kind (a sequence, a timeline, a mind map). Its sentences are edited
// here; what it draws is laid out from the script, which the agent changes.
export const diagramFields = SceneFormDef.fragment((h) => {
  const scene = h.props.scene;
  const diagram = scene["diagram"] as { readonly kind?: string } | undefined;
  return [
    h.small(`A ${diagram?.kind ?? "drawn"} diagram. Ask the agent to change what it draws.`),
    ...(scene.steps ?? []).map((step, s) =>
      h.label.key(String(s)).children(
        h.span(
          `Step ${s + 1} says `,
          counted(
            h,
            wordsIn(step.say) > LIMITS.sayWords,
            `${wordsIn(step.say)} / ${LIMITS.sayWords}`,
          ),
        ),
        h.textarea
          .attr("rows", "2")
          .attr("aria-label", `Step ${s + 1} says`)
          .value(step.say)
          .on("input", ({ value }) => SceneFormMessage.UpdatedStepSay({ step: s, value })),
      ),
    ),
  ];
});
