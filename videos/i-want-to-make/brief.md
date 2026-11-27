# Brief: Effect UI

Source: https://ui.effect.website/ ("Introducing Effect UI", public preview)

- Title: Effect UI: The Elm Architecture, One Component at a Time
- Style: explainer, new feature kind, about 2 minutes
- Viewer: Vue and React devs who have never seen Elm or Effect. Model, update and view are explained in one picture before the problem. Foldkit 0.x is "the old version".
- Opening line (result first): "What if a click only redrew the one button you clicked, and nothing above it?"
- Running example: Page shows a Counter (the page's own side-by-side, 62 lines to 34). Providers are cut: they would need a second example.

## Parts

1. The problem: one Model, one update, one view for the whole app; every click re-runs from the root. Recording of the message-path demo (old 8 steps, Effect UI 3), then their Foldkit tree diagram.
2. Name it: Effect UI, from the Effect team, public preview, continues Foldkit. Headline shot, their Effect UI tree diagram.
3. Old way, new way: Page renders Counter, 62 lines to 34. Split blocks with a verdict on each side, plus a shot of the code section.
4. See it work: recording of the Page demo toggling the Counter; recording of clicking +1 and the DevTools timeline showing the Message and what changed.
5. The catch: public preview, not on npm (snapshot builds only), and Vue is still faster in their benchmark (vanilla 1.00, Vue 3.72, Effect UI 4.06, React 5.97, Foldkit 0.x 6.27). Chart plus a shot of the benchmark.
6. My take: "So while…"; I've always liked functional programming and I'm not sure this goes mainstream, but with AI agents strict patterns like Elm might be the way to go. Backed by the page's "constrained, agent-friendly architecture" line and Effect already used in T3 Code and OpenCode.

- Question at the end: "Do you think functional patterns win once agents write most of the code?"
- Thumbnail: "Only the button redraws"

## To capture

- Shots: headline, Foldkit tree diagram, Effect UI tree diagram, code comparison section, benchmark, "What stays the same" (agent-friendly), snapshot install section
- Recordings: message-path demo (Play), Page demo toggling the Counter, +1 then DevTools timeline
- GitHub: package.json of T3 Code and of OpenCode showing `effect`

## Still unknown

- Whether OpenCode really uses Effect (check on GitHub, or cut it)
- Whether the demos record cleanly at 1600 x 900
