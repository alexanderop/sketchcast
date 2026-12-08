# sketchcast verification map

This folder is the maintained source for verifying what a sketchcast user can do. Read this index first, then follow the matching feature file as the recipe.

## Baseline preconditions

- `scripts/launch.sh` printed `READY`. The editor runs at `http://localhost:4392` (web) and `http://127.0.0.1:4391` (server), unless `VERIFY_WEB_PORT` / `VERIFY_SERVER_PORT` say otherwise.
- The library is the throwaway folder in `$LIBRARY`, never `videos/`.
- It holds `verify-demo`: one part `The problem` with a statement `One claim.` and a keyword `Undo`.
- `scripts/doctor.sh` ends with `DOCTOR OK`.
- Never drive an instance that this run did not start.

Every shell that drives starts with:

```bash
. .verify/run/instance.env
ab() { agent-browser --session "$SESSION" "$@"; }
part() { node -e 'console.log(JSON.stringify(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).parts[0]))' "$LIBRARY/${1:-$VIDEO}/script.json"; }
```

## Driving conventions

- Start each recipe from the baseline. A recipe that changes the seed says so; run `cleanup.sh` and `launch.sh` to get the baseline back.
- In a fresh browser, run `ab find role button click --name Skip --exact` first to close the welcome tour.
- Prefer `aria-label` CSS selectors and ARIA role + name. Keep quoted names exactly as written.
- After `fill`, press `Tab`. The editor saves when a field loses focus.
- Wait for a condition (`ab wait --fn ...`), not a fixed time. Use `ab wait 700` only to slow a recording down for a viewer.
- Use absolute paths (`"$PWD/.verify/..."`) for `record start` and `screenshot`.

## Proof and skip reporting

- Record the journey to `.verify/proof.webm` and put screenshots in `.verify/shots/`.
- Capture the action and the result, not only the last screen.
- Check the side effect in `$LIBRARY/<video>/script.json` after each change. Copy the final file to `.verify/script.after.json`.
- For the CLI, keep the command, its output and its exit code in the report.
- Write `.verify/report.md` with one PASS or FAIL line per check, naming the feature ID and entry point.
- If a path cannot be reached, report the command you tried and the missing precondition. Never report a skipped path as verified through another one.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing what the user sees. Then four H2 sections, in this order:

1. `Sub-features` lists short IDs, one line each.
2. `How to get to it (user POV)` lists every user entry point.
3. `Driving it with agent-browser` (or `with the CLI`) starts with `Preconditions:` and pairs each user action with an exact command and the observable result.
4. `Gotchas` lists traps that waste or invalidate a run.

## Features

- [Edit and undo](./edit-and-undo.md) covers saving an edit to `script.json`, Undo, Redo and the keyboard shortcuts. Proven end to end with a recording.
- [Outline scenes](./outline-scenes.md) covers adding a scene of a chosen type, moving, copying and deleting scenes.
- [Inspector fields](./inspector-fields.md) covers editing a scene's fields and the refusal of a value that breaks a limit.
- [New blank video](./new-video-blank.md) covers creating a video without AI from **+ New video**.
- [Language switch](./language-switch.md) covers the English / Deutsch switch in the header: it translates every header text, the German header fits a 1600 px window, and the choice is remembered.
- [CLI check and stills](./cli-check-and-stills.md) covers `pnpm video schema`, `check` and `stills`.
