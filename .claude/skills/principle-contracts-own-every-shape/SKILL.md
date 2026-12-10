---
name: principle-contracts-own-every-shape
description: "Apply when you write a type for a script, the editor state, an RPC payload or an error. It comes from packages/contracts. Core, server and web import it and never write it again."
disable-model-invocation: true
enforced_by: judgment
---

# Contracts Own Every Shape

`packages/contracts` holds the Effect Schemas of `script.json`, the editor state, every RPC and every tagged error. One schema, one place. A second copy of a shape drifts from the first, and the drift shows up as a bug at the boundary.

**How:** need a shape? Import it from `@sketchcast/contracts`. Need it narrower? Derive it, do not retype it: `.mapFields(Struct.pick([...]))` on a struct, or `.pick([...])` on a literal union, the way `rpc.ts` takes `VoiceSource.pick(["ai", "recorded"])`. Need a new one? Add it to contracts. Field order in `video.ts` is the key order written to `script.json`, so add a field where it belongs, not at the end by habit.

**Seen here:** before `08b18a6`, the editor's RPC client was written by hand, call by call. The commit derived `EditorClient` from `EditorRpcGroup`, so every RPC is called with its own payload and mapped to `EditorError` in one place, and the test fakes come from the contract too. `78653f4` found a script could hold numbers that JSON drops, a gap between a type and its schema.

**Enforced by:** judgment. `fitness/rpc.test.ts` covers one part: every RPC of the contract is called by the editor. A shape typed twice is not found by any check yet. A lint rule that flags an exported type in apps/ whose fields match a contracts schema would close that.
