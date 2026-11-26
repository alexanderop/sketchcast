import { expect } from "vite-plus/test";

import type { Program, Tagged } from "../src/program/program";

// Tests a program without running anything, after Effect UI's Story: send Messages, look at the
// Model, and decide yourself how each Command ends. No component, no timers, no requests.
export const story = <Model, Msg, Cmd extends Tagged, Props>(
  program: Program<Model, Msg, Cmd, Props>,
  props: Props,
) => {
  let model = program.init(props);
  let pending: Cmd[] = [];
  const interrupted: Cmd[] = [];

  const interruptAll = (tag: string) => {
    interrupted.push(...pending.filter((command) => command._tag === tag));
    pending = pending.filter((command) => command._tag !== tag);
  };

  const steps = {
    get model() {
      return model;
    },
    // The Commands that were started and have not ended, oldest first.
    get pending(): ReadonlyArray<Cmd> {
      return pending;
    },
    get interrupted(): ReadonlyArray<Cmd> {
      return interrupted;
    },
    // Starts from this Model, not from the one `init` made.
    given(next: Model) {
      model = next;
      return steps;
    },
    // What the component passes in from now on.
    withProps(next: Props) {
      props = next;
      return steps;
    },
    send(message: Msg) {
      const [next, ...commands] = program.update(model, message, props);
      model = next;
      for (const command of commands) {
        if (command._tag === "Interrupt") {
          interruptAll((command as { command: string }).command);
          continue;
        }
        if (program.latestOnly?.includes(command._tag)) interruptAll(command._tag);
        pending.push(command as Cmd);
      }
      return steps;
    },
    // A Message a running Command hands over while it goes on, like an event of a stream.
    emit(command: Cmd, message: Msg) {
      expect(pending).toContainEqual(command);
      return steps.send(message);
    },
    // Ends a running Command with the Message its runner would have answered.
    resolve(command: Cmd, message?: Msg) {
      expect(pending).toContainEqual(command);
      const at = pending.findIndex((each) => JSON.stringify(each) === JSON.stringify(command));
      pending.splice(at, 1);
      return message === undefined ? steps : steps.send(message);
    },
  };
  return steps;
};
