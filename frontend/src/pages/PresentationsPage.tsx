import { faArrowUpRightFromSquare, faPersonChalkboard } from "@fortawesome/free-solid-svg-icons";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { useSignedIn } from "../auth/AuthContext";
import { BioEditor } from "../components/BioEditor";
import { Button } from "../components/catalyst/button";
import { Checkbox, CheckboxField, CheckboxGroup } from "../components/catalyst/checkbox";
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
import { formatDate, formatDateTime } from "../lib/dates";
import { label } from "../lib/format";
import { uploadPresenterAsset } from "../lib/uploads";

type Presentation = { event: EventRecord; presenter: PresenterOnEventRecord };

const rehearsals = (event: EventRecord) =>
  (event.sessions ?? []).filter((session) => session.kind.startsWith("rehearsal"));

const sessionLabel = (session: SessionRecord) =>
  `${label(session.kind)} · ${formatDateTime(session.date)}`;

function initialForm(presenter: PresenterOnEventRecord, pronouns: string) {
  return {
    programDisplayName: presenter.programDisplayName ?? "",
    preferredPronouns: presenter.preferredPronouns ?? pronouns,
    bio: presenter.bio ?? "",
    headshotUrl: presenter.headshotUrl ?? "",
    instagram: presenter.socialLinks?.instagram ?? "",
    bluesky: presenter.socialLinks?.bluesky ?? "",
    linkedin: presenter.socialLinks?.linkedin ?? "",
    website: presenter.socialLinks?.website ?? "",
    presentationUploadUrl: presenter.presentationUploadUrl ?? "",
    externalPresentationUrl: presenter.externalPresentationUrl ?? "",
    rsvpBySession: presenter.rsvpBySession ?? {},
    rsvpNotes: presenter.rsvpNotes ?? "",
    mailingListGeneral: presenter.mailingListPreferences?.general === true,
    mailingListPresenterAlumni: presenter.mailingListPreferences?.presenterAlumni === true,
    videoProofApproved: Boolean(presenter.videoProofApprovedAt)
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
  const [form, setForm] = useState<Form>(() => initialForm(presenter, me.user.pronouns ?? ""));
  const set = (change: Partial<Form>) => setForm((current) => ({ ...current, ...change }));
  const sessions = rehearsals(event);
  const mailing = presenter.mailingListPreferences;

  const upload = (assetKind: "headshot" | "presentation", file: File) =>
    void run(async () => {
      const uploaded = await uploadPresenterAsset({
        ...api,
        eventId: event.eventId,
        assetKind,
        file
      });
      set(
        assetKind === "headshot"
          ? { headshotUrl: uploaded.assetUrl }
          : { presentationUploadUrl: uploaded.assetUrl }
      );
      const what = assetKind === "headshot" ? "Headshot" : "Presentation";
      return `${what} uploaded; save your updates to keep it`;
    });

  const openPrivate = (value: string) =>
    void run(async () => {
      const { url } = await resolveAsset({ ...api, value });
      window.open(url, "_blank", "noopener,noreferrer");
    });

  const text = (key: keyof Form, name: string, placeholder?: string) => (
    <Field>
      <Label>{name}</Label>
      <Input
        value={form[key] as string}
        placeholder={placeholder}
        onChange={(e) => set({ [key]: e.target.value })}
      />
    </Field>
  );

  return (
    <form
      className="space-y-6"
      onSubmit={(submitted) => {
        submitted.preventDefault();
        void run(async () => {
          const { instagram, bluesky, linkedin, website, ...rest } = form;
          const { mailingListGeneral, mailingListPresenterAlumni, ...fields } = rest;
          await patchPresenterMeEvent({
            ...api,
            eventId: event.eventId,
            body: {
              ...fields,
              socialLinks: { instagram, bluesky, linkedin, website },
              mailingListPreferences: {
                general: mailingListGeneral,
                presenterAlumni: mailingListPresenterAlumni
              }
            }
          });
          await onSaved();
          return "Presenter materials updated";
        });
      }}
    >
      <Panel title="Presenter profile">
        <FieldGroup>
          <div className="grid gap-6 sm:grid-cols-2">
            {text("programDisplayName", "Display Name for Event Materials", me.user.displayName)}
            {text("preferredPronouns", "Preferred Pronouns")}
          </div>
          <BioEditor
            label="Bio (900 characters max; links, lists, bold and italic are fine)"
            value={form.bio}
            onChange={(bio) => set({ bio })}
          />
          <div className="flex items-start gap-4">
            <UserAvatar
              src={form.headshotUrl || me.user.photoUrl}
              gravatar={gravatarFor(me.user)}
              className="size-20 text-3xl"
            />
            <div className="min-w-0 flex-1 space-y-4">
              {text("headshotUrl", "Headshot URL")}
              <FileField
                label="Upload Headshot"
                accept="image/*"
                disabled={busy}
                onFile={(file) => upload("headshot", file)}
              />
              {isPrivateAssetValue(form.headshotUrl) ? (
                <Button plain disabled={busy} onClick={() => openPrivate(form.headshotUrl)}>
                  Open uploaded headshot
                </Button>
              ) : null}
            </div>
          </div>
          <div className="grid gap-6 sm:grid-cols-2">
            {text("instagram", "Instagram")}
            {text("bluesky", "Bluesky")}
            {text("linkedin", "LinkedIn")}
            {text("website", "Website")}
          </div>
        </FieldGroup>
      </Panel>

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
          {text("externalPresentationUrl", "Alternate Presentation Upload URL")}
          <FileField
            label="Upload Presentation File"
            accept=".pdf,.ppt,.pptx,application/pdf,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation"
            disabled={busy}
            onFile={(file) => upload("presentation", file)}
          />
        </FieldGroup>
      </Panel>

      <Panel title="Rehearsal RSVP">
        {presenter.pipelineStatus !== "confirmed" ? (
          <Text>RSVPs open once you are confirmed.</Text>
        ) : sessions.length === 0 ? (
          <Text>No rehearsal sessions have been scheduled yet.</Text>
        ) : (
          <FieldGroup>
            {sessions.map((session) => (
              <Field key={session.sessionId}>
                <Label>
                  {sessionLabel(session)}
                  {session.presenterRsvpDeadline
                    ? ` · RSVP by ${formatDate(session.presenterRsvpDeadline)}`
                    : ""}
                </Label>
                <Select
                  value={form.rsvpBySession[session.sessionId] ?? ""}
                  onChange={(e) =>
                    set({
                      rsvpBySession: {
                        ...form.rsvpBySession,
                        [session.sessionId]: e.target.value
                      }
                    })
                  }
                >
                  <option value="">Select RSVP</option>
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                  <option value="maybe">Maybe</option>
                </Select>
              </Field>
            ))}
            {text("rsvpNotes", "RSVP notes")}
          </FieldGroup>
        )}
      </Panel>

      <Panel title="Mailing lists and approvals">
        <CheckboxGroup>
          <CheckboxField>
            <Checkbox
              checked={form.mailingListGeneral}
              onChange={(value) => set({ mailingListGeneral: value })}
            />
            <Label>Join the general mailing list</Label>
          </CheckboxField>
          <CheckboxField>
            <Checkbox
              checked={form.mailingListPresenterAlumni}
              onChange={(value) => set({ mailingListPresenterAlumni: value })}
            />
            <Label>Join the presenter alumni list</Label>
          </CheckboxField>
          <CheckboxField>
            <Checkbox
              checked={form.videoProofApproved}
              onChange={(value) => set({ videoProofApproved: value })}
            />
            <Label>Approve video proof</Label>
          </CheckboxField>
        </CheckboxGroup>
        {mailing?.syncedAt ? (
          <Text className="mt-4">Last synced: {formatDateTime(mailing.syncedAt)}</Text>
        ) : null}
        {mailing?.lastError ? (
          <p className="mt-2 text-sm text-red-600">Mailchimp sync issue: {mailing.lastError}</p>
        ) : null}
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
                        <TableCell>
                          {item.presenter.bioSubmittedAt ? "Submitted" : "Pending"}
                        </TableCell>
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
                  {event.doorsTime ?? "TBD"} doors, {event.eventStartTime ?? "TBD"} start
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
