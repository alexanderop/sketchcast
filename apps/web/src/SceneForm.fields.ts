// The text fields of SceneForm: the sentence, a keyword or a statement, and code.
import { SceneFormDef, SceneFormMessage } from "./SceneForm.def.ts";
import { codeLinesOf, focusLinesOf, LANGS, textOf, verdictOf } from "./SceneForm.logic.ts";
import { cameraChoice } from "./Place.logic.ts";
import { LIMITS, wordsIn } from "./scenes.ts";

// A count against its limit, red once it is over.
export const counted = SceneFormDef.fragment((h, over: boolean, text: string) =>
  h.em.class(over && "over").children(text),
);

// The sentence comes first: you change it most and read it from the teleprompter. A diagram and a
// blocks scene have one per step, in their steps.
export const sayField = SceneFormDef.fragment((h) => {
  const say = textOf(h.props.scene, "say");
  return h.label.children(
    h.span(
      "What you say ",
      counted(h, wordsIn(say) > LIMITS.sayWords, `${wordsIn(say)} / ${LIMITS.sayWords} words`),
    ),
    h.textarea
      .attr("data-field", "say")
      .attr("rows", "3")
      .value(say)
      .on("input", ({ value }) => SceneFormMessage.UpdatedField({ field: "say", value })),
    h.small(
      "After editing, listen to your recording and decide whether to keep it or record again.",
    ),
  );
});

export const keywordField = SceneFormDef.fragment((h) => {
  const text = textOf(h.props.scene, "text");
  return h.label.children(
    h.span(
      "Keyword ",
      counted(h, text.length > LIMITS.keywordChars, `${text.length} / ${LIMITS.keywordChars}`),
    ),
    h.input
      .attr("data-field", "text")
      .class("mono")
      .value(text)
      .on("input", ({ value }) => SceneFormMessage.UpdatedField({ field: "text", value })),
  );
});

export const statementField = SceneFormDef.fragment((h) => {
  const text = textOf(h.props.scene, "text");
  return h.label.children(
    h.span(
      "Claim ",
      counted(
        h,
        wordsIn(text) > LIMITS.statementWords,
        `${wordsIn(text)} / ${LIMITS.statementWords} words`,
      ),
    ),
    h.textarea
      .attr("data-field", "text")
      .attr("rows", "2")
      .value(text)
      .on("input", ({ value }) => SceneFormMessage.UpdatedField({ field: "text", value })),
    h.small("A full stop starts a new line on screen."),
  );
});

export const kickerField = SceneFormDef.fragment((h) => {
  const kicker = textOf(h.props.scene, "kicker");
  return h.label.children(
    h.span(
      "Small line above ",
      counted(
        h,
        kicker.length > LIMITS.kickerChars,
        `${kicker.length} / ${LIMITS.kickerChars}, optional, like "Tip 3"`,
      ),
    ),
    h.input
      .attr("data-field", "kicker")
      .value(kicker)
      .on("input", ({ value }) => SceneFormMessage.UpdatedField({ field: "kicker", value })),
  );
});

// The loud label of a screenshot or a recording.
export const labelField = SceneFormDef.fragment((h) => {
  const label = textOf(h.props.scene, "label");
  return h.label.children(
    h.span(
      "Loud label ",
      counted(
        h,
        wordsIn(label) > LIMITS.labelWords,
        `${wordsIn(label)} / ${LIMITS.labelWords} words, optional`,
      ),
    ),
    h.input
      .attr("data-field", "label")
      .value(label)
      .on("input", ({ value }) => SceneFormMessage.UpdatedField({ field: "label", value })),
  );
});

export const codeFields = SceneFormDef.fragment((h) => {
  const scene = h.props.scene;
  const lines = codeLinesOf(scene);
  const widest = Math.max(...lines.map((line) => line.length));
  const focus = focusLinesOf(scene);
  const verdict = verdictOf(scene);
  return [
    h.label.children(
      h.span(
        "Code ",
        counted(h, lines.length > LIMITS.codeLines, `${lines.length} / ${LIMITS.codeLines} lines`),
        " ",
        counted(h, widest > LIMITS.codeColumns, `widest ${widest} / ${LIMITS.codeColumns}`),
      ),
      h.textarea
        .attr("data-field", "code")
        .class("mono", "code")
        .attr("rows", String(Math.max(3, lines.length)))
        .attr("spellcheck", "false")
        .value(textOf(scene, "code"))
        .on("input", ({ value }) => SceneFormMessage.UpdatedField({ field: "code", value })),
    ),
    h.div.class("inline").children(
      h.label.class("narrow").children(
        h.span("Language"),
        h.select
          .value(textOf(scene, "lang"))
          .on("change", ({ value }) => SceneFormMessage.UpdatedField({ field: "lang", value }))
          .children(LANGS.map((lang) => h.option.key(lang).attr("value", lang).children(lang))),
      ),
      h.div.class("field").children(
        h.span("Keep bright"),
        h.div.class("chips").children(
          lines.map((_, i) =>
            h.button
              .key(String(i))
              .attr("type", "button")
              .class("chip", focus.includes(i + 1) && "on")
              .attr("aria-pressed", String(focus.includes(i + 1)))
              .attr("aria-label", `Line ${i + 1}`)
              .on("click", SceneFormMessage.ClickedFocusLine({ line: i + 1 }))
              .children(String(i + 1)),
          ),
        ),
      ),
    ),
    h.div.class("field").children(
      h.span("Verdict under the code"),
      h.div.class("chips").children(
        h.button
          .attr("type", "button")
          .class("chip", "wide", !verdict && "on")
          .on("click", SceneFormMessage.ClickedVerdictNone())
          .children("none"),
        h.button
          .attr("type", "button")
          .class("chip", "wide", "good", verdict?.ok === true && "on")
          .on("click", SceneFormMessage.ClickedVerdictGood())
          .children("✓ good"),
        h.button
          .attr("type", "button")
          .class("chip", "wide", "bad", verdict?.ok === false && "on")
          .on("click", SceneFormMessage.ClickedVerdictBad())
          .children("✕ bad"),
      ),
      verdict &&
        h.input
          .attr("data-field", "verdict.text")
          .attr("aria-label", "Verdict text")
          .value(verdict.text)
          .on("input", ({ value }) => SceneFormMessage.UpdatedVerdictText({ value })),
    ),
  ];
});

const TRANSITIONS: ReadonlyArray<readonly [value: string, label: string]> = [
  ["", "a hard cut"],
  ["fade", "fade"],
  ["push", "push"],
  ["rise", "rise"],
  ["wipe", "wipe"],
  ["dissolve", "dissolve"],
  ["zoom", "zoom"],
];

// How the scene takes over from the one before it. Every kind of scene has it.
export const intoField = SceneFormDef.fragment((h) =>
  h.label.class("narrow").children(
    h.span("Comes in with"),
    h.select
      .attr("data-field", "into")
      .value(textOf(h.props.scene, "into"))
      .on("change", ({ value }) => SceneFormMessage.ChangedInto({ value }))
      .children(
        TRANSITIONS.map(([value, label]) =>
          h.option.key(label).attr("value", value).children(label),
        ),
      ),
    h.small("The scene before it goes out the same way, so the two read as one transition."),
  ),
);

const CAMERAS: ReadonlyArray<readonly [value: string, label: string]> = [
  ["", "as the video shows it"],
  ["off", "off"],
  ["small circle", "a small circle"],
  ["large circle", "a large circle"],
  ["small round", "a small rectangle"],
  ["large round", "a large rectangle"],
  ["full", "the whole picture"],
];

// You on camera over the scene, when the take was filmed. Every kind of scene has it.
export const cameraField = SceneFormDef.fragment((h) =>
  h.label.class("narrow").children(
    h.span("Camera"),
    h.select
      .attr("data-field", "camera")
      .value(cameraChoice(h.props.scene))
      .on("change", ({ value }) => SceneFormMessage.ChangedCamera({ value }))
      .children(
        CAMERAS.map(([value, label]) => h.option.key(label).attr("value", value).children(label)),
      ),
    h.small(
      "Shows when you recorded with the camera on. Drag it on the picture to move it; a Short puts it in the lower half.",
    ),
  ),
);
