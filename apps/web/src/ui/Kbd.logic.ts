// Key names as the editor writes them ("meta", "shift", "arrowup"), and the
// glyph a person sees. "meta" is the command key on a Mac and Ctrl elsewhere.
const GLYPHS: Readonly<Record<string, string>> = {
  win: "⊞",
  command: "⌘",
  shift: "⇧",
  control: "⌃",
  option: "⌥",
  enter: "↵",
  delete: "⌦",
  backspace: "⌫",
  escape: "Esc",
  tab: "⇥",
  capslock: "⇪",
  arrowup: "↑",
  arrowright: "→",
  arrowdown: "↓",
  arrowleft: "←",
  pageup: "⇞",
  pagedown: "⇟",
  home: "↖",
  end: "↘",
  space: "Space",
};

const PLATFORM: Readonly<Record<string, { readonly mac: string; readonly other: string }>> = {
  meta: { mac: "⌘", other: "Ctrl" },
  ctrl: { mac: "⌃", other: "Ctrl" },
  alt: { mac: "⌥", other: "Alt" },
};

export const keyLabel = (value: string, mac: boolean): string => {
  const platform = PLATFORM[value.toLowerCase()];
  if (platform !== undefined) return mac ? platform.mac : platform.other;
  return GLYPHS[value.toLowerCase()] ?? value;
};

// Read once: the platform does not change while the page is open.
export const IS_MAC = typeof navigator !== "undefined" && /Macintosh;/.test(navigator.userAgent);
