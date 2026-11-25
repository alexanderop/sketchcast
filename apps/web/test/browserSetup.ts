import { beforeEach } from "vite-plus/test";

import "../src/style.css";

// Components remember view settings (zoom, tab, microphone) in localStorage. Cleared before each
// test, not after: a timed-out test can still write after its own teardown.
beforeEach(() => {
  localStorage.clear();
});
