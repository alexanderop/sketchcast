if (location.pathname.startsWith("/finish/")) {
  void import("./finish/editor.ts");
} else {
  void import("./mountEditor.ts");
}
