# How T3 Code works under the hood: narration

The question: what is actually running when you hit send in T3 Code?

## What runs when you hit send?

T3 Code lets you run Claude Code, Codex and Cursor from one app, even from your phone. But there's no AI inside it. So what's actually running when you hit send? I read through the code, so let's look at where your code really runs, how one app talks to every agent, and what happens between send and the first word.

## How agents work today

To get there, let's say you start Claude Code in a terminal. It's one process on your machine, and it has your files, your Git repo and your login. But the UI and the agent are the same thing here. So close the terminal in the middle of a task, and the run stops with it. And every agent brings its own UI, so three agents means three apps to learn.

## Split the UI from the agent

But what if the UI and the agent were two separate things? A server on your machine owns the files, Git, the terminals and the agent logins. And the UI is just a client that connects to it over a socket. And that's T3 Code. The app you see is only the remote control. The docs say it in one line: execution stays in the environment that owns the workspace. And if we filter the network tab by WS, we can watch what's on screen arrive through that socket.

## One interface for every agent

Now, every agent speaks its own protocol. So how does one app talk to all of them? T3 Code puts each one behind the same interface. Even if I don't know every method, the names make sense: start a turn, steer it, interrupt it, roll it back. This is the real file, and the rest of the server never asks which agent it's talking to. But not every agent can do everything. Antigravity can't roll back its conversation. So T3 Code rejects the revert before it touches a single file.

## From send to the first word

Now this is the part I find most interesting. When you hit send, the server doesn't call the agent right away. First, it decides what should happen, with no side effects. Second, it writes that down as events, in one database transaction. And third, a worker picks it up and actually talks to the agent. So an accepted command means the intent was saved, not that the agent is done. But why do it this way? Turn off wifi on the phone mid-turn, and when it reconnects, it just catches up. Because the run never lived on the phone. The event log on the server is the source of truth.

## Should you use it?

I'm going to be real: this is a lot of machinery for a chat window. You run a server, and there's one more layer between you and your agent that can break. But it's the reason the phone thing works at all. So while T3 Code adds a whole server, that server is what lets a run outlive the UI. My rule of thumb: if you only ever use one agent on one machine, the CLI is fine. But if you switch agents or leave your desk, this is what you want. Let me know which agent you'd run this way first.
