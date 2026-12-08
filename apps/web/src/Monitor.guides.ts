// The guides over the program monitor's picture: the action-safe and title-safe boxes, where a
// Short puts its title and captions, and a grid. Drawn by the editor over the frames, so they are
// never in the page that is rendered or in a still.
import type { Html } from "@effect/ui/html";
import { SAFE_BOXES, shortZones, type Zone } from "@sketchcast/core/shortZones";

import { type Guides, gridOf, pictureBox, type View } from "./Monitor.logic.ts";

const percent = (share: number) => `${share * 100}%`;

const placed = (zone: Zone) => ({
  left: percent(zone.x),
  top: percent(zone.y),
  width: percent(zone.w),
  height: percent(zone.h),
});

export const guidesLabel = (guides: Guides) =>
  guides === "off"
    ? "Show the safe areas"
    : guides === "safe"
      ? "Show the grid too"
      : "Hide the guides";

export const guidesView = <M>(
  h: Html.H<M>,
  options: {
    readonly guides: Guides;
    readonly tall: boolean;
    readonly split: boolean;
    readonly view: View;
  },
) => {
  const zones = options.tall ? shortZones(options.split) : undefined;
  const grid = gridOf(options.tall);
  return h.div
    .class("guides")
    .attr("aria-hidden", "true")
    .attr("data-guides", options.guides)
    .children(
      h.div
        .class("guide-picture")
        .style(placed(pictureBox(options.view)))
        .children(
          options.guides === "grid" &&
            h.div.class("guide-grid").style({
              backgroundSize: `calc(100% / ${grid.columns}) calc(100% / ${grid.rows})`,
            }),
          h.div.class("guide-box", "action").style(placed(SAFE_BOXES.action)),
          h.div.class("guide-box", "title").style(placed(SAFE_BOXES.title)),
          zones !== undefined &&
            h.div.class("guide-zone").style(placed(zones.title)).children(h.span.children("Title")),
          zones !== undefined &&
            h.div
              .class("guide-zone")
              .style(placed(zones.caption))
              .children(h.span.children("Captions")),
        ),
    );
};

// The way the pointer went in a drag recorded as moves, over the picture like the guides. It is
// drawn while the drag lasts and fades once it is let go.
export const trailView = <M>(
  h: Html.H<M>,
  trail: { readonly points: ReadonlyArray<readonly [number, number]>; readonly live: boolean },
  view: View,
) => {
  const points = trail.points.map(([x, y]) => `${x * 1000},${y * 1000}`).join(" ");
  return h.div
    .class("guides", "trail", !trail.live && "fading")
    .attr("aria-hidden", "true")
    .attr("data-trail", trail.live ? "live" : "fading")
    .children(
      h.div
        .class("guide-picture")
        .style(placed(pictureBox(view)))
        .children(
          h.svg
            .attrs({ viewBox: "0 0 1000 1000", preserveAspectRatio: "none" })
            .children(h.polyline.attrs({ points })),
        ),
    );
};

// What a drag snaps to, over the picture like the guides: the lines it lies on and the equal gaps
// it stands at, as shares of the picture. The page sends them while the drag lasts.
export const snapsView = <M>(
  h: Html.H<M>,
  snaps: {
    readonly guides: ReadonlyArray<SnapLine>;
    readonly gaps: ReadonlyArray<SnapLine>;
  },
  view: View,
) =>
  h.div
    .class("guides", "snaps")
    .attr("aria-hidden", "true")
    .attr("data-snaps", String(snaps.guides.length + snaps.gaps.length))
    .children(
      h.div
        .class("guide-picture")
        .style(placed(pictureBox(view)))
        .children(
          ...snaps.guides.map((line) =>
            h.div.class("snap-guide", line.axis).style(along(line, "across")),
          ),
          ...snaps.gaps.map((line) => h.div.class("snap-gap", line.axis).style(along(line, "on"))),
        ),
    );

interface SnapLine {
  readonly axis: "x" | "y";
  readonly at: number;
  readonly from: number;
  readonly to: number;
}

// A guide on the x axis stands upright at `at`, from `from` to `to` down the picture; a gap on the
// x axis lies level, from `from` to `to` across it, at the height `at`.
const along = (line: SnapLine, way: "across" | "on") => {
  const upright = (line.axis === "x") === (way === "across");
  const [start, end] = [Math.min(line.from, line.to), Math.max(line.from, line.to)];
  return upright
    ? { left: percent(line.at), top: percent(start), height: percent(end - start) }
    : { top: percent(line.at), left: percent(start), width: percent(end - start) };
};
