// A new video starts with an idea. The dialog only shows what the editor's `drafting` holds and
// sends what you do; Escape, a press outside and Cancel all close it the same way.
import { FORMATS, STYLES } from "./aiRequests.ts";
import { EditorDef, EditorMessage, type DraftingModel } from "./Editor.def.ts";
import { Modal } from "./ui/Modal.ts";
import "./NewVideo.css";

const PLACEHOLDER =
  "Vue 3.6 ships Vapor mode. What is it, and should I switch?  ·  or  ·  https://example.com/blog/a-post-worth-sharing";

// Why a button that needs the idea cannot run yet, shown as its tooltip.
const NO_IDEA = "Type an idea first";
const BUSY = "Wait until the running job finishes";

const lengthOf = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
const viewsOf = (views: number) =>
  views >= 1_000_000
    ? `${(views / 1_000_000).toFixed(1)}M views`
    : views >= 1_000
      ? `${Math.round(views / 1_000)}K views`
      : `${views} views`;

// Videos by other people on the same idea. One of them can be the model for how yours is made:
// its pace, its cuts and its order, never its words.
const references = EditorDef.fragment((h, drafting: DraftingModel) =>
  h.div.class("new-video-refs").children(
    h.div.class("new-video-refs-head").children(
      h.span
        .class("meta")
        .children(
          drafting.reference === null
            ? "Optional: pick a video whose style yours should follow."
            : "The draft will follow the style of the picked video.",
        ),
      h.button
        .attr("type", "button")
        .class("btn", "ghost", "small")
        .disabled(!drafting.idea.trim() || drafting.finding)
        .attr("title", drafting.idea.trim() ? undefined : NO_IDEA)
        .on("click", EditorMessage.ClickedFindReferences())
        .children(drafting.finding ? "Searching YouTube…" : "Find reference videos"),
    ),
    drafting.findFailed !== null &&
      h.p.class("meta").attr("role", "alert").children(`The search failed: ${drafting.findFailed}`),
    drafting.references.length > 0 &&
      h.ul.attr("aria-label", "Reference videos").children(
        drafting.references.map((video) => {
          const picked = drafting.reference === video.id;
          const watching = drafting.watching === video.id;
          return h.li
            .key(video.id)
            .class(picked && "picked")
            .children(
              watching
                ? h.iframe.attrs({
                    src: `https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1`,
                    title: video.title,
                    allow: "autoplay; encrypted-media; picture-in-picture",
                    allowfullscreen: "",
                  })
                : h.img.attrs({
                    src: `https://i.ytimg.com/vi/${video.id}/mqdefault.jpg`,
                    alt: "",
                    loading: "lazy",
                  }),
              h.span.class("about").children(
                h.strong(video.title),
                h.span
                  .class("meta")
                  .children(
                    `${video.channel} · ${lengthOf(video.seconds)} · ${viewsOf(video.views)}`,
                  ),
                h.span.class("acts").children(
                  h.button
                    .attr("type", "button")
                    .class("btn", "ghost", "small")
                    .attr("aria-label", `${watching ? "Stop" : "Watch"} ${video.title}`)
                    .on("click", EditorMessage.ClickedWatchReference({ id: video.id }))
                    .children(watching ? "Stop" : "Watch"),
                  h.button
                    .attr("type", "button")
                    .class("btn", picked ? "solid" : "ghost", "small")
                    .attr("aria-pressed", picked ? "true" : "false")
                    .attr("aria-label", `Use the style of ${video.title}`)
                    .on("click", EditorMessage.PickedReference({ id: video.id }))
                    .children(picked ? "Picked" : "Use this style"),
                ),
              ),
            );
        }),
      ),
  ),
);

export const NewVideo = EditorDef.fragment((h, drafting: DraftingModel, busy: boolean) => {
  const blocked = !drafting.idea.trim() || busy;
  const why = !drafting.idea.trim() ? NO_IDEA : busy ? BUSY : undefined;
  return Modal(h, {
    key: "newVideo",
    open: drafting.creating,
    title: "What is the video about?",
    description:
      "Enter a title and choose Start blank to write and record it yourself. For help from Claude, describe your idea and choose Brainstorm first or Draft right away.",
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
          h.fieldset.class("new-video-styles").children(
            h.legend.class("meta").children("Made as"),
            FORMATS.map((each) =>
              h.label.key(each.value).children(
                h.input
                  .attr("type", "radio")
                  .attr("name", "format")
                  .attr("value", each.value)
                  .checked(drafting.format === each.value)
                  .on("change", EditorMessage.PickedFormat({ format: each.value })),
                h.span.children(h.strong(each.label), h.span.class("meta").children(each.hint)),
              ),
            ),
          ),
          references(h, drafting),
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
            .attr("title", why)
            .on("click", EditorMessage.SubmittedIdea())
            .children("Draft right away"),
          h.button
            .attr("type", "button")
            .class("btn")
            .disabled(blocked)
            .attr("title", why)
            .on("click", EditorMessage.StartedBlank())
            .children("Start blank"),
          h.button
            .attr("type", "submit")
            .attr("form", "new-video")
            .class("btn", "solid")
            .disabled(blocked)
            .attr("title", why)
            .children("Brainstorm first"),
        ),
    ],
  });
});
