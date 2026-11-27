// In step with the server and the agent: the first video to open, a change on disk, the
// waveforms, and the agent steering this editor.
import { EditorDef } from "./Editor.def.ts";
import { isUnreachable } from "./Editor.logic.ts";
import {
  changedRoute,
  changedVoice,
  foundVersion,
  listedVideos,
  loadedChange,
  movedPlace,
  openedFromLibrary,
  readPeaks,
  tickedPoll,
  viewed,
  wentToLibrary,
} from "./Editor.steps.ts";

export const syncUpdate = {
  TickedPoll: EditorDef.update("TickedPoll", ($) => tickedPoll($, isUnreachable($.queries.videos))),
  SucceededCheckVersion: EditorDef.update("SucceededCheckVersion", ($, { name, version }) =>
    foundVersion($, name, version),
  ),
  FailedCheckVersion: EditorDef.update("FailedCheckVersion", ($) => $.evolve({ checking: false })),
  SucceededLoadChange: EditorDef.update("SucceededLoadChange", ($, { state }) =>
    loadedChange($, state),
  ),
  FailedLoadChange: EditorDef.update("FailedLoadChange", ($) => $.evolve({ checking: false })),
  ListedVideos: EditorDef.update("ListedVideos", ($, { names }) => listedVideos($, names)),
  ChangedVoice: EditorDef.update("ChangedVoice", ($) => changedVoice($)),
  SucceededReadPeaks: EditorDef.update("SucceededReadPeaks", ($, { name, peaks }) =>
    readPeaks($, name, peaks),
  ),
  // The old waveforms stay.
  FailedReadPeaks: EditorDef.update("FailedReadPeaks", ($) => $.model),
  Viewed: EditorDef.update("Viewed", ($, { view }) => viewed($, view)),
  ChangedRoute: EditorDef.update("ChangedRoute", ($, { route }) => changedRoute($, route)),
  MovedPlace: EditorDef.update("MovedPlace", ($) => movedPlace($)),
  OpenedLibraryVideo: EditorDef.update("OpenedLibraryVideo", ($, { name }) =>
    openedFromLibrary($, name),
  ),
  ClickedLibrary: EditorDef.update("ClickedLibrary", ($) => wentToLibrary($)),
};
