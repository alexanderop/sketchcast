// A built-in critic. The rules in rules.ts decide whether a script can be
// built. This looks at whether it will make a good video, measured against how
// LearnVue builds theirs. Advice never blocks a build.
import { scenesOf, type Scene, type Video } from "./types.ts";

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

/** What would make this script a better video. An empty list means the critic has nothing to add. */
export function advise(
  video: Video,
  /** The video the owner picked as the model, measured. The draft is held against it. */
  reference?: {
    readonly title: string;
    readonly wordsPerMinute: number;
    readonly secondsPerCut: number;
  },
): string[] {
  const scenes = scenesOf(video);
  if (!scenes.length) return [];
  const advice: string[] = [];
  const sentences = scenes.flatMap((scene) =>
    scene.type === "sketch" ||
    scene.type === "diagram" ||
    scene.type === "blocks" ||
    scene.type === "canvas"
      ? scene.steps.map((step) => step.say)
      : [scene.say],
  );

  // About two thirds of a LearnVue video is real material. Below a third, a video looks generated.
  const real = scenes.filter(
    (scene) =>
      scene.type === "shot" ||
      scene.type === "clip" ||
      scene.type === "cuts" ||
      scene.type === "camera",
  ).length;
  // An article has nothing to run: its proof is the passage on screen. But a recap explains the
  // article with pictures of its own; a row of quoted paragraphs is a slideshow of small text.
  const recap = video.source !== undefined;
  const quotes = scenes.filter((scene) => scene.type === "shot").length;
  if (recap && scenes.length >= 6 && quotes / scenes.length > 1 / 3) {
    advice.push(
      `${quotes} of ${scenes.length} scenes are screenshots of the article. Keep the headline and one or two passages, and turn the rest into pictures that explain: a chart for numbers, a sketch for how things connect, code or a terminal for what happened.`,
    );
  }
  // A tutorial is mostly code that grows, so it is not held to a third of real material. It still
  // has to show the result running, which the check for a clip below asks for.
  const tutorial = video.style === "tutorial";
  if (!recap && !tutorial && scenes.length >= 6 && real / scenes.length < 1 / 3) {
    advice.push(
      `Only ${real} of ${scenes.length} scenes show something real. Add screenshots of the sources or a recording of the thing working, until it is at least a third.`,
    );
  }
  const first = scenes[0]!;
  if (first.type === "statement" || first.type === "keyword") {
    advice.push(
      "The video opens on a card. Open on a real line of code or a real page, and name the topic in the second part.",
    );
  }
  // A report tells a story about the world. Its proof is the source on screen, not a demo.
  const report = video.style === "report";
  if (!recap && !report && scenes.length >= 8 && !scenes.some((scene) => scene.type === "clip")) {
    advice.push(
      "Nothing is shown running. Record the demo with `agent-browser record` and add it as a clip scene: it is the strongest proof.",
    );
  }
  // An explainer answers one question. A title that needs "and" promises two videos.
  const explainer = !recap && !tutorial && !report;
  if (explainer && /\band (how|why|what|when)\b/i.test(video.title)) {
    advice.push(
      `The title "${video.title}" promises two things. One video answers one question: make the first, and keep the second for its own video.`,
    );
  }
  // LearnVue says where the video is going in the first 20 seconds, as questions or "let's look at".
  const opening = sentences.slice(0, 5).join(" ");
  if (explainer && video.parts.length >= 3 && !/\?|\blet's\b/i.test(opening)) {
    advice.push(
      "The opening never says where the video is going. After the hook, add one sentence with the two or three questions it answers.",
    );
  }
  // Every claim gets a check the viewer could repeat. A part of only cards and diagrams is a claim.
  const proves = (scene: Scene) =>
    scene.type === "shot" ||
    scene.type === "clip" ||
    scene.type === "cuts" ||
    (scene.type === "blocks" && scene.blocks.some((block) => block.block === "terminal"));
  const unproven = video.parts.filter((part) => !part.scenes.some(proves)).map((part) => part.name);
  if (explainer && video.parts.length >= 3 && scenes.length >= 8 && unproven.length) {
    advice.push(
      `Nothing in ${unproven.map((name) => `"${name}"`).join(", ")} shows the claim being true. Give each part one check the viewer could repeat: a recording, a screenshot of devtools, or a terminal block.`,
    );
  }
  scenes.forEach((scene, i) => {
    const said =
      scene.type === "sketch" ||
      scene.type === "diagram" ||
      scene.type === "blocks" ||
      scene.type === "canvas"
        ? scene.steps.map((step) => step.say)
        : [scene.say];
    // Several pictures share the sentence, so each one holds for its share of the words.
    const pictures = scene.type === "cuts" ? Math.max(1, scene.cuts.length) : 1;
    for (const say of said) {
      if (words(say) / pictures > 18)
        advice.push(
          `Scene ${i + 1}: a sentence of ${words(say)} words holds the picture still for too long. Split it, or cut it to about 12.`,
        );
    }
  });
  scenes.forEach((scene, i) => {
    if (scene.type !== "sketch") return;
    const nodes = scene.rows.flatMap((row) => ("nodes" in row ? row.nodes : row)).length;
    // The diagram is scaled to fit the picture, so every extra row makes all of it smaller.
    if (scene.rows.length > 2 || nodes > 5) {
      advice.push(
        `Scene ${i + 1}: a diagram of ${scene.rows.length} rows and ${nodes} nodes is drawn small. Split it into two scenes of at most two rows and five nodes that reuse the same names.`,
      );
    }
  });
  for (let i = 0; i + 2 < scenes.length; i++) {
    const kind = scenes[i]!.type;
    if (
      (kind === "statement" || kind === "keyword") &&
      scenes[i + 1]!.type === kind &&
      scenes[i + 2]!.type === kind
    ) {
      advice.push(
        `Scenes ${i + 1} to ${i + 3} are three ${kind} cards in a row. Put something to look at between them.`,
      );
      break;
    }
  }
  const grows = scenes.some(
    (scene) =>
      scene.type === "blocks" &&
      scene.steps.some((step) => step.moves?.some((move) => move.do === "morph")),
  );
  if (tutorial && !grows) {
    advice.push(
      "The code never grows on screen. In a tutorial each step adds to the code of the step before: use a blocks scene with morph moves.",
    );
  }
  if (report) {
    // The picture of a report changes every few seconds. A sentence over one still is a slide.
    const pictures = scenes.reduce(
      (sum, scene) => sum + (scene.type === "cuts" ? scene.cuts.length : 1),
      0,
    );
    const spoken = sentences.reduce((sum, say) => sum + words(say), 0);
    const hold = spoken / 3.3 / pictures;
    if (scenes.length >= 6 && hold > 4) {
      advice.push(
        `A picture stays for about ${hold.toFixed(1)} seconds. A report changes it every 2 to 4: turn the long sentences into "cuts" scenes with two or three pictures each.`,
      );
    }
    const drawn = scenes.some(
      (scene) => scene.type === "cuts" && scene.cuts.some((cut) => cut.graphic !== undefined),
    );
    if (scenes.length >= 6 && !drawn) {
      advice.push(
        'Every picture is a screenshot, which looks like a slideshow. Draw the facts that have a shape: a "graphic" of kind grid, line, compare or count.',
      );
    }
    if (scenes.length >= 6 && (video.speed ?? 1) < 1.1) {
      advice.push(
        'The voice speaks at its normal speed, about 170 words a minute. A report runs near 200: set "speed": 1.2 at the top of the script.',
      );
    }
    const loud = scenes.filter(
      (scene) =>
        scene.type === "cuts" && scene.cuts.some((cut) => cut.caption || cut.marks || cut.notes),
    ).length;
    if (scenes.length >= 6 && loud / scenes.length < 1 / 4) {
      advice.push(
        "Few pictures are marked up. Put a caption of two to four words on the number or the name the sentence is about, run the marker over the quoted line, or draw a note (an arrow, a box, a sticker) at the spot that matters.",
      );
    }
  }
  advice.push(...craft(video, scenes, sentences, report));
  const seconds = sentences.reduce(
    (sum, say) => sum + (report ? words(say) / 3.3 + 0.3 : words(say) / 2.7 + 1),
    0,
  );
  // A video made only as a Short renders as one, and a Short that holds is under a minute.
  if (video.format === "short" && seconds > 60) {
    advice.push(
      `This runs about ${Math.round(seconds)} seconds. It is made only as a Short: keep the hook, the one thing and the result, under a minute. Past three minutes it does not render.`,
    );
  } else if (recap && seconds > 130) {
    advice.push(
      `This runs about ${Math.round(seconds)} seconds. A recap of an article is at most two minutes: keep every step of the explanation and cut the side points.`,
    );
  } else if (tutorial && seconds > 330) {
    advice.push(
      `This runs about ${Math.round((seconds / 60) * 10) / 10} minutes. A tutorial is three to five: cut a step that the example does not need, or make it two videos.`,
    );
  } else if (report && seconds > 360) {
    advice.push(
      `This runs about ${Math.round((seconds / 60) * 10) / 10} minutes. A report is three to six: cut the side story.`,
    );
  } else if (!tutorial && !report && seconds > 190) {
    advice.push(
      `This runs about ${Math.round((seconds / 60) * 10) / 10} minutes. One idea fits in one to three; a second idea is a second video.`,
    );
  }
  if (reference && scenes.length >= 6) {
    // The AI voice speaks about 170 words a minute at speed 1, with the pauses of the style.
    const spoken = sentences.reduce((sum, say) => sum + words(say), 0);
    const pace = Math.round(170 * (video.speed ?? 1));
    if (
      reference.wordsPerMinute > 0 &&
      Math.abs(pace - reference.wordsPerMinute) / reference.wordsPerMinute > 0.1
    ) {
      const speed = Math.min(
        1.5,
        Math.max(0.8, Math.round((reference.wordsPerMinute / 170) * 20) / 20),
      );
      advice.push(
        `Your reference "${reference.title}" speaks ${reference.wordsPerMinute} words a minute, and this draft about ${pace}. Set "speed": ${speed}.`,
      );
    }
    const pictures = scenes.reduce(
      (sum, scene) => sum + (scene.type === "cuts" ? scene.cuts.length : 1),
      0,
    );
    const hold = ((spoken / pace) * 60) / pictures;
    if (reference.secondsPerCut > 0 && hold > reference.secondsPerCut * 1.4) {
      advice.push(
        `Your reference changes the picture every ${reference.secondsPerCut} seconds, and this draft every ${hold.toFixed(1)}. Give the long sentences a second picture: a "cuts" scene, or another step in a "blocks" scene.`,
      );
    }
  }
  return advice;
}

// Words a viewer hears as an ad. A claim earns its place with the thing shown, not an adjective.
const HYPE =
  /\b(game[- ]?changer|revolutionary|revolutioni[sz]e|blazing(ly)?|insane(ly)?|crazy|mind[- ]?blowing|supercharge[sd]?|seamless(ly)?|effortless(ly)?|unleash|magical)\b/i;
const OPENER = /^(hey\b|hi\b|hello\b|welcome\b|in this video\b|today we\b)/i;
// A sentence that starts on one of these carries the last one on, the way a person talks.
const CONNECTOR = /^(so|and|but|now|then|that|which|because|here|this)\b/i;

// The habits the owner's guide asks for that a script can be measured on.
function craft(
  video: Video,
  scenes: ReadonlyArray<Scene>,
  sentences: ReadonlyArray<string>,
  report: boolean,
): string[] {
  const advice: string[] = [];
  const hype = sentences.find((say) => HYPE.test(say));
  if (hype)
    advice.push(
      `"${hype.match(HYPE)![0]}" sounds like an ad. State the claim flat and let the picture prove it.`,
    );
  if (OPENER.test(sentences[0] ?? ""))
    advice.push(
      "The first sentence greets or announces. Open on the thing itself: the result, the bug or the question.",
    );
  for (let i = 0; i + 1 < scenes.length; i++) {
    if (scenes[i]!.type === "code" && scenes[i + 1]!.type === "code") {
      advice.push(
        `Scenes ${i + 1} and ${i + 2} are two code cards in a row. Make them one blocks scene and morph the code, so the lines that stay keep their place.`,
      );
      break;
    }
  }
  scenes.forEach((scene, i) => {
    if (scene.type === "code" && /^\s*(\$ |pnpm |npm |npx |yarn )/m.test(scene.code))
      advice.push(
        `Scene ${i + 1}: a command shown as code. Put it in a terminal block, where it is typed out.`,
      );
  });
  const unfocused = scenes.flatMap((scene, i) =>
    scene.type === "shot" && !scene.focus ? [i + 1] : [],
  );
  if (unfocused.length)
    advice.push(
      `Scene ${unfocused.join(", ")}: a screenshot with no focus makes the viewer read a whole page. Capture it with --text to lift out the line the sentence is about.`,
    );
  video.parts.forEach((part) => {
    if (video.parts.length > 1 && part.scenes.length < 2)
      advice.push(
        `The part "${part.name}" has one scene. A part is one take and one thought of 2 to 5 scenes: join it to its neighbour.`,
      );
  });
  if (video.format === "short" && (video.parts.length !== 1 || scenes.length < 3))
    advice.push("A Short is one part of 3 to 5 scenes: the hook, the one thing and the result.");
  const into = scenes.filter((scene) => scene.into !== undefined).length;
  if (report && into > 0)
    advice.push("A report cuts hard. Take the into transitions off its scenes.");
  else if (scenes.length >= 6 && into > scenes.length / 2)
    advice.push(
      `${into} of ${scenes.length} scenes have a transition. Keep them for where the topic changes; a hard cut is the usual.`,
    );
  advice.push(...lettering(scenes));
  if (sentences.length >= 8) {
    const carried = sentences.filter((say) => CONNECTOR.test(say.trim())).length;
    if (carried / sentences.length < 1 / 6)
      advice.push(
        `Only ${carried} of ${sentences.length} sentences start with a word that carries the last one on (so, but, now, then). The voice reads as a list; join a few.`,
      );
  }
  return advice;
}

// The keys of a scene that hold words drawn on the picture. Code, terminal lines and the spoken
// sentence are not lettering.
const LETTERED = new Set(["text", "sub", "label", "title", "caption", "kicker", "items"]);
const shown = (value: unknown, key = ""): string[] => {
  if (typeof value === "string") return LETTERED.has(key) ? [value] : [];
  if (Array.isArray(value)) return value.flatMap((entry) => shown(entry, key));
  if (typeof value !== "object" || value === null) return [];
  if ("lang" in value || ("is" in value && value.is === "code")) return [];
  return Object.entries(value).flatMap(([name, entry]) => shown(entry, name));
};
const DASH = /\u2014| \u2013 /;
// "01 Setup", "[ 02 / 04 ] Build": a count worn as decoration.
const NUMBERED = /^\s*\[?\s*0\d\b(\s*\/\s*\d+)?\s*\]?[\s.:)]/;
const shouts = (text: string) =>
  words(text) >= 2 &&
  text.replace(/[^\p{L}]/gu, "").length >= 8 &&
  text === text.toUpperCase() &&
  text !== text.toLowerCase();

// The words on the picture: no dashes that only writing uses, no decorative numbering, no
// shouting, and few sizes.
function lettering(scenes: ReadonlyArray<Scene>): string[] {
  const advice: string[] = [];
  const listed = (test: (text: string) => boolean) =>
    scenes.flatMap((scene, i) => (shown(scene).some(test) ? [i + 1] : []));
  const dashed = listed((text) => DASH.test(text));
  if (dashed.length)
    advice.push(
      `Scene ${dashed.join(", ")}: a long dash in the words on screen. Use a comma or a colon, or make it two lines.`,
    );
  const numbered = listed((text) => NUMBERED.test(text));
  if (numbered.length)
    advice.push(
      `Scene ${numbered.join(", ")}: the words on screen start with a number like "01". Number only real steps, and then write "Step 1".`,
    );
  const shouted = listed(shouts);
  if (shouted.length)
    advice.push(
      `Scene ${shouted.join(", ")}: the words on screen are all capitals. Write them in sentence case and let size carry the weight.`,
    );
  scenes.forEach((scene, i) => {
    if (scene.type !== "canvas") return;
    const sizes = new Set(
      scene.items.filter((item) => item.is === "text").map((item) => item.h.toFixed(2)),
    );
    if (sizes.size > 3)
      advice.push(
        `Scene ${i + 1}: the canvas has text in ${sizes.size} sizes. Keep it to three: a title, the words, and a small note.`,
      );
  });
  return advice;
}
