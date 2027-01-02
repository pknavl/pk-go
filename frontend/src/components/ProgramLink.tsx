import { faArrowUpRightFromSquare } from "@fortawesome/free-solid-svg-icons";
import type { EventRecord } from "../lib/api";
import { getConfig } from "../lib/config";
import { Link } from "./catalyst/link";
import { Icon } from "./ui";

/** To the event's page on the website, once there is one. */
export function ProgramLink({ event }: { event: EventRecord }) {
  const { websiteUrl } = getConfig();
  if (
    !websiteUrl ||
    !event.programPublishedAt ||
    event.archivedAt ||
    event.status === "cancelled"
  ) {
    return null;
  }

  return (
    <Link
      href={`${websiteUrl}/events/${encodeURIComponent(event.slug)}`}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-2 text-sm font-medium underline"
    >
      View public program
      <Icon icon={faArrowUpRightFromSquare} />
    </Link>
  );
}
