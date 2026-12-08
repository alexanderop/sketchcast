import { Case } from "@effect/ui/testing";

import { videoOf } from "../test/fixtures.ts";
import { draftOf } from "./domain/Draft.ts";
import { VideoSettings, type VideoSettingsProps } from "./VideoSettings.ts";

const base: VideoSettingsProps = {
  draft: draftOf(videoOf(3).state.video),
  name: "fixture",
  shots: ["release.png", "docs.png"],
  blocked: false,
  thumbnail: "",
  short: "",
  open: true,
};

// Each case is at /__workbench/VideoSettings/<key> while `pnpm exec vp dev` runs.
export const VideoSettingsCases = Case.make(VideoSettings, {
  closed: { props: { ...base, open: false } },
  open: { props: base },
  filled: {
    props: {
      ...base,
      draft: {
        ...base.draft,
        targetSeconds: 90,
        pronounce: { WebMCP: "web M C P", Nuxt: "nukst" },
        music: { file: "music/bed.mp3", volume: 0.2 },
        thumbnail: { text: "Vapor mode is finally here today", kicker: "NEW IN VUE" },
      },
      short: "out/fixture-short.mp4?v=3",
    },
  },
  blocked: { props: { ...base, blocked: true } },
});
