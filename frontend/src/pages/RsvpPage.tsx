import { faChevronLeft, faPersonChalkboard } from "@fortawesome/free-solid-svg-icons";
import { useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import { useSignedIn } from "../auth/AuthContext";
import { Button } from "../components/catalyst/button";
import { Field, FieldGroup, Label } from "../components/catalyst/fieldset";
import { Input } from "../components/catalyst/input";
import { Link } from "../components/catalyst/link";
import { RsvpChoice } from "../components/RsvpChoice";
import { EmptyState, Icon, Loaded, PageHeader, Panel } from "../components/ui";
import { useAction } from "../hooks/useAction";
import { useResource } from "../hooks/useResource";
import { getMyRsvp, MyRsvp, putMyRsvp } from "../lib/api";
import { formatDate, formatDateTime } from "../lib/dates";
import { label, sessionName } from "../lib/format";

function RsvpForm({
  eventId,
  rsvp,
  onSaved
}: {
  eventId: string;
  rsvp: MyRsvp;
  onSaved: () => void;
}) {
  const { api } = useSignedIn();
  const { busy, run } = useAction();
  const [answers, setAnswers] = useState(rsvp.rsvpBySession);
  const [notes, setNotes] = useState(rsvp.rsvpNotesBySession);
  const open = rsvp.sessions.filter((session) => !session.passed);

  return (
    <form
      className="space-y-6"
      onSubmit={(submitted) => {
        submitted.preventDefault();
        void run(async () => {
          // Only the sessions that can be answered, so that nothing else is overwritten.
          const shown = (values: Record<string, string>) =>
            Object.fromEntries(open.map(({ sessionId }) => [sessionId, values[sessionId] ?? ""]));
          await putMyRsvp({
            ...api,
            eventId,
            body: { rsvpBySession: shown(answers), rsvpNotesBySession: shown(notes) }
          });
          onSaved();
          return "RSVP saved";
        });
      }}
    >
      {rsvp.sessions.map((session) => {
        const name =
          session.kind === "event" ? "PechaKucha Night" : label(session.kind).toLowerCase();

        const passed = session.passed
          ? `This ${session.kind === "event" ? "PechaKucha Night" : "session"} has passed`
          : undefined;

        const panel = (
          <Panel
            title={sessionName(session.kind)}
            className={passed ? "opacity-50" : undefined}
            description={[
              formatDateTime(session.date),
              session.venueOverride ?? rsvp.event.venueName,
              passed ??
                (session.presenterRsvpDeadline
                  ? `RSVP by ${formatDate(session.presenterRsvpDeadline)}`
                  : "")
            ]
              .filter(Boolean)
              .join(" · ")}
          >
            <FieldGroup>
              <RsvpChoice
                label={`Attending ${name}?`}
                value={answers[session.sessionId] ?? ""}
                onChange={(answer) => setAnswers({ ...answers, [session.sessionId]: answer })}
                disabled={session.passed}
              />
              <Field>
                <Label>Note for organizers about {name}</Label>
                <Input
                  maxLength={500}
                  disabled={session.passed}
                  value={notes[session.sessionId] ?? ""}
                  onChange={(e) => setNotes({ ...notes, [session.sessionId]: e.target.value })}
                />
              </Field>
            </FieldGroup>
          </Panel>
        );

        // On a wrapper, because disabled controls don't all report the pointer.
        return (
          <div key={session.sessionId} title={passed}>
            {panel}
          </div>
        );
      })}
      {open.length > 0 ? (
        <Button type="submit" disabled={busy}>
          Save
        </Button>
      ) : null}
    </form>
  );
}

export default function RsvpPage() {
  const { eventId = "" } = useParams();
  const { api } = useSignedIn();
  const navigate = useNavigate();
  // Opened from a link elsewhere, such as an email, there is nowhere in the app to go back to.
  const cameFromApp = useLocation().key !== "default";
  const leave = () => void (cameFromApp ? navigate(-1) : navigate("/tasks"));
  const resource = useResource(() => getMyRsvp({ ...api, eventId }), eventId);

  return (
    <>
      <Link
        href="/tasks"
        className="mb-4 inline-flex items-center gap-2 text-sm text-zinc-500"
        onClick={(event) => {
          if (cameFromApp) {
            event.preventDefault();
            leave();
          }
        }}
      >
        <Icon icon={faChevronLeft} />
        {cameFromApp ? "Back" : "Tasks"}
      </Link>
      <Loaded resource={resource}>
        {({ rsvp }) => (
          <>
            <PageHeader title="RSVP" description={rsvp.event.name} />
            {rsvp.sessions.length === 0 ? (
              <EmptyState icon={faPersonChalkboard}>There are no sessions to answer.</EmptyState>
            ) : (
              <RsvpForm key={eventId} eventId={eventId} rsvp={rsvp} onSaved={leave} />
            )}
          </>
        )}
      </Loaded>
    </>
  );
}
