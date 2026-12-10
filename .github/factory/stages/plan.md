Read the work orders, `CLAUDE.md` and `docs/primitives.yaml`.
Run the `how` skill over the code the spec touches. Take its simple path unless the change spans several packages. That run is also phase A of `architect`: do not explore twice.
Run phase B of the `architect` skill, the contest between two designs, only when `how` showed two designs with a different public surface or a different saved shape, and you cannot say which is better. A change that adds one optional field, or that moves code between packages, has one design: no contest. Stop before its Implement phase: you plan, the builder implements.
In every other case, spawn no design runners. Pick the design yourself and name the one you rejected in one sentence. Say in the plan which case it was.
You do not decide scope: the spec does. Plan every text and control inside the area the spec names.
`document` is the plan for the builder:
- "Data shape": the types or records the change adds or changes, and the structure that organizes them. Write "none" when the change has no new shape.
- "Approach": a few sentences. Reuse what the project already has. Name the design you rejected and why, when there was a real choice.
- "Files": each file to change or add, with what changes in it.
- "Tests": the tests to add or change, one per acceptance criterion where a test can show it. Give the name of each test and what it asserts, not its code. Plan no test that cannot fail, such as one that compares a constant with itself.
- "Risks": what could break, and who closes it. A risk the builder can settle is a task in "Files" or "Tests". A risk only the running app can settle is a line that starts with "Verify must check:".
The standing criteria under "Always true" count like acceptance criteria. Plan for them: a control the change adds must fit the window in every state the change adds.
The outcome is `pass`. If the spec cannot be built as written, the outcome is `blocked` and `problems` says why.
