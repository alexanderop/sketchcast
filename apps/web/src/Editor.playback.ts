// The playhead and the picture's shape. The monitor shows `time` and `playing` and asks for every
// change; the keyboard asks through the same steps.
import { EditorDef } from "./Editor.def.ts";
import {
  builtProgram,
  jump,
  replay,
  selectLine,
  reachedEnd,
  seek,
  stepFrames,
  toggle,
} from "./Editor.steps.ts";

export const playbackUpdate = {
  ClickedReplay: EditorDef.update("ClickedReplay", ($) => replay($, $.model.preview === "loop")),
  ClickedLoop: EditorDef.update("ClickedLoop", ($) =>
    $.model.preview === "loop" ? $.evolve({ preview: "off" }) : replay($, true),
  ),
  SoughtWord: EditorDef.update("SoughtWord", ($, { line, time }) =>
    seek(selectLine($, line), time),
  ),
  PlayedSentence: EditorDef.update("PlayedSentence", ($, { line }) =>
    replay(selectLine($, line), $.model.preview === "loop"),
  ),
  BuiltMonitorProgram: EditorDef.update("BuiltMonitorProgram", ($, { program }) =>
    builtProgram($, program),
  ),
  AdvancedMonitor: EditorDef.update("AdvancedMonitor", ($, { time }) => $.evolve({ time })),
  ReachedMonitorEnd: EditorDef.update("ReachedMonitorEnd", ($) => reachedEnd($)),
  RequestedToggleMonitor: EditorDef.update("RequestedToggleMonitor", ($) => toggle($)),
  RequestedStepMonitor: EditorDef.update("RequestedStepMonitor", ($, { frames }) =>
    stepFrames($, frames),
  ),
  RequestedJumpMonitor: EditorDef.update("RequestedJumpMonitor", ($, { by }) => jump($, by)),
  RequestedSeekMonitor: EditorDef.update("RequestedSeekMonitor", ($, { time }) => seek($, time)),
  RequestedSeekTimeline: EditorDef.update("RequestedSeekTimeline", ($, { time }) => seek($, time)),
  ClickedWide: EditorDef.update("ClickedWide", ($) => $.evolve({ tallView: false })),
  ClickedTall: EditorDef.update("ClickedTall", ($) => $.evolve({ tallView: true })),
};
