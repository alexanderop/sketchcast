import { cueWords } from "@sketchcast/core/cues";
import { BlocksFormDef, BlocksFormMessage } from "./BlocksForm.def.ts";
import { blockStepsOf, type AnyMove } from "./BlocksForm.logic.ts";
import * as UI from "./ui/Controls.ts";

export const moveTiming = BlocksFormDef.fragment((h, step: number, move: AnyMove, m: number) => {
  const words = cueWords(blockStepsOf(h.props.scene)[step]?.say ?? "");
  const cue = move.cue?.toLowerCase() ?? "";
  return h.div.class("pair", "timing").children(
    UI.Select(h)
      .attr("aria-label", "Start animation on")
      .attr("title", "Follow this word when the narration changes")
      .value(cue)
      .on("change", ({ value }) =>
        BlocksFormMessage.ChangedMoveOption({ step, index: m, key: "cue", value }),
      )
      .children(
        h.option.attr("value", "").children("Sentence start"),
        cue !== "" &&
          !words.some((w) => w.word === cue) &&
          h.option.attr("value", cue).children("Missing · " + cue),
        words.map((w) =>
          h.option
            .key(w.word)
            .attr("value", w.word)
            .children("On " + w.label),
        ),
      ),
    h.label.class("after").children(
      cue ? "+" : "after",
      UI.Input(h)
        .attrs({ type: "number", min: "0", max: "10", step: "0.05", placeholder: "0" })
        .attr("aria-label", cue ? "Seconds after the spoken word" : "Seconds into the sentence")
        .value(move.after === undefined ? "" : String(move.after))
        .on("input", ({ value }) => BlocksFormMessage.UpdatedMoveAfter({ step, index: m, value })),
      "s",
    ),
  );
});
