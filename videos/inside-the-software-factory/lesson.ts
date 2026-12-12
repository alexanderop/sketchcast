import {
  canvas,
  card,
  delay,
  enter,
  flow,
  onWord,
  panel,
  say,
  send,
} from "../../packages/core/src/motion.ts";
import type { CanvasItem, Move } from "../../packages/core/src/types.ts";
import { blue, green, pink, scene, verdict, reveal } from "./factory-scenes.ts";
export function lesson(lines: readonly string[]) {
  function frame(
    i: number,
    section: string,
    title: string,
    items: CanvasItem[],
    ...moves: (Move | Move[])[]
  ) {
    const a = scene(section, title, items, ...moves);
    return canvas(a.items, say(lines[i]!, a.moves));
  }
  function listing(
    i: number,
    file: string,
    title: string,
    lang: string,
    text: string,
    cue: string,
    foot: string,
    end: string,
  ) {
    const rows = text.split("\n").length;
    const columns = Math.max(...text.split("\n").map((line) => line.length));
    const h = Math.min(0.09, 0.36 / rows, 3.42 / columns) * rows;
    const x = 0.5 - ((columns * h) / rows) * 0.113;
    const snippet: CanvasItem = {
      id: "listing",
      is: "code",
      text,
      lang,
      x,
      y: 0.526 - h / 2,
      w: 1 - x - 0.03,
      h,
    };
    return frame(
      i,
      file,
      title,
      [panel("paper", [0.061, 0.292, 0.878, 0.47], "#202d3f"), snippet, verdict(foot, blue)],
      onWord(cue, enter("listing", "wipe", 0.52)),
      reveal(end),
    );
  }
  function pair(
    i: number,
    chapter: string,
    title: string,
    left: string,
    right: string,
    from: string,
    to: string,
    footer: string,
    end: string,
  ) {
    const link = send("path", [0.395, 0.5], [0.605, 0.5], green, 0.58);
    return frame(
      i,
      chapter,
      title,
      [
        card("from", left, [0.057, 0.394, 0.32, 0.212], blue),
        ...link.items,
        { ...card("to", right, [0.622, 0.394, 0.32, 0.212], green), fill: "solid" },
        verdict(footer),
      ],
      onWord(from, enter("from")),
      onWord(to, link.moves, delay(0.23, enter("to", "zoom"))),
      reveal(end),
    );
  }
  function track(
    i: number,
    section: string,
    title: string,
    words: [string, string][],
    footer: string,
    end: string,
  ) {
    const track = flow(
      words.map(([text, cue], j) => ({
        id: "stage" + j,
        text,
        cue,
        color: ([blue, pink, green] as const)[j]!,
      })),
    );
    return frame(i, section, title, [...track.items, verdict(footer)], track.moves, reveal(end));
  }
  return { frame, track, pair, listing };
}
