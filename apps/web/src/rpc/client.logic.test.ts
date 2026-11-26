import { expect, it } from "vite-plus/test";

import { isConnectionLoss } from "./client.logic";

it.each([
  { message: "SocketReadError: An error occurred during Read", lost: true },
  { message: 'SocketOpenError: timeout waiting for "open"', lost: true },
  { message: 'There is no video called "x".', lost: false },
])("$message is a lost connection: $lost", ({ message, lost }) => {
  expect(isConnectionLoss(message)).toBe(lost);
});
