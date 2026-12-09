# sketchcast

Turns `videos/<name>/script.json` into a narrated explainer video.

- `pnpm video schema` prints every scene type, block, move and limit, with examples.
- `pnpm video <name> check` validates a script and prints a critic's advice; `pnpm video <name> stills` renders one frame per scene.
- Before adding or changing code, open `docs/primitives.yaml`: reuse an existing primitive, and read its `adrs` first.
- Code changes: `pnpm check` must pass.
- `pnpm factory --help`: run the issue-to-pull-request line of `.github/factory` on this machine. `--fake` tests its plumbing without agents.
- `pnpm factory:bench`: before a change to the factory's models, sizes or prompts, compare it with the baseline on the fixed tasks of `.github/factory/benchmarks`. It prints how often each configuration is right next to what it costs.
