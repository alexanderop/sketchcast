// The look of a generated illustration: the same ground, ink and accent as the cards around it,
// so it reads as drawn for this video.
const STYLE = [
  "Only generate images. Do not read or edit code. Use your built-in image generation tool.",
  "One illustration, 16:9, 1600 x 900 pixels.",
  "Style: hand-drawn with a slightly wobbly white marker line (#f4f5f7) on a flat dark background of exactly #13171d. One accent colour, #ff6bed, used once for the thing the picture is about. No gradients, no shading, no 3D, no photo, lots of empty space, the subject centred with a wide margin.",
  // The scene around the picture carries the words, in the video's own typefaces.
  "No text, letters, numbers or logos anywhere in the picture.",
];

export const OUTPUT_FILE = "out.png";

export const promptFor = (subject: string) =>
  [
    ...STYLE,
    `Subject: ${subject.trim()}`,
    `Save it as ./${OUTPUT_FILE} in the current directory.`,
  ].join(" ");

// A file name that stays inside the video's images folder.
export const imageFileOf = (name: string) => {
  const slug = name
    .toLowerCase()
    .replace(/\.png$/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return `${slug || "image"}.png`;
};
