import { useCallback, useEffect, useState } from "react";

/** The parts of an event that are typed into and then saved. */
export const draftSections = {
  details: { name: "event details", path: "" },
  program: { name: "program", path: "/program" },
  marketing: { name: "poster descriptions", path: "/marketing" }
};

export type DraftSection = keyof typeof draftSections;
type Values = Record<string, string>;

// What has been typed and not saved, by event and section. It outlasts leaving and coming back.
const unsaved = new Map<string, Values>();

const sectionsOf = (eventId: string) =>
  (Object.keys(draftSections) as DraftSection[]).filter((section) =>
    unsaved.has(`${eventId}/${section}`)
  );

export const hasUnsaved = (eventId: string) => sectionsOf(eventId).length > 0;

function warnBeforeClosing(event: BeforeUnloadEvent) {
  if (unsaved.size > 0) {
    event.preventDefault();
  }
}

/** The edits in progress on an event, held above its tabs so that none are lost. */
export function useDrafts(eventId: string) {
  const [, setVersion] = useState(0);

  useEffect(() => {
    window.addEventListener("beforeunload", warnBeforeClosing);
    return () => window.removeEventListener("beforeunload", warnBeforeClosing);
  }, []);

  const keep = useCallback(
    (section: DraftSection, changes: Values) => {
      if (Object.keys(changes).length > 0) {
        unsaved.set(`${eventId}/${section}`, changes);
      } else {
        unsaved.delete(`${eventId}/${section}`);
      }
      setVersion((version) => version + 1);
    },
    [eventId]
  );

  return {
    unsavedSections: sectionsOf(eventId),
    discardAll: () => sectionsOf(eventId).forEach((section) => keep(section, {})),
    of(section: DraftSection) {
      const changes = unsaved.get(`${eventId}/${section}`) ?? {};
      return {
        changes,
        dirty: Object.keys(changes).length > 0,
        /** Records typing, forgetting anything that is back to what is saved. */
        change(saved: Values, patch: Values) {
          const next = { ...unsaved.get(`${eventId}/${section}`), ...patch };
          keep(
            section,
            Object.fromEntries(
              Object.entries(next).filter(([key, value]) => value !== (saved[key] ?? ""))
            )
          );
        },
        discard: () => keep(section, {})
      };
    }
  };
}

export type Drafts = ReturnType<typeof useDrafts>;
export type Draft = ReturnType<Drafts["of"]>;
