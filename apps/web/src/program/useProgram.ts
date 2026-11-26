import { onScopeDispose, shallowRef, type ShallowRef } from "vue";

import { launch, type Launch, type Program, type Tagged } from "./program";

// Runs a program for as long as the component lives. The template reads `model` and calls `send`.
export const useProgram = <Model, Msg, Cmd extends Tagged, Props>(
  program: Program<Model, Msg, Cmd, Props>,
  options: Omit<Launch<Model, Msg, Cmd, Props>, "onModel">,
): { readonly model: Readonly<ShallowRef<Model>>; readonly send: (message: Msg) => void } => {
  const runtime = launch(program, { ...options, onModel: (next) => (model.value = next) });
  const model = shallowRef(runtime.model());
  onScopeDispose(runtime.stop);
  return { model, send: runtime.send };
};
