// A new video starts with an idea. The dialog only shows what the editor's `drafting` holds and
// sends what you do; Escape, a press outside and Cancel all close it the same way.
import { STYLES } from "./aiRequests.ts";
import { EditorDef, EditorMessage, type DraftingModel } from "./Editor.def.ts";
import { Modal } from "./ui/Modal.ts";
import "./NewVideo.css";

const PLACEHOLDER =
  "Vue 3.6 ships Vapor mode. What is it, and should I switch?  ·  or  ·  https://example.com/blog/a-post-worth-sharing";

export const NewVideo = EditorDef.fragment((h, drafting: DraftingModel, busy: boolean) => {
  const blocked = !drafting.idea.trim() || busy;
  return Modal(h, {
    key: "newVideo",
    open: drafting.creating,
    title: "What is the video about?",
    description:
      "A release, a feature, a library, a question, or a link to an article to share. Brainstorm first: Claude sketches the story and asks you questions, one at a time, before it writes anything. Draft right away: it writes the whole script now.",
    panelClass: "new-video",
    onRequestedClose: EditorMessage.ClosedDialog(),
    children: [
      h.form
        .attr("id", "new-video")
        .class("new-video-idea")
        .on("submit", EditorMessage.ClickedBrainstorm())
        .children(
          // The idea is what you type first, even when another field comes before it one day.
          h.textarea
            .attr("autofocus", "")
            .attr("rows", "5")
            .attr("placeholder", PLACEHOLDER)
            .attr("aria-label", "The idea")
            .value(drafting.idea)
            .on("input", ({ value }) => EditorMessage.TypedIdea({ text: value })),
          h.fieldset.class("new-video-styles").children(
            h.legend.class("meta").children("Style"),
            STYLES.map((each) =>
              h.label.key(each.value).children(
                h.input
                  .attr("type", "radio")
                  .attr("name", "style")
                  .attr("value", each.value)
                  .checked(drafting.style === each.value)
                  .on("change", EditorMessage.PickedStyle({ style: each.value })),
                h.span.children(h.strong(each.label), h.span.class("meta").children(each.hint)),
              ),
            ),
          ),
          h.label.class("meta").children(
            "Folder name, optional ",
            h.input
              .attr("placeholder", "vapor-mode")
              .attr("aria-label", "Folder name")
              .value(drafting.newName)
              .on("input", ({ value }) => EditorMessage.TypedName({ text: value })),
          ),
        ),
      h.div
        .class("new-video-foot")
        .children(
          h.button
            .attr("type", "button")
            .class("btn", "ghost")
            .on("click", EditorMessage.ClosedDialog())
            .children("Cancel"),
          h.button
            .attr("type", "button")
            .class("btn", "ghost")
            .disabled(blocked)
            .on("click", EditorMessage.SubmittedIdea())
            .children("Draft right away"),
          h.button
            .attr("type", "submit")
            .attr("form", "new-video")
            .class("btn", "solid")
            .disabled(blocked)
            .children("Brainstorm first"),
        ),
    ],
  });
});
