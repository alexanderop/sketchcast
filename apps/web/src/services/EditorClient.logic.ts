export const CONNECTION_LOST =
  "The connection to the editor's server dropped. What was already changed is kept; reload the page if this stays.";

// The transport's own words for a socket that closed or never opened.
const isConnectionLoss = (message: string) => /Socket(Read|Write|Open|Close)Error/.test(message);

// The words a person sees for any failure: the server's own message, or the connection notice.
export const messageOf = (failure: unknown): string => {
  const message =
    failure instanceof Error
      ? failure.message || failure.name
      : typeof failure === "object" && failure !== null && "message" in failure
        ? String(failure.message)
        : String(failure);
  return isConnectionLoss(message) ? CONNECTION_LOST : message;
};
