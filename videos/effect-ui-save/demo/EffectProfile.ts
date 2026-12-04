import { Command, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Context, Effect, Schema } from "effect";

export class Profiles extends Context.Service<Profiles, {
  readonly save: (name: string) => Effect.Effect<void, Error>
}>()("Profiles") {}
const Message = UiSchema.TaggedEnum({
  ChangedName: { value: Schema.String }, ClickedSave: {}, SaveFailed: {}, SaveSucceeded: {}
});
export class SaveProfile extends Command.Service<SaveProfile>()("SaveProfile", {
  args: { name: Schema.String }, success: Message
}) {
  static readonly layer = this.toLayer(Effect.gen(function* () {
    const profiles = yield* Profiles;
    return ({ name }) => profiles.save(name).pipe(Effect.match({
      onSuccess: () => Message.SaveSucceeded(), onFailure: () => Message.SaveFailed()
    }));
  }));
}
export const Profile = Html.component({
  name: "Profile", model: Schema.Struct({ name: Schema.String, status: Schema.String }), message: Message
}).make({
  init: () => ({ name: "Alex", status: "Ready" }),
  update: {
    ChangedName: ($, { value }) => $.evolve({ name: value }),
    ClickedSave: ($) => $.evolve({ status: "Saving…" }).run(SaveProfile.make({ name: $.model.name })),
    SaveFailed: ($) => $.evolve({ status: "Couldn’t save" }),
    SaveSucceeded: ($) => $.evolve({ status: "Saved" })
  },
  view: (h, m) => h.div.children(
    h.label.children("Display name", h.input.value(m.name).disabled(m.status === "Saving…").on("input", ({ value }) => Message.ChangedName({ value }))),
    h.button.disabled(m.status === "Saving…").on("click", Message.ClickedSave()).children("Save"),
    h.output.children(m.status)
  )
});
