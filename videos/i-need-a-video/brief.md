# Brief: How T3 Code Actually Works (and How to Build Your Own)

Style: explainer, about 2.5 minutes, 5 parts, around 16 scenes.

## Decisions

- Viewer: devs who use agent CLIs (Claude Code, Codex) but never read the T3 Code source. Every new term (event log, adapter, RPC) gets one plain sentence the first time it is said.
- Promise: the viewer understands the tech stack and how T3 Code works well enough to build their own.
- Opening: a recording in the owner's local T3 Code: start a run, close the tab, reopen it, the run kept going. Recorded by the agent with agent-browser at http://localhost:3773 (T3 Code's default port, `apps/server/src/config.ts`).
- Catch: every saved event has to stay readable forever, so a schema change has to handle old history (`docs/internals/overview.md`, "Persisted events must remain decodable on replay").
- Take: build the server and the contracts first, the UI last, because the server owns the work.

## Opening line (misconception hook)

"Most people think T3 Code is a nice chat window on top of Claude Code. It's actually a server."

## Parts

1. The surprise: close the tab mid-run, the agent keeps working. Shows the clip from local T3 Code.
2. The stack: tree of apps and packages with the tech of each: server on Effect, Node and node-pty; web on React 19, TanStack Router and Base UI; desktop on Electron; mobile on Expo; contracts shared. Shows a shot of the repo and a tree block.
3. The mental model: the server owns files, terminals, Git and agents; clients talk to it over RPC. Shows a shot of overview.md and a sketch of three clients, one server.
4. One prompt, start to finish: command, orchestrator (decides, no I/O), event log ("a diary the server writes before it acts"), effect worker, provider adapter, results back as commands. Checkpoints are hidden Git refs under `refs/t3/checkpoints`. Shows a growing sketch, a code block of the order, a terminal block.
5. The catch and how to build yours: the decodable-forever rule, then the build order (contracts, server, event log, one adapter, UI last), then the take and the question.

## Ending

"So while…" sentence with the catch, the take "server first, UI last", then: "Would you build your own, or just use T3 Code? Let me know."

Thumbnail: "Build your own T3 Code"

## To capture

- Clip of local T3 Code at localhost:3773: start a run, close the tab, reopen it
- Shot of the T3 Code repo on GitHub (the apps and packages folders)
- Shots of overview.md: the "execution stays in the environment" line and the "Persisted events must remain decodable" line

## Still unknown

- Whether local T3 Code is running, and which CLI to use in the recording
- Whether a run really survives a closed tab in the owner's setup (check while recording)

## Sources read

- `docs/internals/overview.md`, `docs/internals/glossary.md`
- `apps/*/package.json` for the stack
- `apps/server/src/checkpointing/Utils.ts` for `refs/t3/checkpoints`
