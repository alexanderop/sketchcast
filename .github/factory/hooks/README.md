# Sketchcast factory hooks

The [manifest](../factory.yaml) uses Open Factory Spec 0.2.0. The line loads hook sources from the trusted configuration before any agent runs. A benchmark copies this directory alongside the manifest, stages and workers.

| Source | Applies to | Effect |
| --- | --- | --- |
| [Read-only](read-only/hooks.yaml) | Default agent workers | Refuse any Git-visible edit. |
| [Verification](verification/hooks.yaml) | Verifier | Replace the default and allow edits only under the verification skill. |
| [Protected paths](protected/hooks.yaml) | All agent workers and the publication guard | Refuse changes to factory files, developer settings and principles. |
| [Checks](checks/hooks.yaml) | Passing stages listed by full blueprint ID | Clean up after reproduction and builds. At verification also check evidence, the page and the report. |

The builder's `hooks: []` clears the read-only default. Factory-level sources still apply. The line also protects the scripts that judge the change. The foreman is the orchestration program. Its command stages do not launch an agent.

The `factory-code` profile reads `afterWorker` rules in order. Each rule has a name and one list of literal Git path prefixes, either `protect` or `allowOnly`. An edit denied by any rule blocks the stage. These are checks on the resulting Git tree, so ignored files and external side effects are outside their scope.

The `sketchcast` profile requires strict enforcement. Each `afterPass` entry names stages and an ordered list of checks. The [registry](../hooks.mjs) maps names to fixed commands. A failed check sends the change to rework when available and otherwise blocks the line. Hook YAML cannot supply shell code.

Use `node .github/factory/line.mjs check` to validate the configuration and `node --test .github/factory/hooks.test.mjs` to exercise the edit rules and check order with temporary scripts. The offline line (`pnpm factory --fake "test hooks"`) runs edit rules and skips the external checks. The separate editorial release-note runner rejects hook declarations.
