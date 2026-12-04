// A small 16:9 picture of what a kind of scene looks like in the video: bars for lines of code, a
// page with a lifted region, a drawn arrow between two boxes. The scene picker shows one on every
// card, and the picture plays once while the pointer or the keyboard's focus is on the card.
import type { Html } from "@effect/ui/html";

import "./KindLook.css";

export type Look =
  | "code"
  | "shot"
  | "clip"
  | "cuts"
  | "split"
  | "morph"
  | "term"
  | "tree"
  | "bars"
  | "statement"
  | "keyword"
  | "sketch"
  | "canvas"
  | "sequence"
  | "timeline"
  | "mindmap"
  | "camera";

type Tone = "a" | "i" | "d" | "g" | "r" | "w";

export const KindLook = <M>(h: Html.H<M>, look: Look) => {
  const n = (value: number) => String(value);
  // A line of text or code, drawn as a rounded bar.
  const bar = (x: number, y: number, w: number, tone: Tone, extra?: string) =>
    h.rect
      .class("ui-look-bar", `t-${tone}`, extra)
      .attrs({ x: n(x), y: n(y), width: n(w), height: "5", rx: "2.5" });
  const box = (x: number, y: number, w: number, ht: number, extra?: string) =>
    h.rect
      .class("ui-look-box", extra)
      .attrs({ x: n(x), y: n(y), width: n(w), height: n(ht), rx: "4" });
  // A pen stroke that draws itself in on hover.
  const pen = (d: string, extra?: string) =>
    h.path.class("ui-look-pen", extra).attrs({ d, pathLength: "1" });
  const words = (x: number, y: number, text: string, extra: string) =>
    h.svgText
      .class("ui-look-words", extra)
      .attrs({ x: n(x), y: n(y), "text-anchor": "middle", "dominant-baseline": "central" })
      .children(text);

  const parts = (() => {
    switch (look) {
      case "code":
        return [
          bar(34, 26, 22, "a"),
          bar(60, 26, 48, "i"),
          bar(46, 38, 30, "w"),
          bar(80, 38, 34, "d"),
          bar(46, 50, 56, "g"),
          bar(34, 62, 10, "i"),
        ];
      case "shot":
        return [
          box(16, 10, 128, 70, "page"),
          h.line.class("ui-look-rule").attrs({ x1: "16", y1: "20", x2: "144", y2: "20" }),
          bar(26, 28, 60, "d"),
          bar(26, 62, 90, "d"),
          bar(26, 70, 70, "d"),
          h.g.class("ui-look-lift").children(box(30, 38, 100, 16, "focus"), bar(38, 43.5, 70, "i")),
        ];
      case "clip":
        return [
          box(16, 10, 128, 70, "page"),
          h.path.class("ui-look-play").attrs({ d: "M72 32 L92 44 L72 56 Z" }),
          h.line.class("ui-look-track").attrs({ x1: "28", y1: "70", x2: "132", y2: "70" }),
          h.line
            .class("ui-look-progress")
            .attrs({ x1: "28", y1: "70", x2: "132", y2: "70", pathLength: "1" }),
        ];
      case "cuts":
        return [
          h.g
            .class("ui-look-cut", "c1")
            .children(box(16, 10, 128, 70, "page"), bar(30, 40, 60, "d")),
          h.g
            .class("ui-look-cut", "c2")
            .children(box(16, 10, 128, 70, "page"), bar(50, 30, 70, "w")),
          h.g
            .class("ui-look-cut", "c3")
            .children(box(16, 10, 128, 70, "page"), words(80, 45, "WOW", "loud")),
        ];
      case "split":
        return [
          h.line.class("ui-look-rule", "dash").attrs({ x1: "80", y1: "14", x2: "80", y2: "76" }),
          bar(14, 26, 44, "d"),
          bar(22, 36, 36, "d"),
          bar(14, 46, 20, "d"),
          pen("M26 60 L36 70 M36 60 L26 70", "bad"),
          bar(94, 30, 40, "i"),
          pen("M106 60 L112 67 L124 55", "good"),
        ];
      case "morph":
        return [
          bar(34, 24, 50, "a"),
          bar(46, 36, 40, "i"),
          bar(46, 48, 62, "g", "grow"),
          bar(34, 60, 10, "i", "slide"),
        ];
      case "term":
        return [
          box(16, 12, 128, 66, "page"),
          h.circle.class("ui-look-dot").attrs({ cx: "26", cy: "21", r: "2.5" }),
          h.circle.class("ui-look-dot").attrs({ cx: "34", cy: "21", r: "2.5" }),
          h.circle.class("ui-look-dot").attrs({ cx: "42", cy: "21", r: "2.5" }),
          bar(26, 36, 6, "g"),
          bar(36, 36, 64, "i", "type"),
          bar(26, 50, 44, "d", "out"),
          h.rect.class("ui-look-caret").attrs({ x: "26", y: "62", width: "5", height: "7" }),
        ];
      case "tree":
        return [
          bar(36, 20, 24, "d"),
          bar(46, 32, 40, "d"),
          h.rect
            .class("ui-look-mark")
            .attrs({ x: "50", y: "41", width: "58", height: "11", rx: "3" }),
          bar(56, 44, 40, "a"),
          bar(46, 58, 30, "d"),
          bar(36, 70, 22, "d"),
        ];
      case "bars":
        return [
          h.line.class("ui-look-rule").attrs({ x1: "30", y1: "74", x2: "130", y2: "74" }),
          h.rect.class("ui-look-col", "t-d").attrs({ x: "44", y: "18", width: "26", height: "56" }),
          h.rect
            .class("ui-look-col", "t-a", "late")
            .attrs({ x: "90", y: "56", width: "26", height: "18" }),
        ];
      case "statement":
        return [words(80, 34, "ONE CLEAR", "loud"), words(80, 56, "CLAIM.", "loud accent")];
      case "keyword":
        return [words(80, 40, "ref()", "mono"), pen("M50 58 C70 55 92 56 110 58", "accent")];
      case "sketch":
        return [
          words(38, 45, "First", "hand"),
          box(96, 32, 48, 26, "hand-box"),
          words(120, 45, "Second", "hand small"),
          pen("M60 45 C70 41 80 41 90 45 M84 40 L90 45 L84 50", "draw"),
        ];
      case "canvas":
        return [
          h.rect
            .class("ui-look-shape", "filled")
            .attrs({ x: "18", y: "28", width: "42", height: "34", rx: "3" }),
          h.ellipse.class("ui-look-shape").attrs({ cx: "120", cy: "45", rx: "22", ry: "17" }),
          pen("M66 45 L94 45 M88 40 L94 45 L88 50", "draw"),
        ];
      case "sequence":
        return [
          box(22, 10, 36, 12, "head"),
          box(102, 10, 36, 12, "head"),
          h.line.class("ui-look-rule", "dash").attrs({ x1: "40", y1: "22", x2: "40", y2: "80" }),
          h.line.class("ui-look-rule", "dash").attrs({ x1: "120", y1: "22", x2: "120", y2: "80" }),
          pen("M40 40 L120 40 M114 36 L120 40 L114 44", "draw"),
          pen("M120 62 L40 62 M46 58 L40 62 L46 66", "draw late dashed"),
        ];
      case "timeline":
        return [
          h.line.class("ui-look-rule").attrs({ x1: "18", y1: "52", x2: "142", y2: "52" }),
          ...[34, 80, 126].flatMap((x, i) => [
            h.circle
              .class("ui-look-node", i === 2 && "accent")
              .attrs({ cx: n(x), cy: "52", r: "4.5" }),
            bar(x - 14, 32, 28, i === 2 ? "a" : "d"),
          ]),
        ];
      case "camera":
        return [
          box(16, 10, 128, 70, "page"),
          h.circle.class("ui-look-person").attrs({ cx: "80", cy: "40", r: "12" }),
          h.path
            .class("ui-look-person")
            .attrs({ d: "M54 80 C56 62 68 56 80 56 C92 56 104 62 106 80 Z" }),
          h.circle.class("ui-look-rec").attrs({ cx: "130", cy: "21", r: "4" }),
        ];
      case "mindmap":
        return [
          pen("M80 45 C64 40 54 26 36 24", "draw"),
          pen("M80 45 C64 50 54 64 36 66", "draw"),
          pen("M80 45 C96 40 106 26 124 24", "draw late"),
          pen("M80 45 C96 50 106 64 124 66", "draw late"),
          h.ellipse
            .class("ui-look-shape", "filled")
            .attrs({ cx: "80", cy: "45", rx: "16", ry: "10" }),
          bar(14, 21, 20, "d"),
          bar(14, 63, 20, "d"),
          bar(126, 21, 20, "d"),
          bar(126, 63, 20, "d"),
        ];
    }
  })();

  return h.svg
    .class("ui-look")
    .attrs({ viewBox: "0 0 160 90", "aria-hidden": "true", "data-look": look })
    .children(parts);
};
