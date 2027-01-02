import type { VenueRecord } from "./api";
import { isWebUrl } from "./format";

/** A venue's website, or else its address on a map. A name alone is not worth searching for. */
export function venueLink(venue: VenueRecord | undefined): string | undefined {
  if (!venue) {
    return undefined;
  }
  if (isWebUrl(venue.websiteUrl)) {
    return venue.websiteUrl;
  }
  return venue.address
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${venue.name}, ${venue.address}`)}`
    : undefined;
}
