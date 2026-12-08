// Saving the draft, the slow jobs, files you add, the rendered video and the notes of finished work.
import { EditorDef, Job } from "./Editor.def.ts";
import { chosenLineOf } from "./Editor.logic.ts";
import {
  adopt,
  updatedFromChat,
  changedChatScript,
  changedSettings,
  choose,
  exportVideo,
  exported,
  failedJob,
  failedSave,
  failedUpload,
  finishedJob,
  pickedFile,
  redo,
  rejectedFile,
  removedMusic,
  request,
  savedScript,
  tickedJob,
  undo,
  uploaded,
  waitedLongEnough,
} from "./Editor.steps.ts";

export const workUpdate = {
  WaitedLongEnough: EditorDef.update("WaitedLongEnough", ($) => waitedLongEnough($)),
  SucceededSaveScript: EditorDef.update("SucceededSaveScript", ($, { problems, state }) =>
    savedScript($, problems, state),
  ),
  FailedSaveScript: EditorDef.update("FailedSaveScript", ($, { message }) =>
    failedSave($, message),
  ),
  TickedJob: EditorDef.update("TickedJob", ($) => tickedJob($)),
  SucceededRunJob: EditorDef.update("SucceededRunJob", ($, { result }) => finishedJob($, result)),
  FailedRunJob: EditorDef.update("FailedRunJob", ($, { message }) => failedJob($, message)),
  CompletedDownloadRender: EditorDef.update("CompletedDownloadRender", ($, { title, path }) =>
    exported($, title, path),
  ),
  SucceededUploadMedia: EditorDef.update("SucceededUploadMedia", ($, { use, outcome }) =>
    uploaded($, use, outcome),
  ),
  FailedUploadMedia: EditorDef.update("FailedUploadMedia", ($, { message }) =>
    failedUpload($, message),
  ),
  ChangedVideoSelect: EditorDef.update("ChangedVideoSelect", ($, { name }) =>
    request($, Job.Load({ name })),
  ),
  ClickedUndo: EditorDef.update("ClickedUndo", ($) => undo($)),
  ClickedRedo: EditorDef.update("ClickedRedo", ($) => redo($)),
  ChoseStep: EditorDef.update("ChoseStep", ($, { id }) => choose($, id)),
  ClickedExport: EditorDef.update("ClickedExport", ($) => exportVideo($)),
  ClickedRenderAgain: EditorDef.update("ClickedRenderAgain", ($) =>
    request($, Job.Render({ thenExport: false })),
  ),
  RequestedCloseRendered: EditorDef.update("RequestedCloseRendered", ($) =>
    $.evolve({ showRendered: false }),
  ),
  ChoseSceneFormFile: EditorDef.update("ChoseSceneFormFile", ($, { file }) =>
    pickedFile($, file, "scene"),
  ),
  RejectedSceneFormFile: EditorDef.update("RejectedSceneFormFile", ($, { reason }) =>
    rejectedFile($, reason),
  ),
  ChoseDropFile: EditorDef.update("ChoseDropFile", ($, { file }) => pickedFile($, file, "scene")),
  RequestedUploadMedia: EditorDef.update("RequestedUploadMedia", ($, { file }) =>
    pickedFile($, file, "library"),
  ),
  RejectedMedia: EditorDef.update("RejectedMedia", ($, { reason }) => rejectedFile($, reason)),
  RejectedDropFile: EditorDef.update("RejectedDropFile", ($, { reason }) =>
    rejectedFile($, reason),
  ),
  ChoseVideoSettingsMusic: EditorDef.update("ChoseVideoSettingsMusic", ($, { file }) =>
    pickedFile($, file, "music"),
  ),
  RequestedChangeVideoSettings: EditorDef.update("RequestedChangeVideoSettings", ($, { draft }) =>
    changedSettings($, draft),
  ),
  RequestedOpenVideoSettings: EditorDef.update("RequestedOpenVideoSettings", ($) =>
    $.evolve({ settingsOpen: true }),
  ),
  RequestedCloseVideoSettings: EditorDef.update("RequestedCloseVideoSettings", ($) =>
    $.evolve({ settingsOpen: false }),
  ),
  RequestedRemoveMusicVideoSettings: EditorDef.update("RequestedRemoveMusicVideoSettings", ($) =>
    removedMusic($),
  ),
  RequestedThumbnailVideoSettings: EditorDef.update("RequestedThumbnailVideoSettings", ($) =>
    request($, Job.Thumbnail()),
  ),
  // A Short is built on its own, laid out for a tall picture. It does not need the wide render.
  RequestedShortVideoSettings: EditorDef.update("RequestedShortVideoSettings", ($, { part }) =>
    request($, Job.Short({ part })),
  ),
  ClickedUseVoice: EditorDef.update("ClickedUseVoice", ($, { source }) => {
    const line = chosenLineOf($.model);
    return line === undefined ? $ : request($, Job.Use({ line: line.index, source }));
  }),
  ClickedRemoveTake: EditorDef.update("ClickedRemoveTake", ($) => {
    const line = chosenLineOf($.model);
    return line === undefined ? $ : request($, Job.RemoveTake({ line: line.index }));
  }),
  ClickedPartBackToAi: EditorDef.update("ClickedPartBackToAi", ($) => {
    const line = chosenLineOf($.model);
    return line === undefined ? $ : request($, Job.Discard({ part: line.part }));
  }),
  DismissedNotice: EditorDef.update("DismissedNotice", ($, { id }) =>
    $.evolve({ notices: (notices) => notices.filter((shown) => shown.id !== id) }),
  ),
  RequestedShowRenderNotices: EditorDef.update("RequestedShowRenderNotices", ($) =>
    $.evolve({ showRendered: true }),
  ),
  // The chat and the teleprompter hand over the state they made. A take keeps your edits.
  UpdatedChatVideo: EditorDef.update("UpdatedChatVideo", ($, { state }) =>
    updatedFromChat($, state),
  ),
  ChangedChatScript: EditorDef.update("ChangedChatScript", ($) => changedChatScript($)),
  UpdatedTeleprompterVideo: EditorDef.update("UpdatedTeleprompterVideo", ($, { state }) =>
    adopt($, state, true),
  ),
  RequestedCloseTeleprompter: EditorDef.update("RequestedCloseTeleprompter", ($) =>
    $.evolve({ recording: null }),
  ),
};
