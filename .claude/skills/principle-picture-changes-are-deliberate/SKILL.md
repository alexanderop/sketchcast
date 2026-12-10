---
name: principle-picture-changes-are-deliberate
description: "Apply when a change can alter what a rendered video looks like: scenes, layout, fonts, colors, timing. A changed picture is either the point of the change or a bug."
disable-model-invocation: true
enforced_by: fitness/stills.ts
---

# Picture Changes Are Deliberate

The product is a picture. A change to the renderer that moves a letter is a regression unless the change meant it. So the showcase video is rendered on every `pnpm check` and compared with baselines.

**How:** when `node fitness/stills.ts` fails, open the new stills next to the baselines. If the difference is the point of your change, run `pnpm fitness:stills --update` and commit the new baselines with it. If it is not, it is a bug in your change. Never raise the PSNR limit to get past it.

**Seen here:** the baselines were made on macOS and failed on every Linux run of CI and of the factory, until `bb59387` gave each platform its own folder (`fitness/stills/darwin/`, `fitness/stills/linux/`) and `dbe9be5` made the check scale a still the same way as its baseline. The Linux baselines come from CI: a failed check uploads its stills as the `stills-linux` artifact.

**Enforced by:** `fitness/stills.ts`, the last step of `pnpm check`. It fails under PSNR 50 at 480x270 (two renders score about 60, one changed letter about 42) and when the stills take longer than 30 s.
