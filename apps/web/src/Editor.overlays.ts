// The keys, the palette, the shortcuts sheet, the tour and the panel sizes.
import * as Schema from "effect/Schema";

import { EditorDef } from "./Editor.def.ts";
import { closeTip } from "./ui/Tip.ts";
import { ranPaletteItem, runAction } from "./Editor.steps.ts";
import { Language } from "./i18n/texts.ts";
import { Preference, writePreference } from "./services/Preferences.ts";

const isLanguage = Schema.is(Language);

export const overlaysUpdate = {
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
  ChangedLanguageSelect: EditorDef.update("ChangedLanguageSelect", ($, { value }) =>
    !isLanguage(value) || value === $.model.language
      ? $.model
      : $.evolve({ language: value }).run(writePreference(Preference.language, value)),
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
    $.evolve({ timelineHeight: size }),
  ),
  RequestedOpenTip: EditorDef.update("RequestedOpenTip", ($, { key }) => $.evolve({ tip: key })),
  RequestedCloseTip: EditorDef.update("RequestedCloseTip", ($, { key }) =>
    $.evolve({ tip: (tip) => closeTip(tip, key) }),
  ),
};
