import type { PublicEventSummary } from "../lib/api";
import { mapUrl, safeUrl } from "../lib/format";

/** A venue's name, linked to its website or else its address on a map, if either is known. */
export function VenueName({ event }: { event: PublicEventSummary }) {
  const { venueName, venueAddress, venueWebsiteUrl } = event;
  const href =
    safeUrl(venueWebsiteUrl) ??
    (venueAddress ? mapUrl(`${venueName}, ${venueAddress}`) : undefined);

  return href ? (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="underline decoration-yellow-500 decoration-2 underline-offset-4"
    >
      {venueName}
    </a>
  ) : (
    venueName
  );
}
