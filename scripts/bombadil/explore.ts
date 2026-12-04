import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { join } from "node:path";
export async function explore(
  prefix: string[],
  choices: () => string[],
  perform: (action: string, turn: number) => Promise<void>,
) {
  const trace: string[] = [];
  let failure = "";
  const available = () => (trace.length < prefix.length ? [prefix[trace.length]!] : choices());
  let pending = Promise.resolve();
  const path = "/" + randomUUID();
  await using server = createServer(async (req, res) => {
    if (req.url !== path) {
      res.writeHead(404).end();
      return;
    }
    if (req.method === "POST" && !failure) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const action = Buffer.concat(chunks).toString();
      try {
        if (!available().includes(action)) throw new Error("Unexpected action " + action);
        trace.push(action);
        pending = perform(action, trace.length);
        await pending;
      } catch (error) {
        failure = String(error);
        console.error(JSON.stringify(trace), failure);
      }
    }
    res.setHeader("Content-Type", "text/html");
    res.end(
      failure
        ? "<pre>Editor property failed; see runner output</pre>"
        : available()
            .map((action) => `<button>${action}</button>`)
            .join(""),
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected TCP port");
  const child = spawn(
    process.env.BOMBADIL_BIN ?? "bombadil",
    [
      "browser",
      "test",
      `http://127.0.0.1:${address.port}${path}`,
      "--headless",
      join(import.meta.dirname, "editor.spec.ts"),
      "--time-limit",
      process.env.BOMBADIL_TIME ?? "30s",
      "--exit-on-violation",
    ],
    { stdio: "inherit" },
  );
  const [code] = await once(child, "exit");
  // A time limit can close the control page while its last editor action is settling.
  await pending.catch(() => undefined);
  console.log("Editor actions:", trace.join(" → "));
  process.exitCode = failure ? 2 : code === 0 && trace.length >= prefix.length ? 0 : code || 1;
}
