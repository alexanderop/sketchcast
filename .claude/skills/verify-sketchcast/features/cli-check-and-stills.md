# CLI check and stills

The `pnpm video` command checks a script against the format rules, prints the critic's advice, and renders one still frame per scene without making any voice. Agents read `pnpm video schema` before writing a script.

## Sub-features

- `cli-schema` prints every scene type, block and move with an example.
- `cli-check` validates a script and prints the critic's advice. A broken script exits non-zero.
- `cli-stills` builds the HyperFrames project and writes `out/stills/NN.png`, one per scene.

## How to get to it (user POV)

- `pnpm video schema`
- `pnpm video <name> check`
- `pnpm video <name> stills`

## Driving it with the CLI

Preconditions:

- `launch.sh` ran, so `$LIBRARY` holds `verify-demo`. The CLI does not need the editor to run; it only needs the library. Always set `SKETCHCAST_VIDEOS="$LIBRARY"` so the CLI never reads or writes `videos/`.
- For `stills`: network access to npm and the HyperFrames headless Chrome (`npx --yes hyperframes@0.10.15 browser ensure`).

- **Schema.** Run `pnpm -s video schema > .verify/schema.txt; echo "exit=$?"`. Exit code `0` and the file lists the scene types (`statement`, `keyword`, `code` among them).
- **Check a good script.** Run `SKETCHCAST_VIDEOS="$LIBRARY" pnpm -s video verify-demo check; echo "exit=$?"`. It prints `Script ok: 1 parts, 2 scenes, 2 sentences.`, then `Advice from the critic:`, and exit code `0`.
- **Check a broken script.** Make a second video in the throwaway library with a claim over 8 words: `mkdir -p "$LIBRARY/verify-broken" && node -e 'const f=process.argv[1];const v=JSON.parse(require("fs").readFileSync(f+"/verify-demo/script.json","utf8"));v.parts[0].scenes[0].text="one two three four five six seven eight nine ten eleven";require("fs").writeFileSync(f+"/verify-broken/script.json",JSON.stringify(v))' "$LIBRARY"`. Run `SKETCHCAST_VIDEOS="$LIBRARY" pnpm -s video verify-broken check; echo "exit=$?"`. It names the broken rule and the exit code is not `0`.
- **Stills.** Run `SKETCHCAST_VIDEOS="$LIBRARY" pnpm -s video verify-demo stills; echo "exit=$?"`. It prints `Built ... s of video`, `HyperFrames check: 0 errors`, and the paths of `out/stills/01.png` and `02.png`. Exit code `0`.
- **Proof.** Run `cp "$LIBRARY"/verify-demo/out/stills/*.png .verify/shots/` and keep the commands, output and exit codes in `report.md`. Look at each still: scene 1 shows `ONE CLAIM.`, scene 2 shows `Undo`.

## Gotchas

- Without `SKETCHCAST_VIDEOS`, the CLI works on the real `videos/` folder. Never run `stills`, `build` or `voice` against a real video from a verification run.
- `stills` makes no voice: missing sentences stay silent. `voice`, `build`, `render` and `snapshot` without a voice model try to make the AI voice and are not verifiable in CI.
- The first `stills` on a machine downloads `hyperframes@0.10.15` with `npx` and needs its headless Chrome. Offline, it fails with `No verified browser to render with`.
- Editing `script.json` by hand is fine here, because this recipe tests the CLI, not the editor, and the file is in the throwaway library.
