---
name: principle-reuse-a-primitive
description: "Apply before you add a module, a helper or a new kind of thing to the code. Find the primitive in docs/primitives.yaml that already does it, and read its ADRs."
disable-model-invocation: true
enforced_by: fitness/primitives.test.ts
---

# Reuse a Primitive

`docs/primitives.yaml` lists every building block of sketchcast: what it is, its code and its ADRs. Before you write something new, find the primitive that owns that job and extend it. A second way to do one job is a bug that waits.

**How:** search `docs/primitives.yaml` for the job, open the `code` paths of the match, read its `adrs`. If nothing fits, add the new primitive to the catalog in the same change, with a summary a stranger understands.

**Seen here:** `08b18a6` found `lastLines`, the last lines of a command's output, written out twice inline, and moved one copy into `apps/server/src/pipeline.ts`. Issues #6 and #11 asked for the same thing with the word counter, which had two copies in core.

**Enforced by:** `fitness/primitives.test.ts` fails when a path in the catalog is gone, or when a source file belongs to no primitive. A new file therefore has to be placed in the catalog. That placing is the moment to ask if a primitive already did the job.
