import { Button } from "../../components/catalyst/button";
import { Link } from "../../components/catalyst/link";
import { Text } from "../../components/catalyst/text";
import { Panel } from "../../components/ui";
import type { EventRecord } from "../../lib/api";
import { formatDate, formatDateTime, formatTime } from "../../lib/dates";
import { label } from "../../lib/format";
import { useVenueName } from "../../hooks/useVenueName";

export function EventTab({ event }: { event: EventRecord }) {
  const venueName = useVenueName();
  const rehearsals = (event.sessions ?? []).filter((session) =>
    session.kind.startsWith("rehearsal")
  );

  return (
    <div className="max-w-2xl space-y-6">
      <Panel
        title={event.name}
        description={
          <>
            {formatDate(event.date)} · {venueName(event.venueName)}
          </>
        }
      >
        <Text>
          {event.doorsTime ? formatTime(event.doorsTime) : "TBD"} doors,{" "}
          {event.eventStartTime ? formatTime(event.eventStartTime) : "TBD"} start
        </Text>
      </Panel>

      <Panel
        title="Rehearsals"
        actions={
          <Button outline href={`/presentations/${event.eventId}/rsvp`}>
            RSVP
          </Button>
        }
      >
        {rehearsals.length === 0 ? (
          <Text>No rehearsals are scheduled yet.</Text>
        ) : (
          <ul className="space-y-2 text-sm">
            {rehearsals.map((session) => (
              <li key={session.sessionId}>
                <span className="font-medium">
                  {label(session.kind)} · {formatDateTime(session.date)}
                </span>
                {" · "}
                {venueName(session.venueOverride ?? event.venueName)}
                {session.meetingUrl ? (
                  <>
                    {" · "}
                    <Link
                      href={session.meetingUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="underline"
                    >
                      Session link
                    </Link>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
