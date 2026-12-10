---
name: principle-core-stays-pure
description: "Apply when code in packages/core reads or writes a file, starts a process or calls the network. Core computes. Only *.node.ts adapters touch the world."
disable-model-invocation: true
enforced_by: fitness/pure-core.test.ts
---

# Core Stays Pure

Code in `packages/core/src` takes what it needs as a parameter and returns a value. Reading a file, running ffmpeg or fetching a URL happens in a `*.node.ts` adapter, behind a port the pure code is given.

**Why:** a pure function is tested with a fake in a millisecond, runs in the browser and in the server, and cannot fail halfway with the disk in an unknown state.

**How:** take a port as a parameter, the way `checkVideo` takes `Files` (`packages/core/src/files.ts`). `folderFiles(dir)` in `files.node.ts` is the real adapter, `filesOf([...])` the fake for tests.

**Seen here:** until `0a62029`, `rules.ts` imported `node:fs` and the rule checker could only be tested against folders on disk. The commit gave it a `Files` port. 14 older core files still do I/O. They are listed in `fitness/impure-core.json`, and that list may only shrink.

**Enforced by:** `fitness/pure-core.test.ts` fails when a core file outside the list and outside `*.node.ts` imports `node:fs` or `node:child_process`, or calls `fetch`, `spawnSync` or `execFileSync`. It also fails when a listed file no longer does I/O, so the list follows every fix.
