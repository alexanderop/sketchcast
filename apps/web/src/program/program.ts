// The Elm Architecture for one slice of the editor, after Effect UI: state lives in a Model, the
// only way to change it is to send a Message, and `update` answers with the next Model and the
// Commands to run. A Command is a value. The runtime runs it and sends the Message it ends with.

export interface Tagged {
  readonly _tag: string;
}

// Stops every run of one Command that is still going.
export interface Interrupt {
  readonly _tag: "Interrupt";
  readonly command: string;
}

export const interrupt = (command: string): Interrupt => ({ _tag: "Interrupt", command });

const isInterrupt = (command: Tagged): command is Interrupt => command._tag === "Interrupt";

// The next Model first, then the Commands to run.
export type Step<Model, Cmd> = readonly [Model, ...ReadonlyArray<Cmd | Interrupt>];

export interface Program<Model, Msg, Cmd extends Tagged, Props> {
  readonly init: (props: Props) => Model;
  // Pure: no timers, no requests, no clock. Whatever it needs from outside arrives in `props`.
  readonly update: (model: Model, message: Msg, props: Props) => Step<Model, Cmd>;
  // Commands of which only the newest run counts. Starting one stops the run before it.
  readonly latestOnly?: ReadonlyArray<Cmd["_tag"]>;
}

export const defineProgram = <Model, Msg, Cmd extends Tagged, Props>(
  program: Program<Model, Msg, Cmd, Props>,
) => program;

// How a Command is carried out. It resolves with the Message to send, or with nothing. The
// signal aborts when the run is interrupted; a Message from an interrupted run is dropped.
// `send` hands over Messages while the run is still going, like the events of a stream. It does
// nothing once the run was interrupted or has ended.
export type Runner<Msg, Cmd> = (
  command: Cmd,
  signal: AbortSignal,
  send: (message: Msg) => void,
) => Promise<Msg | undefined>;

export type Runners<Msg, Cmd extends Tagged> = {
  readonly [Tag in Cmd["_tag"]]: Runner<Msg, Extract<Cmd, { readonly _tag: Tag }>>;
};

export interface Launch<Model, Msg, Cmd extends Tagged, Props> {
  readonly props: () => Props;
  readonly runners: Runners<Msg, Cmd>;
  readonly onModel?: (model: Model) => void;
}

export interface Runtime<Model, Msg> {
  readonly model: () => Model;
  readonly send: (message: Msg) => void;
  // Resolves once no Command is running, including the ones their Messages started.
  readonly idle: () => Promise<void>;
  readonly stop: () => void;
}

export const launch = <Model, Msg, Cmd extends Tagged, Props>(
  program: Program<Model, Msg, Cmd, Props>,
  { props, runners, onModel }: Launch<Model, Msg, Cmd, Props>,
): Runtime<Model, Msg> => {
  let model = program.init(props());
  const running = new Map<string, Set<AbortController>>();
  const work = new Set<Promise<void>>();

  const interruptAll = (tag: string) => {
    for (const run of running.get(tag) ?? []) run.abort();
    running.delete(tag);
  };

  const start = (command: Cmd) => {
    const tag: Cmd["_tag"] = command._tag;
    if (program.latestOnly?.includes(tag)) interruptAll(tag);
    const run = new AbortController();
    const runs = running.get(tag) ?? new Set();
    running.set(tag, runs.add(run));
    // The record pairs each tag with the runner of that Command, which an index by a union of
    // tags cannot express.
    const runner = runners[tag] as unknown as Runner<Msg, Cmd>;
    let ended = false;
    const during = (message: Msg) => {
      if (!ended && !run.signal.aborted) send(message);
    };
    const job = runner(command, run.signal, during)
      .then((message) => {
        ended = true;
        runs.delete(run);
        if (!run.signal.aborted && message !== undefined) send(message);
      })
      .finally(() => work.delete(job));
    work.add(job);
  };

  const send = (message: Msg) => {
    const [next, ...commands] = program.update(model, message, props());
    model = next;
    onModel?.(model);
    for (const command of commands) {
      if (isInterrupt(command)) interruptAll(command.command);
      else start(command);
    }
  };

  return {
    model: () => model,
    send,
    idle: async () => {
      while (work.size > 0) await Promise.allSettled(work);
    },
    stop: () => {
      for (const tag of running.keys()) interruptAll(tag);
    },
  };
};
