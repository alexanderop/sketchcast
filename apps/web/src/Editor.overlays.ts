// The keys, the palette, the shortcuts sheet, the tour and the panel sizes.
import { timelineKey } from "./Editor.logic.ts";
import { EditorDef, type EditorStep } from "./Editor.def.ts";
import { closeTip } from "./ui/Tip.ts";
import { propose, ranPaletteItem, runAction } from "./Editor.steps.ts";
import { Preference, writePreference } from "./services/Preferences.ts";

const rememberLayout = (s: EditorStep) => {
  const { state, workspace, timelineView, hideScript, hideInspector, zoom } = s.model;
  if (!state) return s;
  const layout = { workspace, timelineView, hideScript, hideInspector, zoom };
  return s
    .evolve({ layouts: (all) => ({ ...all, [state.name]: layout }) })
    .run(writePreference(Preference.layout(state.name), JSON.stringify(layout)));
};

export const overlaysUpdate = {
  ChangedQuickPrompt: EditorDef.update("ChangedQuickPrompt", ($, { text }) =>
    $.evolve({ quickPrompt: text }),
  ),
  ClosedQuickPrompt: EditorDef.update("ClosedQuickPrompt", ($) => $.evolve({ quickPrompt: null })),
  SentQuickPrompt: EditorDef.update("SentQuickPrompt", ($) => propose($)),
  ZoomedTimeline: EditorDef.update("ZoomedTimeline", ($, { zoom }) =>
    rememberLayout($.evolve({ zoom })),
  ),
  ChoseTimelineView: EditorDef.update("ChoseTimelineView", ($, { view }) =>
    rememberLayout($.evolve({ timelineView: view, focusMode: false })),
  ),
  ChoseWorkspace: EditorDef.update("ChoseWorkspace", ($, { workspace }) =>
    rememberLayout(
      $.evolve({
        workspace,
        hideScript: workspace === "design" || workspace === "storyboard",
        hideInspector: true,
        timelineView: workspace === "timing" ? "expanded" : "compact",
      }),
    ),
  ),
  ToggledScript: EditorDef.update("ToggledScript", ($) =>
    rememberLayout($.evolve({ hideScript: (hidden) => !hidden })),
  ),
  ToggledInspector: EditorDef.update("ToggledInspector", ($) =>
    rememberLayout($.evolve({ hideInspector: (hidden) => !hidden })),
  ),
  PressedShortcut: EditorDef.update("PressedShortcut", ($, { id }) => runAction($, id)),
  ClickedPaletteButton: EditorDef.update("ClickedPaletteButton", ($) =>
    $.evolve({ paletteOpen: true }),
  ),
  RequestedOpenPalette: EditorDef.update("RequestedOpenPalette", ($) =>
    $.evolve({ paletteOpen: true }),
  ),
  RequestedClosePalette: EditorDef.update("RequestedClosePalette", ($) =>
    $.evolve({ paletteOpen: false }),
  ),
  RanPaletteItem: EditorDef.update("RanPaletteItem", ($, { run }) => ranPaletteItem($, run)),
  RequestedOpenShortcuts: EditorDef.update("RequestedOpenShortcuts", ($) =>
    $.evolve({ shortcutsOpen: true }),
  ),
  RequestedCloseShortcuts: EditorDef.update("RequestedCloseShortcuts", ($) =>
    $.evolve({ shortcutsOpen: false }),
  ),
  RequestedTourShortcuts: EditorDef.update("RequestedTourShortcuts", ($) =>
    $.evolve({ shortcutsOpen: false, touring: true }),
  ),
  // Once, the first time a video is open and nothing else waits for you.
  ReadyForTour: EditorDef.update("ReadyForTour", ($) =>
    $.model.tourSeen ? $.model : $.evolve({ touring: true }),
  ),
  RequestedOpenTour: EditorDef.update("RequestedOpenTour", ($) => $.evolve({ touring: true })),
  RequestedCloseTour: EditorDef.update("RequestedCloseTour", ($) => $.evolve({ touring: false })),
  EndedTour: EditorDef.update("EndedTour", ($) =>
    $.evolve({ touring: false, tourSeen: true }).run(writePreference(Preference.tourSeen, true)),
  ),
  // The edge stores the size itself; the editor lays the panels out with it.
  RequestedSizeSceneList: EditorDef.update("RequestedSizeSceneList", ($, { size }) =>
    $.evolve({ sceneListWidth: size }),
  ),
  RequestedSizeInspector: EditorDef.update("RequestedSizeInspector", ($, { size }) =>
    $.evolve({ inspectorWidth: size }),
  ),
  RequestedSizeTimeline: EditorDef.update("RequestedSizeTimeline", ($, { size }) =>
    $.evolve({ [timelineKey($.model)]: size }),
  ),
  RequestedOpenTip: EditorDef.update("RequestedOpenTip", ($, { key }) => $.evolve({ tip: key })),
  RequestedCloseTip: EditorDef.update("RequestedCloseTip", ($, { key }) =>
    $.evolve({ tip: (tip) => closeTip(tip, key) }),
  ),
};
