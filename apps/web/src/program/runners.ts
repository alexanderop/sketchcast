// Runners that more than one program uses in the same way.

export interface Ticked {
  readonly _tag: "Ticked";
  readonly seconds: number;
}

/** Stops every track of a camera or microphone stream, which turns the device's light off. */
export const release = (stream: MediaStream) => stream.getTracks().forEach((track) => track.stop());

/** Sleeps for `ms`, then answers with how many seconds really passed. A timer can run late. */
export const tick = ({ ms }: { readonly ms: number }, signal: AbortSignal) =>
  new Promise<Ticked | undefined>((resolve) => {
    const from = performance.now();
    const timer = setTimeout(
      () => resolve({ _tag: "Ticked", seconds: (performance.now() - from) / 1000 }),
      ms,
    );
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve(undefined);
      },
      { once: true },
    );
  });
