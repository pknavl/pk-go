import type { ReactNode } from "react";
import { useSignedIn } from "../auth/AuthContext";
import { Link } from "../components/catalyst/link";
import { listVenues, VenueRecord } from "../lib/api";
import { venueLink } from "../lib/venues";
import { useResource } from "./useResource";

/** Shows a venue's name, linked where its website or street address is on record. */
export function useVenueName() {
  const { api } = useSignedIn();
  const resource = useResource(() => listVenues(api), "", { live: ["venues"] });

  return (name: string | undefined): ReactNode => {
    const href = venueLink(
      resource.data?.venues.find(
        (venue: VenueRecord) => venue.name.toLowerCase() === name?.trim().toLowerCase()
      )
    );
    return href ? (
      // Above the link that covers a table row.
      <Link href={href} target="_blank" rel="noreferrer" className="relative z-10 underline">
        {name}
      </Link>
    ) : (
      name
    );
  };
}
