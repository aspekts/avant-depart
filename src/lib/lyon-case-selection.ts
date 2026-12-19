/**
 * Which Lyon case the note controls belong to. Controls act only when the selected ID
 * equals the case the server resolved; while a fetch is pending or failed they are hidden.
 */
export type LyonLoadState = "loading" | "ready" | "error";

export function isSelectedCaseReady(
  selectedId: string,
  resolvedId: string | null | undefined,
  loadState: LyonLoadState,
): boolean {
  return loadState === "ready" && typeof resolvedId === "string" && resolvedId === selectedId;
}

/** Drafts are owned by one case ID; switching never moves text to another case. */
export function setDraftFor(
  drafts: Readonly<Record<string, string>>,
  ownerId: string,
  text: string,
): Record<string, string> {
  return { ...drafts, [ownerId]: text };
}
