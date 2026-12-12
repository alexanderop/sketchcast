# Sketchcast editor UI

Run `pnpm ui` or `pnpm storybook` from the repository root. Open [Sketchcast UI](http://127.0.0.1:6006/?path=/story/overview-sketchcast-ui--gallery). No video server is needed.

- [Button](http://127.0.0.1:6006/?path=/story/components-button--default) has controls for text, variant, size and disabled state.
- [Scroll area](http://127.0.0.1:6006/?path=/story/components-scroll-area--long-script) has a row-count control. Check it at narrow widths with the Viewport toolbar and use the Accessibility panel to inspect findings.
- [Inspector](http://127.0.0.1:6006/?path=/story/patterns-inspector--statement) and [Timeline](http://127.0.0.1:6006/?path=/story/editor-timeline--tracks) use the editor's existing Effect UI cases.

Run `pnpm storybook:test` in another terminal while the workshop is running. It mounts each entry in Chromium, samples the painted scrollbar, exercises keyboard input and verifies cleanup when switching stories. Run `pnpm storybook:build` for a standalone site in `apps/web/storybook-static/`.

For Effect UI debugging, `pnpm ui:workbench` still serves the [native workbench](http://localhost:4175/__workbench/). Both tools use the same cases.

## Building an editor view

Import from [Controls](../apps/web/src/ui/Controls.ts) and [Layout](../apps/web/src/ui/Layout.ts). Their view functions return typed Effect UI builders. Chain the feature's labels, refs, disabled state and messages onto them.

```ts
import * as UI from "./ui/Controls.ts";
import * as Layout from "./ui/Layout.ts";

Layout.ScrollArea(h, "pad")
  .attrs({ role: "region", "aria-label": "Scene properties" })
  .children(
    UI.PropertyField(h, "Title").children(
      UI.Input(h).value(model.title).on("input", ({ value }) => Msg.ChangedTitle({ value })),
    ),
    UI.Button(h, "solid").disabled(!model.title).on("click", Msg.Saved()).children("Save"),
  );
```

- Use Button, IconButton, Input, Select, Textarea, Checkbox, Slider, Switch and SegmentedControl with Segment. Buttons default to type button. Set type submit explicitly for form submission.
- Compose Panel, PanelHeader, ScrollArea, Toolbar and Separator. A scroll area needs a height constraint from its parent. Give it a name or the appropriate tab panel attributes. Tabs and TabButton supply the markup. The inspector owns its keyboard shortcuts and focus refs.
- Use DropdownMenu, Modal and Tip for overlays. Keep the open state in the parent model. The Effect UI kit handles positioning, dismissal and focus. See [the gallery source](../apps/web/src/ui/Gallery.cases.ts) for message mapping.
- Keep colours, font sizes, radii, native colour scheme and scrollbar colours in [style.css](../apps/web/src/style.css). Native scrollbar colours inherit even when a nested textarea or a specialized timeline owns overflow. Forced colours defer to the system.

## Extending the library

Create stories in [src/stories](../apps/web/src/stories). For example, a new timeline state can reuse a case directly.

```ts
export const Selected: StoryObj = {
  render: () => renderCase(TimelineCases.selected, "timeline"),
};
```

[renderCase](../apps/web/src/stories/renderCase.ts) starts a scoped Effect on mount and interrupts it on cleanup. Each Docs example lives in its own iframe because Effect UI derives ids from the component name. For plain view builders, add a state to [Specimen](../apps/web/src/ui/Specimen.cases.ts) so the workbench can render the same interaction.

Add a variant in the shared builder and its stylesheet, then show its states in the gallery. Use a plain view function for stateless markup and a kit primitive for interaction that needs focus or keyboard management. Check the installed version of the kit before using upstream examples.

Run `pnpm --filter @sketchcast/web test` and `pnpm --filter @sketchcast/web typecheck`. The conventions suite tracks legacy button and scrolling exceptions by file. Reduce the counts as you migrate them. New feature files start with no exceptions. Chromium exercises a 48-scene editor and a narrow gallery. When changing the palette, review the computed colours in the editor test and check with always-visible scrollbars.
