// Optional research material for a video topic.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export interface FoundVideo {
  id: string;
  title: string;
  channel: string;
  seconds: number;
  views: number;
}

export interface Reference {
  id: string;
  title: string;
  channel: string;
  seconds: number;
  words: number;
  wordsPerMinute: number;
  hardCuts: number;
  /** Seconds between two hard cuts, on average. */
  secondsPerCut: number;
}

const YT = "yt-dlp";
const run = (args: string[], limit = 120_000) =>
  execFileSync(YT, ["--no-warnings", ...args], {
    encoding: "utf8",
    timeout: limit,
    stdio: ["ignore", "pipe", "ignore"],
    maxBuffer: 32 * 1024 * 1024,
  });

/** The id of a video, from its address or from the id itself. */
export function videoId(address: string): string {
  const found =
    /(?:v=|youtu\.be\/|shorts\/|embed\/)([\w-]{11})/.exec(address)?.[1] ??
    (/^[\w-]{11}$/.test(address.trim()) ? address.trim() : undefined);
  if (!found) throw new Error(`"${address}" is not the address of a YouTube video.`);
  return found;
}

// Words that say nothing about the topic. A search with them finds videos about other things.
const FILLER = new Set(
  "a an the and or but is it its are was what why how when should would could can do does i we you my our to of in on for with this that there be as at by from so if not about into than then".split(
    " ",
  ),
);

/** What to search for: the idea in its first words, without what a search engine trips over. */
export const queryOf = (idea: string) =>
  idea
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[^\p{L}\p{N}.+# -]/gu, " ")
    .split(/\s+/)
    .filter((word) => word && !FILLER.has(word.toLowerCase().replace(/[.:]$/, "")))
    .slice(0, 7)
    .join(" ");

/** One line of the search's output, or nothing when it is not a video that fits. */
export function parseFound(line: string): FoundVideo | undefined {
  const [id, channel, seconds, views, ...title] = line.split("\t");
  const length = Number(seconds);
  // A reference is a made video of a few minutes: no Short, no talk of an hour.
  if (!id || !/^[\w-]{11}$/.test(id) || !(length >= 60 && length <= 900)) return undefined;
  return {
    id,
    channel: channel || "unknown",
    seconds: Math.round(length),
    views: Number(views) || 0,
    title: title.join("\t").trim(),
  };
}

/** How many words of the search a title holds. A word counts once, whatever its case. */
export function overlap(query: string, title: string): number {
  const wanted = new Set(
    query
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word.length > 1),
  );
  const held = new Set(title.toLowerCase().split(/[^\p{L}\p{N}]+/u));
  return [...wanted].filter((word) => held.has(word)).length;
}

/**
 * The videos to offer, from what the search found. A title that shares two words with the search
 * is about the topic; one that shares a single word may only share a name ("Vapor" is also a
 * product), so those come last and only fill what is missing. One video per channel, so the
 * results cover different channels.
 */
export function chooseFound(
  query: string,
  found: ReadonlyArray<FoundVideo>,
  limit: number,
): FoundVideo[] {
  const seen = new Set<string>();
  const once = found.filter((video) => !seen.has(video.channel) && seen.add(video.channel));
  const close = once.filter((video) => overlap(query, video.title) >= 2);
  const loose = once.filter((video) => overlap(query, video.title) === 1);
  return [...close, ...loose].slice(0, limit);
}

/** Videos on YouTube that match an idea, the best match first. It needs no key. */
export function findVideos(idea: string, limit = 6): FoundVideo[] {
  const query = queryOf(idea);
  if (!query) return [];
  const search = () =>
    chooseFound(
      query,
      // YouTube orders by how well a video matches, and that order is kept inside each group.
      run([
        "--flat-playlist",
        "--print",
        "%(id)s\t%(channel)s\t%(duration)s\t%(view_count)s\t%(title)s",
        `ytsearch${limit * 5}:${query}`,
      ])
        .split("\n")
        .map(parseFound)
        .filter((video): video is FoundVideo => video !== undefined),
      limit,
    );
  // Now and then YouTube answers with a thin page that names no channels. One more try gets
  // the real one.
  const first = search();
  return first.length >= 2 ? first : search();
}

/** The spoken words of auto-subtitles, each line once. */
export function wordsOfSubtitles(vtt: string): string {
  const lines: string[] = [];
  for (const raw of vtt.split("\n")) {
    const line = raw.replace(/<[^>]*>/g, "").trim();
    if (!line || line.includes("-->") || /^(WEBVTT|Kind:|Language:)/.test(line)) continue;
    if (lines.at(-1) !== line) lines.push(line);
  }
  return [...new Set(lines)].join(" ");
}

/** The numbers of a video, from its length, its words and the times of its hard cuts. */
export function measured(
  video: Pick<Reference, "id" | "title" | "channel" | "seconds">,
  text: string,
  cuts: number,
): Reference {
  const words = text.split(/\s+/).filter(Boolean).length;
  return {
    ...video,
    words,
    wordsPerMinute: video.seconds > 0 ? Math.round((words / video.seconds) * 60) : 0,
    hardCuts: cuts,
    secondsPerCut: Math.round((video.seconds / Math.max(1, cuts)) * 10) / 10,
  };
}

/** Save measurements, a transcript and contact sheets for research. */
export function measureReference(dir: string, address: string): Reference {
  const id = videoId(address);
  const work = join(dir, "reference");
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  const [title = id, channel = "unknown", seconds = "0"] = run(
    [
      "-f",
      "bv*[height<=360]",
      "-o",
      join(work, "video.%(ext)s"),
      "--write-auto-subs",
      "--sub-langs",
      "en",
      "--sub-format",
      "vtt",
      "--print",
      "after_move:%(title)s\t%(channel)s\t%(duration)s",
      `https://www.youtube.com/watch?v=${id}`,
    ],
    600_000,
  )
    .trim()
    .split("\t");
  const files = readdirSync(work);
  const file = files.find((name) => name.startsWith("video.") && !name.endsWith(".vtt"));
  if (!file) throw new Error("The video could not be downloaded.");
  const subtitles = files.find((name) => name.endsWith(".vtt"));
  const text = subtitles ? wordsOfSubtitles(readFileSync(join(work, subtitles), "utf8")) : "";
  writeFileSync(join(work, "transcript.txt"), `${text}\n`);

  // A hard cut is a frame that differs from the one before it by more than a third.
  const cuts = countCuts(join(work, file));

  // A frame every 8 seconds, 25 to a sheet, for the agent to look at.
  execFileSync(
    "ffmpeg",
    [
      "-nostdin",
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-i",
      join(work, file),
      "-vf",
      "fps=1/8,scale=384:216,tile=5x5",
      join(work, "sheet-%d.png"),
    ],
    { stdio: "ignore" },
  );
  rmSync(join(work, file), { force: true });
  if (subtitles) rmSync(join(work, subtitles), { force: true });

  const reference = measured(
    { id, title, channel, seconds: Math.round(Number(seconds)) },
    text,
    cuts,
  );
  writeFileSync(join(dir, "reference.json"), `${JSON.stringify(reference, null, 2)}\n`);
  writeFileSync(join(dir, "reference.md"), describeReference(reference));
  return reference;
}

/** How many hard cuts a file has. ffmpeg reports each kept frame on its error stream. */
function countCuts(file: string): number {
  const report = spawnSync(
    "ffmpeg",
    [
      "-nostdin",
      "-hide_banner",
      "-i",
      file,
      "-vf",
      "select='gt(scene,0.3)',showinfo",
      "-f",
      "null",
      "-",
    ],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  // One line per frame starts with its number; the same line names its time more than once.
  return report.stderr.split("\n").filter((line) => /\] n:\s*\d+/.test(line)).length;
}

export function describeReference(reference: Reference): string {
  const minutes = `${Math.floor(reference.seconds / 60)}:${String(reference.seconds % 60).padStart(2, "0")}`;
  return `# Reference: ${reference.title}

By ${reference.channel}. https://www.youtube.com/watch?v=${reference.id}

- Length: ${minutes}
- Speaking speed: ${reference.wordsPerMinute} words a minute
- Hard cuts: ${reference.hardCuts}

The transcript and contact sheets are in reference/.
`;
}
