---
name: verify-sketchcast
description: Prove a sketchcast change in the real app. Launches a private copy of the sketchcast editor (web app + server) on its own ports with a throwaway video library, drives it with agent-browser the way a user does, records a video, and leaves proof in .verify/. Also drives the `pnpm video` CLI. Use after changing the editor or the CLI, when asked to "verify", "prove it works", "record a proof", or in the CI pipeline that attaches a proof video to a PR.
---

# Verify sketchcast

sketchcast turns `videos/<name>/script.json` into a narrated video. A user touches two surfaces:

1. **The editor** (primary). A web app (`apps/web`, Vite) that talks to a server (`apps/server`, Node). The user edits the script in the browser and the server writes `script.json`.
2. **The CLI.** `pnpm video schema`, `pnpm video <name> check`, `pnpm video <name> stills`.

This skill works on a developer Mac and on a fresh headless Ubuntu runner. Everything in the feature map runs without a microphone, a GPU, the voice model, `voice/ref.wav` or a Claude login.

## Rules

- **Never touch an instance you did not start.** The owner may run the editor on 4173 (web) and 4184 (server). Do not open, drive, stop or reuse those. `launch.sh` refuses those ports and any port that is already busy.
- **Never edit real videos.** Drives use a throwaway library in the temp folder, not `videos/`. Never write or delete `videos/*/voice/`, `videos/*/recorded/` or `videos/*/voice.json`. A hook blocks it. Do not fight the hook.
- **Kill only what you started.** Use `cleanup.sh`. It reads the pidfile. Never kill by process name or port.
- **Evidence lives in `.verify/`** at the repo root. Cleanup never deletes it. `launch.sh` clears the old proof files when a new run starts.

## Setup (once per machine)

```bash
pnpm install --frozen-lockfile
```

On a fresh Ubuntu runner, also see "System requirements" below.

## Launch

```bash
.claude/skills/verify-sketchcast/scripts/launch.sh
```

What it does:

- Picks ports 4391 (server) and 4392 (web). Override with `VERIFY_SERVER_PORT` and `VERIFY_WEB_PORT`.
- Makes a throwaway library `$TMPDIR/sketchcast-verify-XXXXXX` with one video, `verify-demo`. It has one part named `The problem` and two scenes: a statement `One claim.` and a keyword `Undo`.
- Starts the server with `SKETCHCAST_PORT` and `SKETCHCAST_VIDEOS`, and the web dev server with `SKETCHCAST_WEB_PORT`. Each runs in its own process group. Logs go to `.verify/run/server.log` and `.verify/run/web.log`.
- Sets `VITEST=1` for the web dev server. This turns off the Effect UI dev tools, which would otherwise share port 4774 with the owner's editor.
- Waits until the web URL answers through the proxy, then opens `http://localhost:4392/v/verify-demo` in the agent-browser session `sketchcast-verify` and waits until the outline shows `The problem`.

Ready means it printed `READY http://localhost:4392/v/verify-demo`, followed by the pidfile. The pidfile is `.verify/run/instance.env`. It holds `SERVER_PID`, `WEB_PID`, the ports, `URL`, `VIDEO`, `LIBRARY` and `SESSION`. Load it in every shell you drive from:

```bash
. .verify/run/instance.env
ab() { agent-browser --session "$SESSION" "$@"; }
```

If launch fails, it prints why and where the logs are. Run `cleanup.sh` before you try again.

## Doctor

```bash
.claude/skills/verify-sketchcast/scripts/doctor.sh
```

Read-only. Run it after launch and whenever something looks off. It checks: both PIDs are alive, both ports belong to this run's process groups, the ports are not the owner's, the server reads `verify-demo` from the throwaway library, the web server proxies to this server, the library is outside the repo, the browser session is open, and ffmpeg can encode webm. It ends with `DOCTOR OK` (exit 0) or `DOCTOR FAILED` (exit 1). Do not drive when it fails.

## Drive

Use agent-browser in the session from the pidfile. Always pass `--session "$SESSION"` (the `ab` function does this). Prefer stable handles: `aria-label` attributes, ARIA roles with names, and labels. Every handle in the feature map was checked against the running app.

Before the first action in a fresh browser, close the welcome tour:

```bash
ab find role button click --name Skip --exact
```

Pick the journey from `features/README.md`. Each feature file has exact commands and the end state that proves it. Check side effects in the file the server wrote, not only on screen:

```bash
node -e 'const v=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); console.log(JSON.stringify(v.parts[0], null, 1))' "$LIBRARY/$VIDEO/script.json"
```

For the CLI, point it at the same throwaway library:

```bash
SKETCHCAST_VIDEOS="$LIBRARY" pnpm -s video "$VIDEO" check
```

## Evidence

The pipeline reads these exact paths:

| Path | What |
| --- | --- |
| `.verify/proof.webm` | Screen recording of the drive, made with `agent-browser record` |
| `.verify/shots/*.png` | Screenshots of key states, named `NN-what.png` |
| `.verify/report.md` | What was driven, the observed end state, PASS or FAIL per check |
| `.verify/run/*.log` | Server and web logs of this run (kept for debugging) |

Record the whole journey, from the first action to the end state:

```bash
ab record start "$PWD/.verify/proof.webm" --cursor
# ... the journey's commands, with `ab wait 700` between steps so a viewer can follow ...
ab record stop
```

Use an absolute path for `record start`. Take every screenshot with `page-check.mjs shot`, before the action and after the result:

```bash
.claude/skills/verify-sketchcast/scripts/page-check.mjs shot 01-before
```

It saves `.verify/shots/01-before.png` and measures the screen it shows: a control that is cut off, a page that scrolls sideways, two form fields with one name, and errors the page threw. It prints `OK` or `FAIL` with the cause and exits 1 on `FAIL`. Take one in every state a change adds, such as each language or theme. A `FAIL` is a defect to report, not a thing to work around: do not resize the window or skip the screenshot to get past it.

Proof standards:

- Use the real user path: clicks, typing and keys in the browser. Never call the RPC or edit `script.json` by hand to make a step pass.
- Capture the action and the result, not only the final screen.
- Check the side effect: read `$LIBRARY/$VIDEO/script.json` after each change, and copy the final file to `.verify/script.after.json`.
- If a journey fails, report FAIL with the reason. Never weaken a check to make it pass.
- A feature file says how to drive a feature. A defect you find goes in the report, never in a feature file or under Gotchas.

Write `.verify/report.md` in plain words, for example:

```markdown
# Verify: <feature id> on <git short sha>

Driven: <the user steps, one per line>

| Check | Result | Observed |
| --- | --- | --- |
| Rename is saved to script.json | PASS | parts[0].name is "Renamed in the browser" |

Evidence: proof.webm (<seconds> s), shots/01-before.png, shots/02-renamed.png
```

Then confirm the evidence is complete and playable:

```bash
.claude/skills/verify-sketchcast/scripts/check-evidence.sh
```

It ends with `EVIDENCE OK` (exit 0) or `EVIDENCE INCOMPLETE` (exit 1).

```bash
.claude/skills/verify-sketchcast/scripts/page-check.mjs gate
```

It ends with `PAGES OK` (exit 0), or with `PAGES FAILED` (exit 1) when a screenshot was taken another way or its screen failed a check.

## Cleanup

```bash
.claude/skills/verify-sketchcast/scripts/cleanup.sh
```

It stops a running recording (which saves it), closes the `sketchcast-verify` browser session, stops the two process groups from the pidfile, deletes the throwaway library, and removes the pidfile. It keeps `.verify/`. It is safe to run twice. Run it after every attempt, also after a failed one.

## Helpers

All helpers are in `.claude/skills/verify-sketchcast/scripts/`, run from anywhere inside the repo:

| Script | Does |
| --- | --- |
| `launch.sh` | Starts the private editor, waits until a browser shows the seeded video |
| `doctor.sh` | Read-only health check of that instance |
| `check-evidence.sh` | Read-only check that `.verify/` holds a playable proof, shots and a verdict |
| `page-check.mjs` | `shot <name>` takes a screenshot and measures its screen, `gate` fails unless every screenshot passed |
| `cleanup.sh` | Stops only what `launch.sh` started, keeps the evidence |

## System requirements

- Node 26 or later and pnpm 11. In GitHub Actions: `actions/setup-node` with `node-version: 26` and `pnpm/action-setup`, which reads `packageManager` from `package.json`.
- `ffmpeg` with the libvpx encoder (Ubuntu: `sudo apt-get install -y ffmpeg`). agent-browser needs it to record webm.
- agent-browser and its Chrome: `npm install -g agent-browser`, then `agent-browser install --with-deps` on Linux (`agent-browser install` on a Mac).
- `curl`, `git`, and `lsof` or `ss` (doctor uses one to check port owners).
- For `stills` only: network access to npm (the CLI runs `npx --yes hyperframes@0.10.15`) and its headless Chrome: `npx --yes hyperframes@0.10.15 browser ensure`.
- No env vars are needed. Optional: `VERIFY_SERVER_PORT`, `VERIFY_WEB_PORT`, `VERIFY_SESSION`.

## Gotchas

- Not verifiable in CI, so not in the feature map: the AI voice (needs `uv`, the voice model and `voice/ref.wav`), recording in the booth and Whisper (needs a microphone), **Ask Claude**, **Review**, **Rewrite**, **Shorten**, **Find a source**, and the AI paths of **+ New video** (`Draft right away`, `Brainstorm first`, `Find reference videos`). They need a signed-in `claude` or the voice model. Say so in the report instead of skipping silently.
- Render and Export run HyperFrames over the whole video. They are not mapped yet and were not verified here.
- The welcome tour shows in every fresh browser. Skip it first, or it covers part of the picture.
- The web dev server listens on `localhost`, which can be IPv6 only. Use `http://localhost:<port>`, not `127.0.0.1`, for the web port. The server itself listens on `127.0.0.1`.
- A change is saved when the field loses focus. Press `Tab` after `fill`, then wait for `Undo` to be enabled before you read `script.json`.
- A change that breaks a rule is not saved. The header shows `not saved: fix the marked fields` and the file keeps the old value. That is correct behavior, not a failure.
- `vp dev` prints a note about `vpr dev` and may say it is re-optimizing dependencies. Both are harmless.
