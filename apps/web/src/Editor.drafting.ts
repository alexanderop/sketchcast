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
} from "./Editor.steps.ts";

export const draftingUpdate = {
  ClickedNewVideo: EditorDef.update("ClickedNewVideo", ($) =>
    evolveDrafting($, { creating: true }),
  ),
  // What you typed stays when the dialog closes without a new video.
  ClosedDialog: EditorDef.update("ClosedDialog", ($) => evolveDrafting($, { creating: false })),
  TypedIdea: EditorDef.update("TypedIdea", ($, { text }) => evolveDrafting($, { idea: text })),
  TypedName: EditorDef.update("TypedName", ($, { text }) => evolveDrafting($, { newName: text })),
  PickedStyle: EditorDef.update("PickedStyle", ($, { style }) => evolveDrafting($, { style })),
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
