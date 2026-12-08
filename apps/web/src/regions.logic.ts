// The editor's regions, in the order F6 visits them, and where the focus lands in each: the
// selected scene, the play button, the open tab. A region not on screen is passed over.

export const REGIONS = {
  top: { label: "Top bar", start: undefined },
  script: { label: "Script", start: ".scene.on[data-scene]" },
  picture: { label: "Program", start: ".transport .key.play" },
  panel: { label: "Inspector and chat", start: '[role="tab"][aria-selected="true"]' },
  timeline: { label: "Timeline", start: 'button.scene[data-scene][aria-pressed="true"]' },
} as const satisfies Record<
  string,
  { readonly label: string; readonly start?: string | undefined }
>;

export type RegionId = keyof typeof REGIONS;

/** What marks an element as a region, for a screen reader and for F6. */
export const regionAttrs = (id: RegionId) => ({
  "data-region": id,
  "aria-label": REGIONS[id].label,
});

/**
 * The region F6 (`by` 1) or Shift+F6 (`by` -1) goes to from `current`, among those on screen in
 * their order. From outside every region, F6 goes to the first and Shift+F6 to the last.
 */
export const nextRegion = (
  present: ReadonlyArray<string>,
  current: string | undefined,
  by: 1 | -1,
): string | undefined => {
  if (present.length === 0) return undefined;
  const at = current === undefined ? -1 : present.indexOf(current);
  if (at === -1) return by === 1 ? present[0] : present.at(-1);
  return present[(at + by + present.length) % present.length];
};
