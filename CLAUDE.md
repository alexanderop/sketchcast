# sketchcast

Turns `videos/<name>/script.json` into a narrated explainer video.

- For storyboards, use the owner’s brief and choose an original approach. See [visual design and authoring tools](docs/authoring.md).
- `pnpm video schema` prints every scene type, block, move and limit, with examples.
- `pnpm video <name> check` validates a script and prints a critic's advice; `pnpm video <name> stills` renders one frame per scene.
- Before adding or changing code, open `docs/primitives.yaml`: reuse an existing primitive, and read its `adrs` first (`reuse-a-primitive`).
- Code changes: `pnpm check` must pass.
- `pnpm factory --help`: run the issue-to-pull-request line of `.github/factory` on this machine. `--fake` tests its plumbing without agents.
- `pnpm verify:history`: model-checks undo, redo, saves and the chat agent's edits to `script.json` in every order they can run. Before and after changing `ScriptHistory.ts`, `Editor.saveScript` or `AgentChat`: read `.claude/skills/verify-script-history/SKILL.md`.
- `pnpm factory:bench`: before a change to the factory's models, sizes or prompts, compare it with the baseline on the fixed tasks of `.github/factory/benchmarks`. It prints how often each configuration is right next to what it costs.

## Principles

Read the principle in full when its trigger applies: `.claude/skills/principle-<name>/SKILL.md`. The factory's workers name them in `principles:` too. `fitness/principles.test.ts` keeps this list in step with the folders.

- `core-stays-pure`: code in packages/core touches a file, a process or the network.
- `reuse-a-primitive`: before you add a module, a helper or a new kind of thing.
- `build-before-you-depend`: before you add a package to any package.json.
- `small-files-only-shrink`: a change makes a source file longer.
- `picture-changes-are-deliberate`: a change can alter what a rendered video looks like.
- `contracts-own-every-shape`: you write a type for a script, the editor state, an RPC or an error.
- `prove-it-in-the-editor`: before you say a change to the editor or the CLI works.
