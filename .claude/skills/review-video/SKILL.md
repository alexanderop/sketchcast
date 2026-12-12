---
name: review-video
description: Look at a sketchcast video the way a viewer would and fix what is wrong with the picture. Use after writing or changing a script, when the owner asks to "review the video", "check how it looks", "is anything cut off", "polish it", or presses Review in the editor. Builds one still per scene, reads every still, fixes the script, and repeats until the stills are clean.
---

# Review a video

A script that passes the check can still look wrong: text too small to read, a zoom that misses its line, a label hidden behind another element. You find that by looking, not by reading JSON.

## 1. Make the stills

Run `pnpm video <name> stills`. Each still is taken at the end of its scene, where everything is on screen.

## 2. Look at every still

Open each one with the Read tool, including `out/stills/cuts/`. Do not skip any, and do not judge from the script. For each still, ask:

- **Can I read it at a glance?** Text that needs a second look on a phone is too small. Shorten the text or split the scene.
- **Is anything cut off or overlapping?** A line of code running out of the frame, a label on top of the thing it names.
- **Does a zoom show its line?** On a `shot`, the lifted region has to contain the words the sentence is about, whole, with a little air around them. If it shows half a line or the wrong one, change `focus`.
- **Is the screenshot usable?** A cookie banner, a login wall, a blank page: capture it again.
- **Is the layout intentional?** Check for missing assets or elements pushed out of view.
- **Does the picture match the sentence?** If the voice says "three tools" and the screen shows two, one of them is wrong.
- **Does a marker, a note or a caption miss its line, or cover the words it is about?**
- **Does a white page glare** where the frames around it are dark?

Look at the stills in order for unintended shifts in alignment or scale.

## 3. Fix the script, not the tool

Change `videos/<name>/script.json`. Do not touch `packages/` or `apps/` to make one video look right. If a scene type cannot show what the video needs, say so in the report.

Use the critic’s notes to find potential readability issues. Preserve the storyboard and pacing unless the owner asks for changes.

## 4. Repeat

Run `stills` again and look again. Stop when a full pass finds nothing, or after three passes. Fixing one scene often breaks the next.

## 5. Report

In a few short sentences: what you changed and why, what still looks off and cannot be fixed in the script, and what only the owner can judge: the voice, the pace, and whether the video is any good.
