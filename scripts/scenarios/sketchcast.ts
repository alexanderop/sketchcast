// What a scenario needs: the real server and editor, started on their own ports against a library
// in a temporary folder, and a browser pointed at them. Everything goes away on dispose.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { chromium, type Page } from "playwright";

const ROOT = NodePath.join(import.meta.dirname, "../..");
const SERVER_PORT = 4291;
const WEB_PORT = 4292;

export interface Script {
  readonly title: string;
  readonly parts: ReadonlyArray<{ readonly name: string; readonly scenes: ReadonlyArray<object> }>;
}

export interface App extends AsyncDisposable {
  readonly page: Page;
  // Opens the editor on a video of the library.
  readonly open: (video: string) => Promise<void>;
  readonly script: (video: string) => Script;
  readonly screenshot: (label: string) => Promise<void>;
}

// Resolves when the process prints `marker`, and rejects if it exits first.
const started = (child: NodeChildProcess.ChildProcess, marker: string) =>
  new Promise<void>((resolve, reject) => {
    let seen = "";
    const read = (chunk: Buffer) => {
      seen += chunk.toString();
      if (seen.includes(marker)) resolve();
    };
    child.stdout?.on("data", read);
    child.stderr?.on("data", read);
    child.once("exit", (code) =>
      reject(new Error(`Exited with ${code} before "${marker}":\n${seen}`)),
    );
  });

const stopped = (child: NodeChildProcess.ChildProcess) =>
  new Promise<void>((resolve) => {
    if (child.exitCode !== null) return resolve();
    child.once("exit", () => resolve());
    child.kill();
  });

// Starts the app with `videos` as its library: a script per video name.
export const sketchcast = async (
  videos: Readonly<Record<string, Script>>,
  microphone = false,
  prepare?: (library: string) => void,
): Promise<App> => {
  await using stack = new AsyncDisposableStack();

  const library = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "sketchcast-scenario-"));
  stack.defer(() => NodeFS.rmSync(library, { recursive: true, force: true }));
  for (const [name, script] of Object.entries(videos)) {
    NodeFS.mkdirSync(NodePath.join(library, name), { recursive: true });
    NodeFS.writeFileSync(
      NodePath.join(library, name, "script.json"),
      `${JSON.stringify(script, null, 2)}\n`,
    );
  }

  const bin = NodePath.join(library, ".bin");
  const attempts = NodePath.join(library, ".ai-attempts");
  if (microphone) {
    NodeFS.mkdirSync(bin);
    for (const name of ["uv", "claude"]) {
      NodeFS.writeFileSync(
        NodePath.join(bin, name),
        '#!/bin/sh\necho "$0" >> "$SKETCHCAST_AI_ATTEMPTS"\nexit 1\n',
        { mode: 0o755 },
      );
    }
    stack.defer(() => {
      if (NodeFS.existsSync(attempts))
        throw new Error(
          "AI called during manual editing: " + NodeFS.readFileSync(attempts, "utf8"),
        );
    });
  }
  prepare?.(library);
  const env = {
    PATH: microphone ? bin + NodePath.delimiter + process.env.PATH : process.env.PATH,
    SKETCHCAST_AI_ATTEMPTS: attempts,
    HOME: process.env.HOME,
    SKETCHCAST_PORT: String(SERVER_PORT),
    SKETCHCAST_VIDEOS: library,
  };
  const server = NodeChildProcess.spawn("node", ["apps/server/src/bin.ts"], { cwd: ROOT, env });
  stack.defer(() => stopped(server));
  const web = NodeChildProcess.spawn(
    "pnpm",
    ["exec", "vp", "dev", "--port", String(WEB_PORT), "--strictPort"],
    { cwd: NodePath.join(ROOT, "apps/web"), env },
  );
  stack.defer(() => stopped(web));
  await Promise.all([started(server, "Listening on"), started(web, "Local:")]);

  const browser = await chromium.launch({
    args: microphone
      ? ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"]
      : [],
  });
  stack.defer(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });

  const shots = NodePath.join(ROOT, "scripts/scenarios/.output");
  const cleanup = stack.move();
  return {
    page,
    open: async (video) => {
      // The plain address is the library, so a scenario goes straight to its video.
      await page.goto(`http://localhost:${WEB_PORT}/v/${video}`);
      await page.getByRole("navigation", { name: "Script" }).waitFor();
    },
    script: (video) =>
      JSON.parse(NodeFS.readFileSync(NodePath.join(library, video, "script.json"), "utf8")),
    screenshot: async (label) => {
      await page.screenshot({ path: NodePath.join(shots, `${label}.png`) });
    },
    [Symbol.asyncDispose]: () => cleanup.disposeAsync(),
  };
};
