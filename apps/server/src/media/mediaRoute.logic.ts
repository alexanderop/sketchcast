import * as Option from "effect/Option";

import type { MediaRequest } from "./MediaLibrary.ts";

const sourceOf = (value: string | null | undefined): Option.Option<"ai" | "recorded"> =>
  value === "ai" || value === "recorded" ? Option.some(value) : Option.none();

// /media/_sfx/<file>, /media/_fonts/<file> and /media/<video>/<kind>/<...>
export const mediaRequestOf = (url: URL): Option.Option<MediaRequest> => {
  const [root, video, kind, ...rest] = url.pathname.split("/").slice(1).map(decodeURIComponent);
  if (root !== "media" || !video) return Option.none();
  if (video === "_sfx" || video === "_fonts") {
    return Option.some({
      kind: "asset",
      folder: video === "_sfx" ? "sfx" : "fonts",
      file: kind ?? "",
    });
  }
  const first = rest[0] ?? "";
  switch (kind) {
    case "shot":
      return Option.some({ kind: "shot", video, file: first });
    case "file":
      return rest.length > 0 ? Option.some({ kind: "file", video, segments: rest }) : Option.none();
    case "clip":
      return Option.some({
        kind: "clip",
        video,
        source: first === "recorded" ? "recorded" : "ai",
        hash: rest[1] ?? "",
      });
    case "video":
      return Option.some({ kind: "rendered", video, download: url.searchParams.has("download") });
    case "still":
      return Option.some({ kind: "still", video, scene: first });
    case "voice":
      return /^\d+$/.test(first)
        ? Option.some({
            kind: "voice",
            video,
            line: Number(first),
            source: sourceOf(url.searchParams.get("source")),
          })
        : Option.none();
    default:
      return Option.none();
  }
};
