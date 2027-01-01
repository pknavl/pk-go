import type { PublicEventSummary, PublicTalk } from "./api";
import { eventYear } from "./format";

/** "v20", "vol 20", "vol. 20" or "volume 20". */
const VOLUME = /^v(?:ol(?:ume)?)?\.?\s*(\d+)$/;

/** Without case or accents, so that "ade" finds "adé". */
const fold = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().trim();

/** The talks whose title or presenter matches. A volume number matches no talk. */
export function matchingTalks(event: PublicEventSummary, query: string): PublicTalk[] {
  const wanted = fold(query);
  if (!wanted || VOLUME.test(wanted)) {
    return [];
  }
  return (event.talks ?? []).filter((talk) =>
    [...talk.presenters, talk.title ?? ""].some((text) => fold(text).includes(wanted))
  );
}

export function matchesEvent(event: PublicEventSummary, query: string): boolean {
  const wanted = fold(query);
  const volume = VOLUME.exec(wanted);
  if (volume) {
    return event.volumeNumber === Number(volume[1]);
  }

  const held = [
    event.name,
    event.venueName,
    // The words, without the formatting.
    event.publicDescription?.replace(/<[^>]*>/g, " "),
    eventYear(event.date),
    ...(event.collaborators ?? [])
  ];
  return fold(held.join(" ")).includes(wanted) || matchingTalks(event, query).length > 0;
}
