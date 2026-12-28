import { faArrowUpRightFromSquare, faPersonChalkboard } from "@fortawesome/free-solid-svg-icons";
import { useEffect, useState } from "react";
import { useLocation, useSearchParams } from "react-router";
import { useSignedIn } from "../auth/AuthContext";
import { Button } from "../components/catalyst/button";
import { Field, FieldGroup, Label } from "../components/catalyst/fieldset";
import { Input } from "../components/catalyst/input";
import { Link } from "../components/catalyst/link";
import { Select } from "../components/catalyst/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "../components/catalyst/table";
import { Text } from "../components/catalyst/text";
import { TaskTable } from "../components/TaskTable";
import {
  EmptyState,
  FileField,
  Icon,
  Loaded,
  PageHeader,
  Panel,
  StatusBadge
} from "../components/ui";
import { gravatarFor, UserAvatar } from "../components/UserAvatar";
import { useAction } from "../hooks/useAction";
import { useGravatar } from "../hooks/useGravatar";
import { useResource } from "../hooks/useResource";
import {
  EventRecord,
  isPrivateAssetValue,
  listPresenterMeEvents,
  patchPresenterMeEvent,
  PresenterOnEventRecord,
  resolveAsset,
  SessionRecord
} from "../lib/api";
import { formatDate, formatDateTime, formatTime } from "../lib/dates";
import { label } from "../lib/format";
import { sanitizeBioHtml } from "../lib/sanitize";
import { uploadPresenterAsset } from "../lib/uploads";

type Presentation = { event: EventRecord; presenter: PresenterOnEventRecord };

const rehearsals = (event: EventRecord) =>
  (event.sessions ?? []).filter((session) => session.kind.startsWith("rehearsal"));

const sessionLabel = (session: SessionRecord) =>
  `${label(session.kind)} · ${formatDateTime(session.date)}`;

function initialForm(presenter: PresenterOnEventRecord, displayName: string) {
  return {
    programDisplayName: presenter.programDisplayName ?? displayName,
    presentationUploadUrl: presenter.presentationUploadUrl ?? "",
    externalPresentationUrl: presenter.externalPresentationUrl ?? ""
  };
}

type Form = ReturnType<typeof initialForm>;

function PresentationForm({
  presentation: { event, presenter },
  onSaved
}: {
  presentation: Presentation;
  onSaved: () => Promise<void>;
}) {
  const { api, me } = useSignedIn();
  const { busy, run } = useAction();
  const [form, setForm] = useState<Form>(() => initialForm(presenter, me.user.displayName));
  const set = (change: Partial<Form>) => setForm((current) => ({ ...current, ...change }));

  const saveHeadshot = async (body: Record<string, unknown>, message: string) => {
    await patchPresenterMeEvent({ ...api, eventId: event.eventId, body });
    await onSaved();
    return message;
  };

  const upload = (assetKind: "headshot" | "presentation", file: File) =>
    void run(async () => {
      const uploaded = await uploadPresenterAsset({
        ...api,
        eventId: event.eventId,
        assetKind,
        file
      });
      // A headshot is kept as soon as it is chosen, which completes its task.
      if (assetKind === "headshot") {
        return saveHeadshot({ headshotUrl: uploaded.assetUrl }, "Headshot saved");
      }
      set({ presentationUploadUrl: uploaded.assetUrl });
      return "Presentation uploaded; save your updates to keep it";
    });

  const openPrivate = (value: string) =>
    void run(async () => {
      const { url } = await resolveAsset({ ...api, value });
      window.open(url, "_blank", "noopener,noreferrer");
    });

  const gravatar = useGravatar(me.user.photoRemoved ? undefined : me.user.email);
  const [foundGravatar, setFoundGravatar] = useState("");
  const hasProfilePhoto = Boolean(me.user.photoUrl || (gravatar && foundGravatar === gravatar));
  const eventHeadshot = presenter.headshotUrl ?? "";
  const usingProfilePhoto = !eventHeadshot && Boolean(presenter.photoSubmittedAt);
  const instagram = me.user.socialLinks?.instagram;
  const { hash } = useLocation();

  // The headshot task points straight at its panel.
  useEffect(() => {
    if (hash) {
      document.getElementById(hash.slice(1))?.scrollIntoView?.();
    }
  }, [hash]);

  return (
    <form
      className="space-y-6"
      onSubmit={(submitted) => {
        submitted.preventDefault();
        void run(async () => {
          await patchPresenterMeEvent({
            ...api,
            eventId: event.eventId,
            body: {
              ...form,
              // Left as their own name, it follows their profile.
              programDisplayName:
                form.programDisplayName.trim() === me.user.displayName
                  ? ""
                  : form.programDisplayName
            }
          });
          await onSaved();
          return "Presenter materials updated";
        });
      }}
    >
      <Panel title="Presenter profile">
        <FieldGroup>
          <Field>
            <Label>Display Name for Event Materials</Label>
            <Input
              value={form.programDisplayName}
              onChange={(e) => set({ programDisplayName: e.target.value })}
            />
          </Field>
          <div className="space-y-2">
            <Text>
              Pronouns: {me.user.pronouns || "none given"} · Instagram: {instagram || "none given"}
            </Text>
            {me.user.bio ? (
              <div
                className="rich-text text-sm"
                dangerouslySetInnerHTML={{ __html: sanitizeBioHtml(me.user.bio) }}
              />
            ) : (
              <Text>You haven't written a bio yet.</Text>
            )}
            <Button outline href="/profile">
              Edit in Profile
            </Button>
          </div>
        </FieldGroup>
      </Panel>

      <div id="headshot">
        <Panel title="Headshot">
          <div className="flex items-start gap-4">
            <UserAvatar
              person={me.user}
              src={eventHeadshot || me.user.photoUrl}
              gravatar={gravatarFor(me.user)}
              className="size-20 text-3xl"
            />
            {gravatar ? (
              <img src={gravatar} alt="" hidden onLoad={() => setFoundGravatar(gravatar)} />
            ) : null}
            <div className="min-w-0 flex-1 space-y-4">
              <Text>
                {usingProfilePhoto
                  ? "Using your profile photo."
                  : eventHeadshot
                    ? "Using a photo uploaded for this event."
                    : "Choose the photo for this event."}
              </Text>
              {hasProfilePhoto && !usingProfilePhoto ? (
                <Button
                  outline
                  disabled={busy}
                  onClick={() =>
                    void run(() =>
                      saveHeadshot({ useProfilePhoto: true }, "Using your profile photo")
                    )
                  }
                >
                  Use my profile photo
                </Button>
              ) : null}
              <FileField
                label="Upload Headshot"
                accept="image/*"
                disabled={busy}
                onFile={(file) => upload("headshot", file)}
              />
              {isPrivateAssetValue(eventHeadshot) ? (
                <Button plain disabled={busy} onClick={() => openPrivate(eventHeadshot)}>
                  Open uploaded headshot
                </Button>
              ) : null}
            </div>
          </div>
        </Panel>
      </div>

      <Panel title="Presentation">
        <FieldGroup>
          <Field>
            <Label>Shared Template Upload Link</Label>
            <Input value={form.presentationUploadUrl} readOnly />
          </Field>
          {isPrivateAssetValue(form.presentationUploadUrl) ? (
            <Button outline disabled={busy} onClick={() => openPrivate(form.presentationUploadUrl)}>
              Open uploaded presentation
            </Button>
          ) : null}
          <Field>
            <Label>Alternate Presentation Upload URL</Label>
            <Input
              value={form.externalPresentationUrl}
              onChange={(e) => set({ externalPresentationUrl: e.target.value })}
            />
          </Field>
          <FileField
            label="Upload Presentation File"
            accept=".pdf,.ppt,.pptx,application/pdf,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation"
            disabled={busy}
            onFile={(file) => upload("presentation", file)}
          />
        </FieldGroup>
      </Panel>

      <Button type="submit" disabled={busy}>
        Save Presenter Updates
      </Button>
    </form>
  );
}

export default function PresentationsPage() {
  const { api, me } = useSignedIn();
  const resource = useResource(() => listPresenterMeEvents(api));
  const [params, setParams] = useSearchParams();

  return (
    <>
      <PageHeader title="Presentations" />
      <Loaded resource={resource}>
        {({ events }) => {
          const selected =
            events.find(({ event }) => event.eventId === params.get("event")) ?? events[0];

          if (!selected) {
            return (
              <EmptyState icon={faPersonChalkboard}>
                You aren't presenting at any events yet.
              </EmptyState>
            );
          }

          const { event, presenter } = selected;

          return (
            <div className="space-y-6">
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeader>Event</TableHeader>
                    <TableHeader>Status</TableHeader>
                    <TableHeader>Bio</TableHeader>
                    <TableHeader>Headshot</TableHeader>
                    <TableHeader>RSVP</TableHeader>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {events.map((item) => {
                    const total = rehearsals(item.event);
                    const answered = total.filter(
                      (s) => item.presenter.rsvpBySession?.[s.sessionId]
                    ).length;
                    return (
                      <TableRow key={item.event.eventId}>
                        <TableCell>{item.event.name}</TableCell>
                        <TableCell>
                          <StatusBadge status={item.presenter.pipelineStatus} />
                        </TableCell>
                        <TableCell>{item.presenter.bio ? "Submitted" : "Pending"}</TableCell>
                        <TableCell>
                          {item.presenter.photoSubmittedAt ? "Submitted" : "Pending"}
                        </TableCell>
                        <TableCell>
                          {total.length > 0 ? `${answered}/${total.length}` : "Not open"}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>

              <Field className="max-w-md">
                <Label>Event</Label>
                <Select
                  value={event.eventId}
                  onChange={(e) => setParams({ event: e.target.value })}
                >
                  {events.map((item) => (
                    <option key={item.event.eventId} value={item.event.eventId}>
                      {item.event.name}
                    </option>
                  ))}
                </Select>
              </Field>

              <Panel
                title="Event info"
                description={`${event.name} · ${formatDate(event.date)} · ${event.venueName}`}
              >
                <Text>
                  {event.doorsTime ? formatTime(event.doorsTime) : "TBD"} doors,{" "}
                  {event.eventStartTime ? formatTime(event.eventStartTime) : "TBD"} start
                </Text>
                <ul className="mt-3 space-y-2 text-sm">
                  {rehearsals(event).map((session) => (
                    <li key={session.sessionId}>
                      <span className="font-medium">{sessionLabel(session)}</span>
                      {" · "}
                      {session.venueOverride ?? event.venueName}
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
              </Panel>

              <Panel title="My tasks">
                <TaskTable
                  tasks={event.tasks ?? []}
                  nameFor={(id) => (id === me.user.userId ? me.user.displayName : "Someone else")}
                  users={[me.user]}
                  onChanged={resource.reload}
                  empty="No presenter tasks are currently assigned."
                />
              </Panel>

              <Panel
                title="Presentation resources"
                description="Keep to 20 slides, aim for clear visuals, test links and videos in advance, and use the alternate upload field if you aren't using the shared template."
              >
                {presenter.oneDriveTemplateUrl ? (
                  <Button
                    outline
                    href={presenter.oneDriveTemplateUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Icon icon={faArrowUpRightFromSquare} />
                    Open shared PowerPoint template
                  </Button>
                ) : (
                  <Text>The template link will appear here when your organizer shares it.</Text>
                )}
              </Panel>

              <PresentationForm
                key={event.eventId}
                presentation={selected}
                onSaved={resource.reload}
              />
            </div>
          );
        }}
      </Loaded>
    </>
  );
}
