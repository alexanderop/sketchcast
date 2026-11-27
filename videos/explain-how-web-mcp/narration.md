# How WebMCP works (draft narration)

Parts, joined by but and therefore:

1. An agent can use a web page, but it has to guess what the buttons do.
2. Today it guesses from screenshots, therefore it is slow and it misclicks.
3. But what if the page told the agent what it can do? That is WebMCP.
4. Therefore the page registers tools, and the agent calls them in the tab.
5. But that only works while the tab is open, in a browser that supports it, therefore it is a rule with a condition.

## Narration

When an AI agent buys something on a website for you, what does it actually see? Not the code. Not your click handler. Just pixels. So let's look at how agents use a page today, what WebMCP changes, and what happens when an agent calls a tool.

To understand WebMCP, we first have to look at how a browser agent works today. It takes a screenshot of the page. It guesses which box is the button. Then it clicks, takes another screenshot, and checks if anything happened. And that's the problem. Every step is a guess and a round trip. Move the button, change the label, and the agent gets lost.

But what if the page could just tell the agent what it can do? Not a picture of a button, but a list of actions, with names and inputs. And that's WebMCP. It's a proposed browser API, and it takes the idea of MCP tools and puts them inside the page.

Let's say we have a shop, and a function that adds an item to the cart. With WebMCP, we register that function as a tool. We give it a name, a description, and a schema for its input. Then we pass the function itself as execute. Now the browser knows about one tool. And when an agent connects, it sees add to cart, with a product ID as input.

So what happens when the agent calls it? The agent asks the browser. The browser runs our function, right there in the tab. And that's the part I like most. It runs with the user's session, their cookies, their cart. There's no separate server, and no API key. The agent can only do what the page already lets a user do.

I'm going to be real, the catch is big for now. It's a proposal, it's behind a flag, and the tab has to be open for any of it to work. An agent can't call your tools at three in the morning.

So while WebMCP is still early, it fixes the part of browser agents that feels the most fragile. A solid rule of thumb: if your users already do the task in your page, a WebMCP tool is the cheapest way to hand it to an agent. If it has to run without a browser, build a normal MCP server. Let me know if you'd add tools to your app.
