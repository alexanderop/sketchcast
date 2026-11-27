// The pictures of a `cuts` scene: which file each one shows, the word it comes in on, and the
// words that lie over it. The regions (`zoom`, `marks`) are set by the agent, who measures them
// on the picture.
import { SceneFormDef, SceneFormMessage } from "./SceneForm.def.ts";
import { counted } from "./SceneForm.fields.ts";
import { cutsOf } from "./SceneForm.logic.ts";
import { LIMITS, wordsIn } from "./scenes.ts";

export const cutsFields = SceneFormDef.fragment((h) => {
  const cuts = cutsOf(h.props.scene);
  const text = (index: number, field: "on" | "caption" | "tag", name: string, value: string) =>
    h.label.children(
      h.span(
        `${name} `,
        field !== "on" &&
          value !== "" &&
          counted(
            h,
            wordsIn(value) > LIMITS.labelWords,
            `${wordsIn(value)} / ${LIMITS.labelWords} words`,
          ),
      ),
      h.input
        .attr("aria-label", `${name} of picture ${index + 1}`)
        .value(value)
        .on("input", ({ value: next }) =>
          SceneFormMessage.UpdatedCutText({ index, field, value: next }),
        ),
    );
  return [
    h.p
      .class("meta")
      .children(
        "Pictures ",
        counted(h, cuts.length > LIMITS.cuts, `${cuts.length} / ${LIMITS.cuts}`),
      ),
    ...cuts.map((cut, index) => {
      const file = cut.image ?? cut.video ?? "";
      const graphic = cut["graphic"] as { readonly kind?: string } | undefined;
      const regions = [
        cut["zoom"] !== undefined && "a zoom",
        Array.isArray(cut["marks"]) && "marks",
        Array.isArray(cut["notes"]) && "notes",
      ]
        .filter(Boolean)
        .join(" and ");
      return h.fieldset
        .key(String(index))
        .class("cut")
        .children(
          h.legend.children(`Picture ${index + 1}`),
          graphic !== undefined &&
            h.small(`A drawn ${graphic.kind ?? "graphic"}. Ask the agent to change what it shows.`),
          graphic === undefined &&
            h.label.children(
              h.span("File"),
              h.select
                .attr("aria-label", `File of picture ${index + 1}`)
                .value(file)
                .on("change", ({ value }) => SceneFormMessage.ChoseCutFile({ index, value }))
                .children(
                  !file && h.option.key("").attr("value", "").children("choose…"),
                  h.props.shots.map((shot) =>
                    h.option.key(`shots/${shot}`).attr("value", `shots/${shot}`).children(shot),
                  ),
                  h.props.clips.map((clip) =>
                    h.option.key(`clips/${clip}`).attr("value", `clips/${clip}`).children(clip),
                  ),
                ),
            ),
          index > 0 && text(index, "on", "Comes in on the word", cut.on ?? ""),
          text(index, "caption", "Loud words", cut.caption ?? ""),
          text(index, "tag", "Name tag", cut.tag ?? ""),
          regions !== "" && h.small(`Has ${regions}. Ask the agent to move them.`),
          cuts.length > 1 &&
            h.button
              .attr("type", "button")
              .class("btn", "ghost", "small")
              .attr("aria-label", `Remove picture ${index + 1}`)
              .on("click", SceneFormMessage.ClickedRemoveCut({ index }))
              .children("Remove"),
        );
    }),
    cuts.length < LIMITS.cuts &&
      h.button
        .attr("type", "button")
        .class("btn", "ghost", "small")
        .on("click", SceneFormMessage.ClickedAddCut())
        .children("Add a picture"),
  ];
});
