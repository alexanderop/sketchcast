// The New video dialog, the requests the editor sends to the agent, and the agent's runs.
import { EditorDef } from "./Editor.def.ts";
import {
  anotherAngle,
  clearedChat,
  clickedBrainstorm,
  draftFromBrief,
  evolveDrafting,
  firstVersion,
  review,
  sceneAction,
  settledAgent,
  submittedIdea,
  startedBlank,
  findReferences,
} from "./Editor.steps.ts";

export const draftingUpdate = {
  // The reference videos belong to an idea. A dialog that opens empty starts without them.
  RequestedNewVideo: EditorDef.update("RequestedNewVideo", ($) =>
    $.model.drafting.idea.trim() === ""
      ? evolveDrafting($, {
          creating: true,
          references: [],
          reference: null,
          watching: null,
          findFailed: null,
        })
      : evolveDrafting($, { creating: true }),
  ),
  // Closing stops the video that plays in it.
  // What you typed stays when the dialog closes without a new video.
  ClosedDialog: EditorDef.update("ClosedDialog", ($) =>
    evolveDrafting($, { creating: false, watching: null }),
  ),
  TypedIdea: EditorDef.update("TypedIdea", ($, { text }) => evolveDrafting($, { idea: text })),
  TypedName: EditorDef.update("TypedName", ($, { text }) => evolveDrafting($, { newName: text })),
  PickedStyle: EditorDef.update("PickedStyle", ($, { style }) => evolveDrafting($, { style })),
  PickedFormat: EditorDef.update("PickedFormat", ($, { format }) => evolveDrafting($, { format })),
  ClickedFindReferences: EditorDef.update("ClickedFindReferences", ($) => findReferences($)),
  SucceededFindReferences: EditorDef.update("SucceededFindReferences", ($, { videos }) =>
    evolveDrafting($, { references: videos, finding: false }),
  ),
  FailedFindReferences: EditorDef.update("FailedFindReferences", ($, { message }) =>
    evolveDrafting($, { finding: false, findFailed: message }),
  ),
  ClickedWatchReference: EditorDef.update("ClickedWatchReference", ($, { id }) =>
    evolveDrafting($, { watching: (watching) => (watching === id ? null : id) }),
  ),
  // A second press on the picked one takes the pick back.
  PickedReference: EditorDef.update("PickedReference", ($, { id }) =>
    evolveDrafting($, { reference: (picked) => (picked === id ? null : id) }),
  ),
  StartedBlank: EditorDef.update("StartedBlank", ($) => startedBlank($)),
  SubmittedIdea: EditorDef.update("SubmittedIdea", ($) => submittedIdea($)),
  ClickedBrainstorm: EditorDef.update("ClickedBrainstorm", ($) => clickedBrainstorm($)),
  ClickedReview: EditorDef.update("ClickedReview", ($) => review($)),
  ClickedSceneAction: EditorDef.update("ClickedSceneAction", ($, { label }) =>
    sceneAction($, label),
  ),
  ClickedFirstVersion: EditorDef.update("ClickedFirstVersion", ($) => firstVersion($)),
  ClickedAnotherAngle: EditorDef.update("ClickedAnotherAngle", ($) => anotherAngle($)),
  ClickedDraftFromBrief: EditorDef.update("ClickedDraftFromBrief", ($) => draftFromBrief($)),
  ShowedChat: EditorDef.update("ShowedChat", ($) => evolveDrafting($, { seedHeld: false })),
  StartedChatAgent: EditorDef.update("StartedChatAgent", ($) =>
    evolveDrafting($, { agentWorking: true }),
  ),
  SettledChatAgent: EditorDef.update("SettledChatAgent", ($) => settledAgent($)),
  ClearedChat: EditorDef.update("ClearedChat", ($) => clearedChat($)),
};
