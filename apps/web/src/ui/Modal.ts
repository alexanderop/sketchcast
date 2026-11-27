// A modal dialog over a dimmed page. It wraps the kit's `Dialog`
// (focus kept inside and given back, Escape and a press outside reported as a close request), so
// the caller owns `open`, and the editor's toasts stay usable above it, which a native
// `<dialog>.showModal()` would make inert.
import type { View } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import { Dialog } from "@effect/ui-kit";

import "./Modal.css";

export interface ModalOptions<M, C> {
  // Needed when the caller draws more than one modal.
  readonly key?: string | undefined;
  readonly open: boolean;
  // Names the dialog for a screen reader, and is its heading unless `header` is false.
  readonly title: string;
  readonly description?: string | undefined;
  // False when the content draws its own heading: the title then only names the dialog.
  readonly header?: boolean | undefined;
  // `top` for a panel that grows downward, such as a search with results.
  readonly place?: "center" | "top" | undefined;
  // `dim` darkens the page without blurring it.
  readonly backdrop?: "blur" | "dim" | undefined;
  // The panel's size and padding, as a class of the caller's stylesheet.
  readonly panelClass?: string | undefined;
  // Escape, a press outside, and the browser's own close request.
  readonly onRequestedClose: M;
  // Mark the element that takes focus first with `.attr("autofocus", "")`; without one, the first
  // field or button takes it.
  readonly children: C;
}

export const Modal = <M, C extends View.Children<M>>(h: Html.H<M>, options: ModalOptions<M, C>) =>
  Dialog(h, {
    ...(options.key === undefined ? {} : { key: options.key }),
    props: { open: options.open },
    onEmit: {
      // The modal has no trigger of its own: the caller opens it.
      RequestedOpen: () => undefined,
      RequestedClose: () => options.onRequestedClose,
      Settled: () => undefined,
    },
    view: (dialog) =>
      h.span
        .class("ui-modal-anchor")
        .children(
          dialog
            .portal(h.dialog.class("ui-modal"))
            ?.children(
              dialog.backdrop(
                h.div.class("ui-modal-backdrop", options.backdrop === "dim" && "ui-modal-dim"),
              ),
              dialog
                .viewport(
                  h.div.class("ui-modal-viewport", options.place === "top" && "ui-modal-top"),
                )
                .children(
                  dialog
                    .popup(h.div.class("ui-modal-panel", options.panelClass))
                    .children(
                      options.header === false
                        ? dialog.title(h.h2.class("ui-visually-hidden")).children(options.title)
                        : h.header
                            .class("ui-modal-head")
                            .children(
                              dialog.title(h.h2.class("ui-modal-title")).children(options.title),
                              options.description !== undefined &&
                                dialog
                                  .description(h.p.class("ui-modal-description"))
                                  .children(options.description),
                            ),
                      h.div.class("ui-modal-body").children(options.children),
                    ),
                ),
            ),
        ),
  });
