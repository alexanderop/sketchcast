import { always } from "@antithesishq/bombadil";
import { actions, extract, registerCustomAction } from "@antithesishq/bombadil/browser";

const failure = extract(({ document }) => document.body.dataset.failure ?? "");
export const editorMatchesModel = always(() => failure.current === "");

const choices = extract(({ document }) =>
  Array.from(document.querySelectorAll("button"), (b) => b.textContent),
);
const step = registerCustomAction("editorStep", async (document, window, action: string) => {
  const response = await window.fetch(window.location.href, { method: "POST", body: action });
  document.body.innerHTML = await response.text();
  document.body.dataset.failure = document.querySelector("pre")?.textContent ?? "";
});
export const editorActions = actions(() => choices.current.map((action) => step(action)));
