import { handoff } from "../../packages/core/src/director.ts";
import { writeMotion } from "../../packages/core/src/motion.node.ts";

const submit = handoff(
  "What happens after you push?",
  [
    { id: "branch", kind: "branch", label: "Git push" },
    { id: "jobs", kind: "queue", label: "Job queue", cue: "queues" },
    { id: "worker", kind: "worker", label: "Worker", cue: "worker" },
  ],
  "When you push a change, the build service queues a job. A worker picks it up and runs the tests.",
);
const read = handoff(
  "How does the result get back?",
  [
    { id: "worker", kind: "worker", label: "Worker" },
    { id: "results", kind: "database", label: "Results", cue: "stores" },
    { id: "page", kind: "browser", label: "Dashboard", cue: "dashboard" },
  ],
  "The worker stores the result. When your dashboard refreshes, it can show you which tests passed.",
);
const project = {
  title: "Following a build",
  parts: [
    {
      name: "The job",
      scenes: [
        { ...submit, sceneId: "submit" },
        { ...read, sceneId: "result" },
      ],
    },
  ],
};
console.log(
  writeMotion(
    import.meta.dirname,
    project,
    process.argv.includes("--merge") ? "merge" : process.argv.includes("--apply"),
  ),
);
