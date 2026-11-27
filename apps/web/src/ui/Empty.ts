// Nothing to show yet: a heading in the hand font,
// a line in mono, and the buttons that start something. `size: "small"` is the quiet line inside a
// list, as the outline shows for an empty part.
import type { View } from "@effect/ui";
import type { Html } from "@effect/ui/html";

import "./Empty.css";

export interface EmptyOptions<D, A> {
  readonly title?: string | undefined;
  // Text, or children when it needs markup such as `<code>`.
  readonly description?: D | undefined;
  readonly actions?: A | undefined;
  readonly size?: "large" | "small" | undefined;
}

export const Empty = <
  M,
  D extends string | View.Children<M> = string,
  A extends View.Children<M> = [],
>(
  h: Html.H<M>,
  options: EmptyOptions<D, A>,
) =>
  h.div
    .class("ui-empty", options.size === "small" && "ui-empty-small")
    .children(
      h.div
        .class("ui-empty-head")
        .children(
          options.title !== undefined && h.h2.class("ui-empty-title").children(options.title),
          options.description !== undefined &&
            h.p.class("ui-empty-description").children(options.description),
        ),
      options.actions !== undefined &&
        options.actions.length > 0 &&
        h.div.class("ui-empty-actions").children(options.actions),
    );
