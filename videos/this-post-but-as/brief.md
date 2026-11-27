# Brief: What Is MCP? How AI Got Hands

Style: explainer (LearnVue). Source: my blog post "What Is the Model Context Protocol (MCP)? How It Works".

## Decisions from the brainstorm

- Scope: stop at the three roles (host, client, server) plus what a server exposes (tools, resources, prompts). Transports, client features (roots, sampling, elicitation) and the client code are cut; they can be their own video.
- Opening demo: the agent records Claude Code running an SEO check through Playwright MCP. If that fails, it becomes a terminal block marked as an illustration. Never a fake screen.
- Illustrations: reuse the two comics from the blog post (scaling problem, MCP robot) as image blocks.
- Take: "For me, MCP is the moment AI stopped being a chat box and started being a coworker that can use my tools."
- Question at the end: "Let me know if you've built your own MCP server yet."

## Opening line

"Claude just opened my site in a real browser, clicked around, and sent me screenshots of every SEO problem." (result-first hook)

## Parts

1. The surprise: recording of Claude Code with Playwright MCP; the bridge names MCP.
2. How we got here: sketch of user to LLM, then Python, web search, calendar added one by one.
3. The problem: the scaling-problem comic, every team building the same connector.
4. Name it: shot of modelcontextprotocol.io, then the robot comic for "USB-C for AI".
5. How it works: sketch of host, clients, servers; blocks for tools, resources, prompts; an mcp.json with Playwright.
6. Catch and take: "So while…", the take, the question back.

## To capture

- Recording of Claude Code with Playwright MCP on my site (clips/)
- Screenshot of modelcontextprotocol.io (shots/)
- The two comics copied from blog-astro/src/assets/images/mcp/ into images/

## Still unknown

- Whether the recording works without the owner at the keyboard
- Thumbnail: "AI that uses your tools"
