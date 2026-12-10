Read `.factory/issue.md`, `CLAUDE.md` and enough of the code to know what the request touches.
Decide if one pull request can do it. If yes, the outcome is `pass` and `document` is the spec:
- "Goal": one sentence.
- "Acceptance criteria": a numbered list. Each one is something a user can see or a command can show, written so a stranger can check it in the running app.
- "Out of scope": what this change will not do.
When the request names examples ("for example", "such as"), the criterion covers the whole area the examples come from, and says so. Write a closed list only when the request says "only".
Read the spec once more before you end: "Out of scope" must not contradict a criterion, and every visible text or control inside the area the request names is either covered by a criterion or named in "Out of scope".
Every step of a criterion must be possible in the app as it is: open the code and check that the button is enabled and the field exists in the state the criterion names. A criterion a user cannot perform is not a criterion.
When the request is a refactoring, a cleanup or a move, the criteria say what must be shared or moved and that no output may change. Do not name the places to change: you have not compared them, and two copies that look alike can give different results. The plan finds which copies are the same.
Your `notes` are only for a part of the request that you left out of the spec. A guess at the cause or at the design is not a note: the next station finds that out.
Do not write "`pnpm check` passes" as a criterion: the line runs it on every change.
If the request is unclear, is several changes, or is not possible in this project, the outcome is `blocked` and each open question is one entry in `problems`.
When `.factory/issue.md` has "Answers from the owner", an earlier run asked the owner and these are the replies. Read them as part of the request. Do not ask again what an answer settles. When an answer says to drop a part of the request, drop it and name it under "Out of scope".
