// One slow step of the pipeline, run as its own process: `node job.ts '<json>'`.
// The steps are synchronous and take minutes, so the editor's server starts them here and stays
// free to answer the browser. The result is the last line of output, after RESULT_MARK.
import { join } from "node:path";
import { captionOf } from "./align.ts";
import { buildVideo, dirOf, loadVideo, renderVideo, snapshotVideo } from "./pipeline.ts";
import { saveSentenceTake, cutTake, transcribe, type TakeResult } from "./record.ts";
import { renderShortOnly } from "./short.ts";
import { linesOf } from "./speech.ts";
import { makeThumbnail } from "./thumbnail.ts";
import { generateVoice, voiceClips } from "./voice.ts";

export const RESULT_MARK = "@@sketchcast-job-result@@ ";

export type Job =
  // The AI voice for every sentence that has none.
  | { op: "voice"; name: string }
  // The AI voice for one sentence, by its number in the video.
  | { op: "voiceLine"; name: string; line: number }
  | { op: "render"; name: string }
  | { op: "thumbnail"; name: string }
  // Finds each sentence of a part in a recorded take and cuts the take up.
  | { op: "take"; name: string; part: number; sentence?: number; take: string }
  // What is said in a recording, as a caption.
  | { op: "caption"; file: string };

export interface JobResults {
  voice: null;
  voiceLine: null;
  render: { errors: string[]; warnings: string[] };
  thumbnail: null;
  take: TakeResult[];
  caption: string;
}

async function run(job: Job): Promise<JobResults[Job["op"]]> {
  switch (job.op) {
    case "voice": {
      const video = loadVideo(job.name);
      voiceClips(video, dirOf(job.name), linesOf(video));
      return null;
    }
    case "voiceLine": {
      const line = linesOf(loadVideo(job.name))[job.line];
      if (!line) throw new Error(`There is no sentence ${job.line + 1}.`);
      generateVoice(dirOf(job.name), [line]);
      return null;
    }
    case "render": {
      const video = loadVideo(job.name);
      if (video.format === "short") {
        await renderShortOnly(job.name, video);
        return { errors: [], warnings: [] };
      }
      const built = await buildVideo(job.name);
      const errors = built.findings.filter((finding) => finding.severity === "error");
      if (errors.length === 0) {
        snapshotVideo(job.name, built.plans);
        renderVideo(job.name, built.plans);
      }
      return {
        errors: errors.map((finding) => finding.text),
        warnings: built.findings.map((finding) => finding.text),
      };
    }
    case "thumbnail":
      await makeThumbnail(job.name, loadVideo(job.name));
      return null;
    case "take": {
      const lines = linesOf(loadVideo(job.name)).filter((line) => line.part === job.part);
      if (job.sentence !== undefined) {
        const line = lines[job.sentence];
        if (!line) throw new Error("This sentence no longer exists.");
        return [saveSentenceTake(dirOf(job.name), join(dirOf(job.name), "takes", job.take), line)];
      }
      return cutTake(dirOf(job.name), join(dirOf(job.name), "takes", job.take), lines);
    }
    case "caption":
      return captionOf(transcribe(job.file).map((word) => word.word));
  }
}

if (import.meta.main) {
  const job = JSON.parse(process.argv[2] ?? "{}") as Job;
  try {
    console.log(`${RESULT_MARK}${JSON.stringify({ ok: true, value: await run(job) })}`);
  } catch (error) {
    console.log(`${RESULT_MARK}${JSON.stringify({ ok: false, error: (error as Error).message })}`);
    process.exitCode = 1;
  }
}
