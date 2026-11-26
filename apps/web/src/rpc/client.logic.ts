export const CONNECTION_LOST =
  "The connection to the editor's server dropped. What was already changed is kept; reload the page if this stays.";

// The transport's own words for a socket that closed or never opened.
export const isConnectionLoss = (message: string) =>
  /Socket(Read|Write|Open|Close)Error/.test(message);
