import { Case } from "@effect/ui/testing";

import type { ShownNotice } from "./domain/Editor.ts";
import { Notices } from "./Notices.ts";

const voice: ShownNotice = {
  id: 1,
  notice: { tone: "done", title: "The AI voice is ready", inTab: true },
};
const render: ShownNotice = {
  id: 2,
  notice: {
    tone: "done",
    title: "The video is rendered",
    description: "videos/webmcp/out/webmcp.mp4",
    action: "ShowRender",
    inTab: true,
  },
};
const failed: ShownNotice = {
  id: 3,
  notice: {
    tone: "failed",
    title: "Could not save the script",
    description: "Part 2, scene 3: a say has at most 26 words (it has 31)",
    inTab: false,
  },
};

// Each case is at /__workbench/Notices/<key> while `pnpm exec vp dev` runs. The notes are fixed to
// the top right, left of where the inspector would be. A done note leaves after six seconds.
export const NoticesCases = Case.make(Notices, {
  done: { props: { notices: [voice] } },
  failed: { props: { notices: [failed] } },
  render: { props: { notices: [render] } },
  three: { props: { notices: [failed, voice, render] } },
  empty: { props: { notices: [] } },
});
