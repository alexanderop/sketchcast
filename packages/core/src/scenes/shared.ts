import { tall, theme } from "../theme.ts";

export const esc = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/\//g, "&#47;");

/** The largest font size, up to `max`, at which `chars` characters of a font fit in `width` pixels. */
export const fit = (chars: number, max: number, width: number, charWidth: number) =>
  Math.floor(Math.min(max, width / (Math.max(chars, 1) * charWidth)));

export const t = (seconds: number) => seconds.toFixed(2);

/** A scene file. HyperFrames reads everything inside `<template>` and drives the timeline registered under `id`. */
export function sceneFile(
  id: string,
  duration: number,
  style: string,
  body: string,
  timeline: string,
  driftEnabled = true,
): string {
  // In a tall picture the top belongs to the title and the bottom to the caption.
  // A stage that centres its content does so in the room between them.
  if (tall() && new RegExp(`#${id}-stage \\{[^}]*display: flex`).test(style)) {
    style += `\n    #${id}-stage { top: 260px !important; bottom: 540px !important; }`;
  }
  // The slow push-in rides on the board when there is one, so a zoom between scenes can
  // scale the stage without the two fighting over the same element.
  const drift = body.includes(`id="${id}-board"`) ? `${id}-board` : `${id}-stage`;
  return `<template>
  <style>
    @font-face { font-family: "Excalifont"; src: url("assets/fonts/Excalifont-Regular.woff2") format("woff2"); }
    #root { position: absolute; inset: 0; background: ${theme.ground}; color: ${theme.ink}; }
${style}
  </style>
  <div id="root" data-composition-id="${id}" data-width="${theme.width}" data-height="${theme.height}">
${body}
  </div>
  <script>
    const tl = gsap.timeline({ paused: true });
    // A slow push-in for the whole scene, so the picture never stands completely still.
    ${!driftEnabled ? "" : `tl.fromTo("#${drift}", { scale: 1 }, { scale: 1.04, duration: ${duration}, ease: "none" }, 0);`}
${timeline}
    window.__timelines["${id}"] = tl;
  </script>
</template>
`;
}
