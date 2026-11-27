import { describe, expect, it } from "vite-plus/test";

import { CONNECTION_LOST, messageOf } from "./EditorClient.logic";

describe("messageOf", () => {
  it("keeps the server's own words", () => {
    expect(messageOf(new Error('There is no video called "intro".'))).toBe(
      'There is no video called "intro".',
    );
  });

  it("names a dropped socket as a lost connection", () => {
    expect(messageOf(new Error("SocketCloseError: 1006"))).toBe(CONNECTION_LOST);
    expect(messageOf({ message: "SocketOpenError" })).toBe(CONNECTION_LOST);
  });

  it("falls back to the error's name when it has no message", () => {
    const error = new Error("");
    error.name = "RpcClientError";
    expect(messageOf(error)).toBe("RpcClientError");
  });
});
