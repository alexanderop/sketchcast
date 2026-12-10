// The only way out of the sandbox: an HTTPS proxy that lets through the hosts of
// `networkPolicy.allowedHosts` in factory.yaml and refuses the rest. It writes one line per connection.
//
//   node network.mjs serve <ip:port> <log>   run the proxy
//   node network.mjs report <log>            the hosts it refused, as Markdown
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parse as parseYaml } from "yaml";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CONFIG = process.env.FACTORY_CONFIG ? path.resolve(process.env.FACTORY_CONFIG) : HERE;

// `api.example.com` allows that host. `*.example.com` allows every host under it, not the domain itself.
export function allowedHost(host, allowed) {
  const name = String(host).toLowerCase().replace(/\.$/, "");
  return allowed.some((rule) =>
    rule.startsWith("*.") ? name.endsWith(rule.slice(1)) : name === rule.toLowerCase(),
  );
}

// Only names on port 443. An IP address or another port is never on the list.
export function decide(target, allowed) {
  let url;
  try {
    url = new URL(`https://${target}`);
  } catch {
    return { host: String(target), port: "", allow: false };
  }
  const port = url.port || "443";
  return { host: url.hostname, port, allow: port === "443" && allowedHost(url.hostname, allowed) };
}

export function refusedHosts(log) {
  const counts = new Map();
  for (const line of String(log).split("\n")) {
    const [verdict, target] = line.split(" ");
    if (verdict === "deny") counts.set(target, (counts.get(target) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]);
}

function serve(listen, logFile, allowed) {
  const [ip, port] = listen.split(/:(?=\d+$)/);
  const note = (verdict, target) => appendFileSync(logFile, `${verdict} ${target}\n`);
  const server = http.createServer((request, response) => {
    note("deny", `http:${request.headers.host ?? request.url}`);
    response.writeHead(403).end("Only HTTPS to an allowed host leaves the sandbox.\n");
  });
  server.on("connect", (request, client, head) => {
    const { host, port: to, allow } = decide(request.url, allowed);
    note(allow ? "allow" : "deny", `${host}:${to}`);
    if (!allow) {
      client.end("HTTP/1.1 403 Forbidden\r\n\r\n");
      return;
    }
    const upstream = net.connect(Number(to), host, () => {
      client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      upstream.write(head);
      upstream.pipe(client);
      client.pipe(upstream);
    });
    upstream.on("error", () => client.destroy());
    client.on("error", () => upstream.destroy());
  });
  server.listen(Number(port), ip, () => console.log(`proxy on ${listen}: ${allowed.join(", ")}`));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [command, first, second] = process.argv.slice(2);
  if (command === "serve" && first && second) {
    const config = parseYaml(readFileSync(path.join(CONFIG, "factory.yaml"), "utf8"));
    serve(first, second, config.networkPolicy?.allowedHosts ?? []);
  } else if (command === "report" && first) {
    const refused = refusedHosts(existsSync(first) ? readFileSync(first, "utf8") : "");
    console.log(
      refused.length === 0
        ? "The sandbox refused no host."
        : `The sandbox refused ${refused.length} host(s). Add one to \`networkPolicy.allowedHosts\` in factory.yaml only when the line needs it:\n\n${refused.map(([host, times]) => `- \`${host}\` (${times}x)`).join("\n")}`,
    );
  } else {
    console.error("usage: node network.mjs serve <ip:port> <log> | report <log>");
    process.exit(2);
  }
}
