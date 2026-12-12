// Fixed vector vocabulary. User data only selects a drawing, state and palette colour.
import type { Illustration } from "@sketchcast/contracts/director";
import { t } from "../scenes/shared.ts";

const ink = "#101927",
  paper = "#fff1cc",
  metal = "#95abbb",
  shade = "#36435d",
  paint = "currentColor";
const repeat = (count: number, draw: (i: number) => string) =>
  Array.from({ length: count }, (_, i) => draw(i)).join("");
const path = (d: string, fill = "none", stroke = ink, width = 4) =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
const oval = (
  x: number,
  y: number,
  rx: number,
  ry: number,
  fill: string,
  stroke = ink,
  width = 4,
) =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
const group = (transform: string, body: string) => `<g transform="${transform}">${body}</g>`;
const glint = (x: number, y: number, r: number, color: string) =>
  group(
    `translate(${x} ${y}) scale(${r / 10})`,
    path("M0 -12 Q1 -1 9 0 Q1 1 0 12 Q-1 1 -9 0 Q-1 -1 0 -12Z", color, "none"),
  );
const hatch = (x: number, y: number, n: number) =>
  group(
    `translate(${x} ${y})`,
    repeat(n, (i) => path(`M${i * 5} 0 l-5 8`, "none", ink, 1.8)),
  );
function pilot(state: Illustration["state"]) {
  const expression =
    state === "success"
      ? "M73 87 q9 -17 18 0 M119 87 q9 -17 18 0"
      : state === "error"
        ? "M73 75 l17 17 m0 -17 l-17 17 M118 75 l17 17 m0 -17 l-17 17"
        : state === "working"
          ? "M74 83 l15 3 M120 86 l15 -3"
          : "M83 76 v13 M128 76 v13";
  return [
    path(
      "M40 118 Q19 116 21 145 L24 173 Q26 185 50 182 L153 182 Q177 178 175 156 L176 133 Q173 118 156 120Z",
      shade,
    ),
    path("M58 123 Q29 135 32 171 L33 186 Q101 202 168 185 Q173 140 144 126Z", paper),
    path("M35 157 l27 -9 -6 22 -23 6 M165 157 l-25 -9 5 22 22 6", paint),
    path("M57 190 l7 -55 74 1 7 54", paint),
    path("M76 162 h48 v23 H76Z", shade),
    oval(86, 174, 4, 4, paint, ink, 2),
    path("M98 171 h17 m-17 6 h10", "none", paper, 2),
    oval(100, 135, 53, 18, metal),
    oval(100, 129, 53, 17, shade),
    path("M43 81 L32 26", "none", paper, 5),
    oval(32, 23, 8, 8, paint),
    path("M29 87 Q26 18 94 13 Q164 7 173 77 Q180 139 106 140 Q34 143 29 87Z", paper),
    path("M41 54 Q65 7 126 22 Q83 20 61 48Z", paint, "none"),
    path("M38 88 Q41 132 94 134 L78 124 Q51 117 38 88Z", metal, "none"),
    oval(35, 87, 14, 24, paint),
    oval(165, 84, 14, 24, paint),
    path("M44 76 Q48 43 99 42 Q157 39 160 79 Q166 121 106 124 Q38 127 44 76Z", shade),
    path("M49 85 Q61 58 114 60 Q153 62 156 89 Q151 120 106 120 Q52 123 49 85Z", ink, "none"),
    path("M57 69 Q67 51 98 51 M108 51 l7 1", "none", paper, 4),
    `<g data-live="eyes">${path(expression, "none", paint, 7)}</g>`,
    path(state === "error" ? "M96 105 q9 -9 17 0" : "M96 99 q9 10 18 0", "none", paint, 3),
    hatch(48, 110, 4),
    glint(170, 38, 10, paint),
    glint(185, 55, 5, paper),
  ].join("");
}
function rocket() {
  return [
    `<g data-live="flame">${path("M79 145 Q68 165 87 185 L91 174 L100 198 Q130 165 119 144Z", "#ff7449")}${path("M91 150 L100 181 L112 151Z", paper, "none")}</g>`,
    path("M80 131 L75 152 Q99 158 125 152 L118 130Z", metal),
    path("M69 85 Q35 103 36 151 L79 129 M130 85 Q168 104 163 151 L122 129", paint),
    path("M72 138 Q40 64 100 5 Q158 60 128 138 Q99 145 72 138Z", paper),
    path("M102 10 Q146 73 111 139 L128 136 Q154 67 102 10", metal, "none"),
    path("M72 45 Q77 28 100 5 Q119 23 128 44 Q100 38 72 45Z", paint),
    oval(100, 80, 24, 24, paint),
    oval(100, 80, 17, 17, ink),
    path("M90 80 Q91 72 101 70", "none", paper, 4),
    path("M68 124 Q95 130 132 124 L128 138 Q100 144 72 138Z", paint),
    hatch(108, 110, 5),
    path("M57 52 l-4 18 M146 32 l6 17 M49 153 l-2 17 M149 153 l2 20", "none", paint, 2.4),
    glint(39, 77, 11, paper),
    glint(161, 66, 8, paint),
  ].join("");
}
function ticket() {
  return (
    path(
      "M8 49 Q75 46 191 49 L191 86 C170 88 171 112 192 114 L191 151 Q72 155 8 151 L8 114 C30 111 30 88 8 86Z",
      paint,
    ) +
    path(
      "M25 61 L134 60 L133 140 L23 139 M144 54 v10 m0 8 v10 m0 8 v10 m0 8 v10 m0 8 v10",
      "none",
      ink,
      2.4,
    ) +
    repeat(9, (i) => path(`M154 ${64 + i * 9} h23`, "none", ink, (i % 3) + 2)) +
    group("translate(36 57) scale(.43)", rocket())
  );
}
function machine(kind: Illustration["kind"], state: Illustration["state"]) {
  const lamp =
    state === "error"
      ? "#ff6962"
      : state === "success"
        ? "#90efbd"
        : state === "idle" || !state
          ? metal
          : ink;
  const lights = (y: number) =>
    `<g data-live="led">${repeat(3, (i) => oval(119 + i * 15, y, 4.6, 4.6, lamp, ink, 1.8))}</g>`;
  if (kind === "database")
    return (
      repeat(3, (i) => {
        const y = 43 + i * 45;
        return (
          path(
            `M24 ${y} v42 c0 26 152 26 152 0 v-42 c0 24 -152 24 -152 0 Z`,
            i === 1 ? paper : paint,
          ) +
          (i ? "" : oval(100, y, 76, 18, paper)) +
          path(`M35 ${y + 18} q24 10 64 9`, "none", ink, 2.5) +
          hatch(47, y + 33, 5) +
          lights(y + 35)
        );
      }) +
      oval(100, 43, 51, 10, paint, ink, 2) +
      path("M67 42 q19 -8 42 -6", "none", paper, 3)
    );
  if (kind === "server")
    return repeat(3, (i) =>
      group(
        `translate(0 ${i * 48})`,
        path("M21 27 H179 L176 73 H23Z", i === 1 ? paper : paint) +
          path("M37 45 h46 m-46 9 h35", "none", ink, 4) +
          lights(50),
      ),
    );
  return (
    path("M18 29 Q101 22 181 29 L184 149 Q113 156 16 151Z", paper) +
    path("M28 52 H172 V139 H28Z", ink) +
    path("M46 78 l19 16 -19 16 M78 111 h36", "none", paint, 7) +
    lights(40) +
    path("M83 153 l-5 20 -29 4 104 1 -30 -5 -5 -20", metal)
  );
}
function sky() {
  let seed = 771;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return (
    path("M0 0 H1600 V900 H0Z", "#111a2b", "none") +
    path(
      "M-50 700 Q650 90 1660 150 M-50 750 Q650 105 1660 175 M-50 800 Q650 130 1660 200",
      "none",
      "#1d2b41",
      1.6,
    ) +
    repeat(166, (i) => {
      const x = Math.round(rand() * 1600),
        y = Math.round(rand() * 900),
        r = rand() * 2 + 0.5;
      return i % 17 === 0
        ? glint(x, y, r * 4, "#607897")
        : oval(x, y, r, r, i % 6 ? "#41536c" : "#9faab5", "none");
    }) +
    group(
      "translate(1450 95) rotate(-23)",
      oval(0, 0, 50, 49, shade, metal, 2) +
        path("M-48 -8 Q-9 -18 44 -16 M-38 26 Q-3 15 45 19", "none", "#546784", 7) +
        path("M-48 -9 C-193 6 169 19 48 -8", "none", metal, 4),
    ) +
    path("M-30 866 Q713 763 1630 860 V920 H-30Z", "#263650", "#526685", 3) +
    repeat(17, () =>
      oval(
        Math.round(rand() * 1600),
        Math.round(866 + rand() * 39),
        10 + rand() * 65,
        3 + rand() * 9,
        "#182538",
        "#354863",
        2,
      ),
    )
  );
}
function artBody({ kind, state }: Illustration) {
  switch (kind) {
    case "browser":
      return (
        path("M11 33 Q96 30 189 33 L187 168 Q105 166 12 169Z", paper) +
        path("M11 33 H189 V60 H11Z", paint) +
        repeat(3, (i) => oval(24 + i * 12, 46, 3, 3, ink, ink, 1)) +
        path("M82 46 H172", "none", paper, 6) +
        path("M27 77 H93 L92 148 H27Z", shade) +
        path("M35 135 L49 110 L59 122 L72 98 L86 135Z", paint, ink, 2) +
        oval(47, 93, 7, 7, paper, ink, 2) +
        path("M108 87 h60 M108 101 h43 M108 116 h54", "none", ink, 5) +
        path("M108 131 h48 v15 h-48Z", paint, ink, 3)
      );
    case "branch":
      return (
        path("M60 26 V174 M60 144 C60 99 140 132 140 73 V50", "none", paper, 9) +
        oval(60, 32, 17, 17, paint) +
        oval(60, 97, 17, 17, paint) +
        oval(60, 165, 17, 17, paint) +
        oval(140, 46, 18, 18, paper) +
        path("M131 46 l7 7 12 -14", "none", ink, 4) +
        glint(160, 88, 10, paint)
      );
    case "queue":
      return repeat(3, (i) =>
        group(
          `translate(${i * 35 - 35} ${13 - i * 7}) rotate(${i * 9 - 9} 100 100)`,
          path("M48 38 H152 V162 H48Z", i === 2 ? paint : paper) +
            path("M64 60 h39 M64 81 h69 M64 97 h55", "none", ink, 5) +
            hatch(72, 134, 8) +
            oval(125, 132, 13, 13, paper, ink, 3),
        ),
      );
    case "object":
      return (
        path("M100 13 L182 56 L182 147 L100 190 L18 147 L18 56Z", paint) +
        path("M100 13 L182 56 L100 99 L18 56Z", paper) +
        path("M100 99 L182 56 V147 L100 190Z", metal) +
        path("M49 39 L130 84 L130 120 L148 110 V74 L67 30Z", paint, ink, 3) +
        hatch(40, 128, 6)
      );
    case "agent":
      return (
        path("M100 53 V26", "none", metal, 6) +
        oval(100, 22, 10, 10, paint) +
        path("M31 87 H13 V130 H31 M169 87 H187 V130 H169", paint) +
        path(
          "M30 78 Q30 50 61 50 H139 Q170 50 170 78 V138 Q170 165 136 165 H64 Q30 165 30 138Z",
          paper,
        ) +
        path(
          "M43 85 Q43 68 64 68 H136 Q157 68 157 85 V118 Q157 132 139 132 H61 Q43 132 43 118Z",
          ink,
        ) +
        path(
          state === "error"
            ? "M62 88 l20 22 m-20 0 l20 -22 M117 88 l20 22 m-20 0 l20 -22"
            : state === "success"
              ? "M61 103 q11 -22 22 0 M117 103 q11 -22 22 0"
              : state === "working"
                ? "M62 98 h20 M117 98 h20"
                : "M72 91 v14 M128 91 v14",
          "none",
          paint,
          9,
        ) +
        hatch(84, 143, 9) +
        glint(169, 40, 12, paint)
      );
    case "astronaut":
      return pilot(state);
    case "rocket":
      return rocket();
    case "ticket":
      return ticket();
    case "orbit":
      return sky();
    case "database":
    case "terminal":
    case "server":
      return machine(kind, state);
    case "envelope":
      return (
        path("M12 43 Q100 39 188 43 L187 157 H12Z", paint) +
        path("M12 154 L97 85 L187 154 M12 44 L99 120 L188 43", paper) +
        oval(100, 111, 15, 15, paint)
      );
    case "shield":
      return (
        path("M100 8 Q142 34 180 34 Q192 145 100 191 Q9 148 20 34 Q71 30 100 8Z", paint) +
        path("M100 30 Q137 49 159 50 Q164 131 100 169 Q38 136 41 50Z", ink) +
        path(
          state === "error" ? "M74 75 L126 127 M125 75 L74 127" : "M63 96 L90 122 L138 71",
          "none",
          paint,
          13,
        )
      );
    case "burst":
      return repeat(14, (i) =>
        group(
          `rotate(${(i * 360) / 14} 100 100)`,
          path(`M100 28 l${i % 3} -${i % 2 ? 12 : 22}`, "none", paint, 4),
        ),
      );
    case "underline":
      return path("M3 16 Q68 4 196 8 Q86 7 28 22", "none", paint, 4);
  }
}
export function illustration(art: Illustration, color: string) {
  if (!/^#[a-f0-9]{6}$/i.test(color))
    throw new RangeError("Expected a six-digit illustration colour");
  const box = art.kind === "orbit" ? "1600 900" : art.kind === "underline" ? "200 28" : "200 200";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${box}" style="color:${color}" stroke-linecap="round" stroke-linejoin="round">${artBody(art)}</svg>`;
}
export function animateArt(art: Illustration, target: string, duration: number) {
  const blink = (part: string, props: string, seconds: number, pause: number) => {
    const cycles = Math.floor(duration / (2 * seconds + 2 * pause));
    if (!cycles) return [];
    return [
      `    tl.to("${target} [data-live='${part}']", { ${props}, transformOrigin:"50% 50%", duration:${seconds}, repeat:${cycles * 2 - 1}, yoyo:true, repeatDelay:${pause}, ease:"sine.inOut" }, ${t(pause)});`,
    ];
  };
  if (art.kind === "astronaut" && (!art.state || art.state === "idle"))
    return Array.from(
      { length: Math.floor((duration + 1) / 3) },
      (_, i) =>
        `    tl.to("${target} [data-live='eyes']", { scaleY:0.08, transformOrigin:"50% 50%", duration:0.09, repeat:1, yoyo:true }, ${t(1.7 + i * 3)});`,
    );
  if (art.kind === "rocket" || art.kind === "ticket") return blink("flame", "scaleY:0.73", 0.13, 0);
  if (["database", "terminal", "server"].includes(art.kind))
    return blink("led", "opacity:0.3", 0.54, 0);
  return [];
}
/**
 * The bob of a floating item: up and down by a few pixels for as long as the scene lasts, one
 * sine wave from its place at the first frame. It is written on the timeline, a quarter of a bob
 * up and then halves that turn around, so every frame follows from the second it is at.
 */
export function floatTweens(
  target: string,
  seed: number,
  duration: number,
  unit: number,
): string[] {
  const lift = Math.round(FLOAT.lift * unit * 10) / 10;
  const period = FLOAT.period + (seed % 7) * 0.12;
  const quarter = period / 4;
  const half = period / 2;
  const halves = Math.floor((duration - quarter) / half);
  if (halves < 1)
    return [
      `    tl.fromTo("${target}", { y: 0 }, { y: ${-lift}, duration: ${t(Math.max(0.1, duration))}, ease: "sine.inOut" }, 0);`,
    ];
  return [
    `    tl.fromTo("${target}", { y: 0 }, { y: ${-lift}, duration: ${t(quarter)}, ease: "sine.out" }, 0);`,
    `    tl.fromTo("${target}", { y: ${-lift} }, { y: ${lift}, duration: ${t(half)}, ease: "sine.inOut", repeat: ${halves - 1}, yoyo: true, immediateRender: false }, ${t(quarter)});`,
  ];
}

const FLOAT = { lift: 7, period: 3.4 };
