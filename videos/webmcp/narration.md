Say you ask a browser assistant to find you an appointment on Tuesday. That assistant is the agent: software that can take steps on a website for you. WebMCP is a proposed browser API that lets websites offer specific actions to those agents. Why would a page offer a tool, and what happens when an agent calls it?

To look for an opening through the interface, the agent has to work out which buttons to use. With WebMCP, the same page can offer a named action that checks availability directly. The page describes the action and lists the information an agent needs to give it. The two inputs are the start and end dates, so use the same date to check one day.

The agent calls getAvailability and sends December first as both the start and end date. The page looks up that day in its calendar and sends back the open times. In code, the handler is the function the page runs when that tool is called. Here’s what the real call returned for December first: two morning slots and two afternoon slots.

Checking the calendar gives you options, but booking one takes a separate tool call. Here the demo uses the booking tool to reserve the two o’clock slot. I’d start with an action like checking availability, where you can see exactly what came back.
