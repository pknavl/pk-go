import { hasUnstoredDrafts } from "@pkgo/shared/drafts";

/** Drafts survive leaving. The browser is only asked to warn where they could not be stored. */
export function warnBeforeLosingDrafts(): void {
  window.addEventListener("beforeunload", (event) => {
    if (hasUnstoredDrafts()) {
      event.preventDefault();
    }
  });
}
