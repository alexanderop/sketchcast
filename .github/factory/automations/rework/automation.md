---
displayName: Send a pull request back
# The workflow in .github/workflows/factory.yml is what listens. It starts on the same label,
# and only when the owner of the repository added it. spec.test.mjs keeps the two in step.
triggers:
  - provider: github
    event: issue_labeled
    filter:
      repos: [alexanderop/sketchcast]
      labels:
        in: ["factory:rework"]
---

The owner added `factory:rework` to an issue that has an open factory pull request. Take the owner's review comments on that pull request as the problems to fix.

Go on at the `rework` stage of the playbook the pull request was built with, as `blueprint.x-sketchcast.playbooks` names it. Intake does not run again.
