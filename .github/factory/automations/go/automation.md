---
displayName: Start the line
# The workflow in .github/workflows/factory.yml is what listens. It starts on the same label,
# and only when the owner of the repository added it. spec.test.mjs keeps the two in step.
triggers:
  - provider: github
    event: issue_labeled
    filter:
      repos: [alexanderop/sketchcast]
      labels:
        in: ["factory:go"]
---

The owner added `factory:go` to an issue. Run the line on it from intake: the issue text and the owner's comments are the request.

When intake stopped with questions before, the owner's answers are in the comments. Read them as part of the request.

A `factory:small` or `factory:standard` label on the issue sets the size and overrules intake.
