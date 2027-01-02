import { discardDraft, readDraft, subscribeDrafts } from "@pkgo/shared/drafts";
import { useSyncExternalStore } from "react";
import { useSignedIn } from "../../auth/AuthContext";

/** The parts of an event that are typed into and then saved. */
export const draftSections = {
  details: { name: "event details", path: "" },
  program: { name: "program", path: "/program" },
  marketing: { name: "poster descriptions", path: "/marketing" }
};

export type DraftSection = keyof typeof draftSections;

export const eventDraft = (eventId: string, section: DraftSection) => `event/${eventId}/${section}`;

/** Which of an event's tabs hold unsaved changes. */
export function useEventDrafts(eventId: string) {
  const { me } = useSignedIn();
  const key = (section: DraftSection) => `${me.user.userId}:${eventDraft(eventId, section)}`;
  const held = useSyncExternalStore(subscribeDrafts, () =>
    (Object.keys(draftSections) as DraftSection[])
      .filter((section) => readDraft(key(section)))
      .join()
  );
  const unsavedSections = (held ? held.split(",") : []) as DraftSection[];

  return {
    unsavedSections,
    discardAll: () => unsavedSections.forEach((section) => discardDraft(key(section)))
  };
}
