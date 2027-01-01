import { conflict, notFound, badRequest, forbidden } from "../../shared/app-error";
import { makeId } from "../../shared/ids";
import { nowIso } from "../../shared/time";
import {
  inviteDueOffsetDays,
  inviteTemplateId,
  syncEventInvitationTasks,
  syncInvitationTask
} from "./invitation-tasks";
import {
  assertEnumValue,
  optionalArrayOfStrings,
  optionalBoolean,
  optionalRecord,
  optionalString,
  optionalWebUrl,
  requireString
} from "../../shared/validation";
import {
  hasEventRole,
  requireAdmin,
  requireEventAccess,
  requireOrganizer,
  requireOwnerOrOrganizer,
  hasOrgRole,
  isLiveGrant,
  isOrganizerOrAdmin,
  organizerIds
} from "../auth/access";
import { MAPPINGS_LIMIT, parseRedirects, storeEntries } from "../domain/redirects";
import type { PublishRedirects } from "../redirects/publisher";
import type { IdentityService } from "../auth/identity";
import type { AppRepository } from "../data/repository";
import { syncActionTasks } from "./task-actions";
import {
  countTasksToHandOver,
  handOverTasks,
  releaseOrganizerTasks,
  restoreOwnTasks,
  scheduler
} from "./handover";
import { followReviewTask } from "../proposals/follow-task";
import { followTriggeredTasks } from "../task-triggers/follow";
import { isPersonal } from "../domain/task-triggers";
import {
  addMaterial,
  findFile,
  loadPresentation,
  presentationIdFor,
  presentersOf,
  regroupPresenter,
  saveVideoDetails,
  saveVideoLink,
  viewPresentation
} from "./presentations";
import type { MailchimpService } from "../integrations/mailchimp-service";
import type { OneDriveService } from "../integrations/onedrive-service";
import type { NotificationService } from "../notifications/service";
import { ensureMainSession, findMainSession, followEvent, followMainSession } from "./main-session";
import {
  isTakingPart,
  rsvpTemplateId,
  syncRsvpTasks,
  datedRsvpSessions,
  rsvpSessions
} from "./rsvp";
import { grantIdFor, userPk } from "../domain/keys";
import { actionTypeOf, taskActions, withAction } from "../domain/task-actions";
import {
  computeInitialReminderAt,
  computeReminderSchedule,
  computeTaskDueDate,
  computeTaskExpiry,
  eventTaskTemplates,
  presenterTaskTemplates
} from "../domain/task-templates";
import { normalizePhone, requireEmail, requirePhone } from "../domain/contact";
import type { EmailSender } from "../notifications/senders";
import type { CloseUserConnections } from "../realtime/connections";
import type { ProfilePhotoStore } from "../uploads/profile-photos";
import { availableEventId } from "../domain/event-ids";
import { splitDisplayName } from "../domain/person-names";
import { otherPhotos } from "../domain/person-photos";
import { richText } from "../domain/rich-text";
import { availableDisplayName, claimDisplayName } from "../domain/user-names";
import type {
  AppRequestContext,
  AuditEntry,
  CommentRecord,
  EventDashboard,
  EventPoster,
  EventRecord,
  EventRsvp,
  ExpenseRecord,
  ExpenseTransferRecord,
  EventRole,
  Grant,
  Presentation,
  PresentationMaterial,
  PresenterOnEvent,
  PresenterPipelineStatus,
  Role,
  SessionRecord,
  RedirectsRecord,
  TaskRecord,
  User,
  VenueRecord
} from "../domain/types";
import {
  allRoles,
  commentVisibilities,
  eventRoles,
  eventStatuses,
  expenseStatuses,
  GENERAL_EVENT_ID,
  grantKinds,
  posterSlots,
  presenterPipelineStatuses,
  sessionKinds,
  taskAssignmentModes,
  taskStatuses,
  accentColors,
  themes,
  timeFormats
} from "../domain/types";

export interface MyRsvp {
  /** Rehearsals that have not started yet. */
  sessions: SessionRecord[];
  rsvpBySession: Record<string, string>;
  rsvpNotesBySession: Record<string, string>;
  event: Pick<EventRecord, "name" | "venueName">;
}

export interface ContactEntry {
  userId: string;
  name: string;
  firstName?: string;
  lastName?: string;
  appearance?: User["appearance"];
  photoUrl?: string;
  photoRemoved?: boolean;
  email?: string;
  phone?: string;
  status: string;
  archivedAt?: string;
  history: Array<{ eventId: string; eventName: string; eventDate: string; outcome: string }>;
}

export interface AppService {
  getMe(context: AppRequestContext): Promise<{ ok: true; user: User; grants: Grant[] }>;
  checkMyEmail(context: AppRequestContext, body: unknown): Promise<{ ok: true }>;
  syncMyEmail(context: AppRequestContext): Promise<{ ok: true }>;
  patchMe(
    context: AppRequestContext,
    body: unknown
  ): Promise<{ ok: true; user: User; grants: Grant[] }>;
  listUsers(
    context: AppRequestContext,
    query: Record<string, string | undefined>
  ): Promise<{ ok: true; users: User[]; organizerIds: string[] }>;
  createUser(context: AppRequestContext, body: unknown): Promise<{ ok: true; user: User }>;
  inviteUser(
    context: AppRequestContext,
    userId: string
  ): Promise<{ ok: true; user: User; invitationSent: boolean; groups: string[] }>;
  getUserAccount(
    context: AppRequestContext,
    userId: string
  ): Promise<{
    ok: true;
    user: User;
    accountExists: boolean;
    enabled?: boolean;
    userStatus?: string;
    groups: string[];
  }>;
  resetUserPassword(
    context: AppRequestContext,
    userId: string
  ): Promise<{
    ok: true;
    user: User;
    passwordResetSent: boolean;
    accountExists: boolean;
    enabled?: boolean;
    userStatus?: string;
    groups: string[];
  }>;
  /** Removes someone who never presented, and their sign-in account. */
  deleteUser(context: AppRequestContext, userId: string): Promise<{ ok: true }>;
  getUser(
    context: AppRequestContext,
    userId: string
  ): Promise<{ ok: true; user: User; grants: Grant[]; history: ContactEntry["history"] }>;
  /** Refuses a picture filed under someone who isn't on record. */
  requirePhotoUploadFor(context: AppRequestContext, userId: string): Promise<void>;
  /** Refuses anyone who may not change this person's photo. */
  requirePhotoEditor(context: AppRequestContext, userId: string): Promise<void>;
  patchUser(
    context: AppRequestContext,
    userId: string,
    body: unknown
  ): Promise<{ ok: true; user: User; signInUpdated?: boolean; previousAddressNotified?: boolean }>;
  issueGrant(
    context: AppRequestContext,
    userId: string,
    body: unknown
  ): Promise<{ ok: true; grant: Grant }>;
  revokeGrant(context: AppRequestContext, userId: string, grantId: string): Promise<{ ok: true }>;
  /** How many open tasks someone would have to hand over if deactivated. */
  getUserHandover(
    context: AppRequestContext,
    userId: string
  ): Promise<{ ok: true; taskCount: number }>;
  deactivateUser(
    context: AppRequestContext,
    userId: string,
    body?: unknown
  ): Promise<{ ok: true; user: User }>;
  reactivateUser(context: AppRequestContext, userId: string): Promise<{ ok: true; user: User }>;
  archiveUser(context: AppRequestContext, userId: string): Promise<{ ok: true; user: User }>;
  unarchiveUser(context: AppRequestContext, userId: string): Promise<{ ok: true; user: User }>;
  listUserComments(
    context: AppRequestContext,
    userId: string
  ): Promise<{ ok: true; comments: CommentRecord[] }>;
  addUserComment(
    context: AppRequestContext,
    userId: string,
    body: unknown
  ): Promise<{ ok: true; comment: CommentRecord }>;
  listVenues(context: AppRequestContext): Promise<{ ok: true; venues: VenueRecord[] }>;
  createVenue(context: AppRequestContext, body: unknown): Promise<{ ok: true; venue: VenueRecord }>;
  patchVenue(
    context: AppRequestContext,
    venueId: string,
    body: unknown
  ): Promise<{ ok: true; venue: VenueRecord }>;
  deleteVenue(context: AppRequestContext, venueId: string): Promise<{ ok: true }>;
  listContacts(context: AppRequestContext): Promise<{ ok: true; contacts: ContactEntry[] }>;
  listEvents(
    context: AppRequestContext,
    query: Record<string, string | undefined>
  ): Promise<{ ok: true; events: EventRecord[] }>;
  createEvent(
    context: AppRequestContext,
    body: unknown
  ): Promise<{ ok: true; event: EventRecord; createdTasks: TaskRecord[] }>;
  getEvent(context: AppRequestContext, eventId: string): Promise<{ ok: true; event: EventRecord }>;
  patchEvent(
    context: AppRequestContext,
    eventId: string,
    body: unknown
  ): Promise<{ ok: true; event: EventRecord }>;
  cancelEvent(
    context: AppRequestContext,
    eventId: string
  ): Promise<{ ok: true; event: EventRecord; dismissedTaskCount: number }>;
  archiveEvent(
    context: AppRequestContext,
    eventId: string
  ): Promise<{ ok: true; event: EventRecord }>;
  listSessions(
    context: AppRequestContext,
    eventId: string
  ): Promise<{ ok: true; sessions: SessionRecord[] }>;
  createSession(
    context: AppRequestContext,
    eventId: string,
    body: unknown
  ): Promise<{ ok: true; session: SessionRecord }>;
  patchSession(
    context: AppRequestContext,
    eventId: string,
    sessionId: string,
    body: unknown
  ): Promise<{ ok: true; session: SessionRecord }>;
  deleteSession(
    context: AppRequestContext,
    eventId: string,
    sessionId: string
  ): Promise<{ ok: true }>;
  listPresenters(
    context: AppRequestContext,
    eventId: string
  ): Promise<{ ok: true; presenters: PresenterOnEvent[] }>;
  createPresenter(
    context: AppRequestContext,
    eventId: string,
    body: unknown
  ): Promise<{ ok: true; presenter: PresenterOnEvent; user: User }>;
  patchPresenter(
    context: AppRequestContext,
    eventId: string,
    userId: string,
    body: unknown
  ): Promise<{ ok: true; presenter: PresenterOnEvent }>;
  deletePresenter(
    context: AppRequestContext,
    eventId: string,
    userId: string
  ): Promise<{ ok: true }>;
  reorderPresenters(
    context: AppRequestContext,
    eventId: string,
    body: unknown
  ): Promise<{ ok: true; presenters: PresenterOnEvent[] }>;
  provisionPresenterTemplate(
    context: AppRequestContext,
    eventId: string,
    userId: string
  ): Promise<{
    ok: true;
    presenter: PresenterOnEvent;
    fileName: string;
    notificationQueued: boolean;
  }>;
  invitePresenter(
    context: AppRequestContext,
    eventId: string,
    userId: string
  ): Promise<{
    ok: true;
    presenter: PresenterOnEvent;
    invitationRecorded: true;
    invitationSent: boolean;
    groups: string[];
  }>;
  /** Every event with its sessions and tasks, and the general tasks. */
  listWorkspace(context: AppRequestContext): Promise<{
    ok: true;
    events: EventRecord[];
    sessions: SessionRecord[];
    tasks: TaskRecord[];
  }>;
  listTasks(
    context: AppRequestContext,
    eventId: string,
    query: Record<string, string | undefined>
  ): Promise<{ ok: true; tasks: TaskRecord[] }>;
  createTask(
    context: AppRequestContext,
    eventId: string,
    body: unknown
  ): Promise<{ ok: true; task: TaskRecord }>;
  patchTask(
    context: AppRequestContext,
    taskId: string,
    body: unknown
  ): Promise<{ ok: true; task: TaskRecord }>;
  claimTask(context: AppRequestContext, taskId: string): Promise<{ ok: true; task: TaskRecord }>;
  completeTask(
    context: AppRequestContext,
    taskId: string,
    body: unknown
  ): Promise<{ ok: true; task: TaskRecord }>;
  dismissTask(
    context: AppRequestContext,
    taskId: string,
    body: unknown
  ): Promise<{ ok: true; task: TaskRecord }>;
  getEventDashboard(
    context: AppRequestContext,
    eventId: string
  ): Promise<{ ok: true; dashboard: EventDashboard }>;
  getRosterMatrix(
    context: AppRequestContext,
    eventId: string
  ): Promise<{
    ok: true;
    presenters: PresenterOnEvent[];
    taskColumns: string[];
    rows: Array<Record<string, unknown>>;
  }>;
  listAudit(
    context: AppRequestContext,
    query: Record<string, string | undefined>
  ): Promise<{ ok: true; entries: AuditEntry[]; next?: string }>;
  listExpenses(context: AppRequestContext): Promise<{ ok: true; expenses: ExpenseRecord[] }>;
  createExpense(
    context: AppRequestContext,
    body: unknown
  ): Promise<{ ok: true; expense: ExpenseRecord }>;
  patchExpense(
    context: AppRequestContext,
    expenseId: string,
    body: unknown
  ): Promise<{ ok: true; expense: ExpenseRecord }>;
  listPresenterMeEvents(
    context: AppRequestContext
  ): Promise<{ ok: true; events: Array<{ event: EventRecord; presenter: PresenterOnEvent }> }>;
  getMyRsvp(context: AppRequestContext, eventId: string): Promise<{ ok: true; rsvp: MyRsvp }>;
  putMyRsvp(context: AppRequestContext, eventId: string, body: unknown): Promise<{ ok: true }>;
  patchPresenterMeEvent(
    context: AppRequestContext,
    eventId: string,
    body: unknown
  ): Promise<{ ok: true; user: User; presenter: PresenterOnEvent }>;
  getPresentation(
    context: AppRequestContext,
    eventId: string,
    presentationId: string
  ): Promise<{ ok: true; presentation: Awaited<ReturnType<typeof viewPresentation>> }>;
  patchPresentation(
    context: AppRequestContext,
    eventId: string,
    presentationId: string,
    body: unknown
  ): Promise<{ ok: true }>;
  addPresentationMaterial(
    context: AppRequestContext,
    eventId: string,
    presentationId: string,
    body: unknown
  ): Promise<{ ok: true }>;
  /** Checks that the file may be read; the caller signs the download. */
  getPresentationFile(
    context: AppRequestContext,
    eventId: string,
    presentationId: string,
    materialId: string
  ): Promise<PresentationMaterial>;
  /** How many open tasks are the signed-in person's to do, across everything. */
  countMyOpenTasks(context: AppRequestContext): Promise<{ ok: true; count: number }>;
  getRedirects(context: AppRequestContext): Promise<{ ok: true; mappings: string }>;
  putRedirects(context: AppRequestContext, body: unknown): Promise<{ ok: true; count: number }>;
}

function isOrganizer(context: AppRequestContext): boolean {
  return isOrganizerOrAdmin(context.grants);
}

/**
 * The limit is on what is written now. A longer bio already held, such as an imported one, is
 * left alone so that saving other details doesn't fail on it.
 */
function sanitizeBio(value: string | undefined, held?: string): string | undefined {
  if (!value) {
    return undefined;
  }

  if (value !== held && value.length > 900) {
    throw badRequest("VALIDATION_FAILED", "Field 'bio' must be 900 characters or fewer");
  }

  return value;
}

/** Far past any real one, so that a page can't be made enormous. */
const DESCRIPTION_LIMIT = 20_000;

function description(value: unknown): string | undefined {
  const html = richText(optionalString(value, "publicDescription"));
  if (html && html.length > DESCRIPTION_LIMIT) {
    throw badRequest("VALIDATION_FAILED", "The public description is too long");
  }
  return html;
}

function sanitizeSocialLinks(value: unknown): User["socialLinks"] | undefined {
  const record = optionalRecord(value, "socialLinks");
  if (!record) {
    return undefined;
  }

  return {
    instagram: optionalString(record.instagram, "socialLinks.instagram"),
    bluesky: optionalString(record.bluesky, "socialLinks.bluesky"),
    linkedin: optionalString(record.linkedin, "socialLinks.linkedin"),
    website: optionalString(record.website, "socialLinks.website")
  };
}

/** Unlike other profile text, a blank is kept: it says there are no restrictions. */
function dietaryUpdate(current: User, value: unknown): string | undefined {
  return value == null
    ? current.dietaryRestrictions
    : (optionalString(value, "dietaryRestrictions") ?? "");
}

/** Days are compared in Asheville, where an evening session is already tomorrow in UTC. */
function assertRsvpDeadline(session: SessionRecord): void {
  const { date, presenterRsvpDeadline, rsvpEnabled } = session;
  if (rsvpEnabled === false || !presenterRsvpDeadline) {
    return;
  }

  // A bare date is stored as midnight or noon UTC.
  const sessionDay = /^\d{4}-\d{2}-\d{2}(T(00|12):00:00(\.000)?Z)?$/.test(date)
    ? date.slice(0, 10)
    : new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(date));

  if (presenterRsvpDeadline.slice(0, 10) > sessionDay) {
    throw badRequest("VALIDATION_FAILED", "The RSVP due date can't be after the session date");
  }
}

function stringList(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string")) {
    throw badRequest("VALIDATION_FAILED", `Field '${field}' must be a list of strings`);
  }

  return [...new Set(value as string[])];
}

function changedSessionIds(
  current: Record<string, string> | undefined,
  next: Record<string, string> | undefined
): string[] {
  const sessionIds = new Set([...Object.keys(current ?? {}), ...Object.keys(next ?? {})]);
  return Array.from(sessionIds).filter(
    (sessionId) => (current?.[sessionId] ?? "") !== (next?.[sessionId] ?? "")
  );
}

/** Saves a person's own choices and passes on to Mailchimp what they changed. */
async function updateMailingLists(input: {
  mailchimp?: MailchimpService;
  user: User;
  hasPresented: boolean;
  value: unknown;
}): Promise<User["mailingListPreferences"]> {
  const before = input.user.mailingListPreferences;
  const record = optionalRecord(input.value, "mailingListPreferences");
  if (!record) {
    return before;
  }

  const general = optionalBoolean(record.general, "mailingListPreferences.general");
  // Only people who have presented are offered the alumni list.
  const presenterAlumni = input.hasPresented
    ? optionalBoolean(record.presenterAlumni, "mailingListPreferences.presenterAlumni")
    : undefined;
  const next = {
    ...before,
    chosenAt: nowIso(),
    general: general ?? before?.general ?? false,
    presenterAlumni: presenterAlumni ?? before?.presenterAlumni ?? false
  };

  // An empty box unsubscribes only if it was checked: they may have joined some other way.
  const change = (chosen: boolean | undefined, was: boolean | undefined) =>
    chosen === true || (chosen === false && was === true) ? chosen : undefined;
  const sent = {
    general: change(general, before?.general),
    presenterAlumni: change(presenterAlumni, before?.presenterAlumni)
  };
  // After a failure the whole choice is sent again, or an unsubscribe could be lost.
  const retry = before?.lastError ? { general, presenterAlumni } : sent;
  if (!input.mailchimp || (retry.general === undefined && retry.presenterAlumni === undefined)) {
    return next;
  }

  const result = await input.mailchimp.syncPreferences({ email: input.user.email, ...retry });
  if (!result.syncedAt && !result.error) {
    return next;
  }
  return { ...next, syncedAt: result.syncedAt ?? next.syncedAt, lastError: result.error };
}

async function hasPresented(repository: AppRepository, userId: string): Promise<boolean> {
  for (const presenter of await repository.listPresentationsForUser(userId)) {
    if (presenter.pipelineStatus !== "confirmed") {
      continue;
    }
    const event = await repository.findEventById(presenter.eventId);
    if (event && event.status !== "cancelled" && computeTaskExpiry(event) <= nowIso()) {
      return true;
    }
  }
  return false;
}

async function completeMailingListTasks(
  repository: AppRepository,
  context: AppRequestContext,
  user: User
): Promise<void> {
  for (const { eventId } of await repository.listPresentationsForUser(user.userId)) {
    await syncActionTasks({
      repository,
      actorUserId: context.actor.userId,
      eventId,
      type: "choose_mailing_lists",
      matches: (task) => task.subjectUserId === user.userId,
      facts: { user }
    });
  }
}

const MAX_POSTERS = 30;

const websiteImage = (poster: EventPoster | undefined) => poster?.webUrl ?? poster?.url;
const filesOf = (poster: EventPoster) =>
  [poster.url, poster.thumbnailUrl, poster.webUrl].filter((url): url is string => Boolean(url));

/** Deletes every size of the posters that are no longer on the event. */
async function erasePosters(
  photos: ProfilePhotoStore,
  before: EventRecord,
  after: EventPoster[]
): Promise<void> {
  // An event from before there was a list has at most the website's image.
  const previous =
    before.posters ?? (before.posterImageUrl ? [{ posterId: "", url: before.posterImageUrl }] : []);
  const kept = new Set(after.flatMap(filesOf));
  for (const url of previous.flatMap(filesOf).filter((file) => !kept.has(file))) {
    const key = photos.posterKeyFor(url, before.eventId);
    if (key) {
      // The poster is already gone from the event; a file left behind only costs storage.
      await photos.erase(key).catch((error) => console.warn("Poster file not deleted", error));
    }
  }
}
const MAX_RSVP_NOTE = 500;

const MAX_COLLABORATORS = 10;
const MAX_COLLABORATOR_NAME = 100;

function parseCollaborators(value: unknown): string[] {
  const names = optionalArrayOfStrings(value, "collaborators") ?? [];
  const unique = new Map(
    names
      .map((name) => name.trim())
      .filter(Boolean)
      .map((name) => [name.toLowerCase(), name])
  );
  if (
    unique.size > MAX_COLLABORATORS ||
    [...unique.values()].some((name) => name.length > MAX_COLLABORATOR_NAME)
  ) {
    throw badRequest(
      "VALIDATION_FAILED",
      `Give at most ${MAX_COLLABORATORS} collaborators, each up to ${MAX_COLLABORATOR_NAME} characters`
    );
  }
  return [...unique.values()];
}

function parsePosters(value: unknown): EventPoster[] {
  if (!Array.isArray(value) || value.length > MAX_POSTERS) {
    throw badRequest(
      "VALIDATION_FAILED",
      `Field 'posters' must be an array of at most ${MAX_POSTERS} posters`
    );
  }

  const taken = new Set<string>();
  return value.map((entry) => {
    const poster = optionalRecord(entry, "posters") ?? {};
    const requested =
      poster.slot == null ? undefined : assertEnumValue(poster.slot, "posters.slot", posterSlots);
    // A slot holds one poster; any other becomes an extra.
    const slot = requested && !taken.has(requested) ? requested : undefined;
    if (slot) {
      taken.add(slot);
    }
    return {
      posterId: optionalString(poster.posterId, "posters.posterId") ?? makeId("poster"),
      url: requireString(poster.url, "posters.url"),
      thumbnailUrl: optionalString(poster.thumbnailUrl, "posters.thumbnailUrl"),
      webUrl: optionalString(poster.webUrl, "posters.webUrl"),
      slot,
      description: optionalString(poster.description, "posters.description")
    };
  });
}

function parseRsvpNotes(value: unknown): Record<string, string> | undefined {
  const record = optionalRecord(value, "rsvpNotesBySession");
  if (!record) {
    return undefined;
  }

  const notes: Record<string, string> = {};
  for (const [sessionId, entry] of Object.entries(record)) {
    const note = optionalString(entry, "rsvpNotesBySession");
    if (note && note.length > MAX_RSVP_NOTE) {
      throw badRequest(
        "VALIDATION_FAILED",
        `RSVP notes must be ${MAX_RSVP_NOTE} characters or fewer`
      );
    }
    if (note) {
      notes[sessionId] = note;
    }
  }

  return notes;
}

// General tasks have no event to hold a grant on; visibility is checked per task.
function requireTaskAccess(context: AppRequestContext, task: TaskRecord): void {
  if (task.eventId !== GENERAL_EVENT_ID) {
    requireEventAccess(context, task.eventId, ["presenter", "emcee", "volunteer"]);
  }
}

async function requireVenueNameFree(
  repository: AppRepository,
  name: string,
  venueId?: string
): Promise<void> {
  const venue = await repository.findVenueByName(name);
  if (venue && venue.venueId !== venueId) {
    throw conflict("VENUE_EXISTS", `A venue named '${name}' already exists`);
  }
}

/** Turns a contact into a user, ahead of giving them a role and an account. */
async function activateContact(
  repository: AppRepository,
  context: AppRequestContext,
  user: User
): Promise<User> {
  if (user.status !== "contact") {
    return user;
  }

  requireAccountEmail(user);
  // Active users are never archived.
  const updated: User = { ...user, status: "active", archivedAt: undefined, updatedAt: nowIso() };
  await repository.saveUser(updated);
  await buildAudit(repository, context, "User", user.userId, "activate", user, updated);
  return updated;
}

function requireNotDeactivated(user: User): void {
  if (user.status === "deactivated") {
    throw conflict("USER_DEACTIVATED", "An admin has to reactivate this user first");
  }
}

async function setArchived(
  repository: AppRepository,
  context: AppRequestContext,
  user: User,
  archived: boolean
): Promise<User> {
  const updated: User = {
    ...user,
    archivedAt: archived ? nowIso() : undefined,
    updatedAt: nowIso()
  };
  await repository.saveUser(updated);
  const action = archived ? "archive" : "unarchive";
  await buildAudit(repository, context, "User", user.userId, action, user, updated);
  return updated;
}

function requireAccountEmail(user: User): void {
  if (!user.email) {
    throw badRequest("VALIDATION_FAILED", "Add an email address before inviting this contact");
  }
}

async function renameVenueOnEvents(
  repository: AppRepository,
  context: AppRequestContext,
  from: string,
  to: string
): Promise<void> {
  const matches = (name: string | undefined) => name?.toLowerCase() === from.toLowerCase();

  for (const event of await repository.listEvents()) {
    if (matches(event.venueName)) {
      const updated: EventRecord = { ...event, venueName: to, updatedAt: nowIso() };
      await repository.saveEvent(updated);
      await buildAudit(repository, context, "Event", event.eventId, "update", event, updated);
    }

    for (const session of await repository.listSessionsForEvent(event.eventId)) {
      if (matches(session.venueOverride)) {
        const updated: SessionRecord = { ...session, venueOverride: to, updatedAt: nowIso() };
        await repository.saveSession(updated);
        await buildAudit(
          repository,
          context,
          "Session",
          session.sessionId,
          "update",
          session,
          updated
        );
      }
    }
  }
}

async function dismissOpenTasks(
  repository: AppRepository,
  context: AppRequestContext,
  eventId: string
): Promise<number> {
  let dismissed = 0;
  for (const task of await repository.listTasksForEvent(eventId)) {
    // Invitation tasks follow their person, who may be presenting another night too.
    if (["completed", "dismissed"].includes(task.status) || task.templateId === inviteTemplateId) {
      continue;
    }

    const next: TaskRecord = { ...task, status: "dismissed", updatedAt: nowIso() };
    await repository.saveTask(next);
    await buildAudit(repository, context, "Task", task.taskId, "dismiss", task, next);
    dismissed += 1;
  }

  return dismissed;
}

/** Moves due dates that still follow the event date; ones changed by hand stay put. */
async function moveEventDates(
  repository: AppRepository,
  context: AppRequestContext,
  before: EventRecord,
  after: EventRecord
): Promise<void> {
  const templates = [
    ...eventTaskTemplates(),
    ...presenterTaskTemplates(),
    { templateId: inviteTemplateId, dueOffsetDays: inviteDueOffsetDays }
  ];

  for (const task of await repository.listTasksForEvent(after.eventId)) {
    const template = templates.find((entry) => entry.templateId === task.templateId);
    if (
      !template ||
      ["completed", "dismissed"].includes(task.status) ||
      task.dueDate !== computeTaskDueDate(before, template.dueOffsetDays)
    ) {
      continue;
    }

    const dueDate = computeTaskDueDate(after, template.dueOffsetDays);
    const next: TaskRecord = {
      ...task,
      dueDate,
      nextReminderAt: computeInitialReminderAt(dueDate),
      reminderStepIndex: 0,
      updatedAt: nowIso()
    };
    await repository.saveTask(next);
    await buildAudit(repository, context, "Task", task.taskId, "update", task, next);
  }

  // Presentation records are indexed by the event date.
  for (const presenter of await repository.listPresentersForEvent(after.eventId)) {
    await repository.savePresenterOnEvent(presenter, after.date);
  }
}

/** A presenter's record as they may see it: without what organizers noted about them. */
function ownView(presenter: PresenterOnEvent): PresenterOnEvent {
  return {
    ...presenter,
    presentationId: presentationIdFor(presenter),
    organizerIds: undefined,
    emceeNotes: undefined,
    internalNotes: undefined
  };
}

/** Off the roster, but kept so their history shows they were asked. */
function isRemoved(presenter: PresenterOnEvent): boolean {
  return presenter.pipelineStatus === "declined" || presenter.pipelineStatus === "withdrew";
}

function historyOutcome(presenter: PresenterOnEvent, event: EventRecord) {
  switch (presenter.pipelineStatus) {
    case "confirmed":
      return event.status !== "cancelled" && event.date.slice(0, 10) < nowIso().slice(0, 10)
        ? "presented"
        : "confirmed";
    case "withdrew":
      return "withdrew";
    case "prospective":
      return "considered";
    default:
      return "invited";
  }
}

async function removeFromRoster(input: {
  repository: AppRepository;
  identity?: IdentityService;
  context: AppRequestContext;
  event: EventRecord;
  presenter: PresenterOnEvent;
}): Promise<void> {
  const { repository, identity, context, event, presenter } = input;
  const { eventId, userId } = presenter;
  // Someone who was never asked was only a note to ourselves, with no history to keep.
  const asked =
    presenter.pipelineStatus !== "prospective" ||
    Boolean(presenter.invitedAt || presenter.confirmedAt);
  const removed: PresenterOnEvent | undefined = asked
    ? {
        ...presenter,
        pipelineStatus:
          presenter.confirmedAt || presenter.pipelineStatus === "confirmed"
            ? "withdrew"
            : "declined",
        updatedAt: nowIso()
      }
    : undefined;
  if (removed) {
    await repository.savePresenterOnEvent(removed, event.date);
  } else {
    await repository.deletePresenterOnEvent(eventId, userId);
  }
  await buildAudit(
    repository,
    context,
    "PresenterOnEvent",
    `${eventId}:${userId}`,
    removed ? "update" : "delete",
    presenter,
    removed
  );

  const grantId = grantIdFor({ kind: "event", eventId, role: "presenter" });
  await repository.deleteGrant(userId, grantId);
  await syncInvitationTask({
    repository,
    actorUserId: context.actor.userId,
    userId,
    presenter: removed
  });
  // Reopened if they are added again.
  await deactivatePresenterTasks(repository, context, eventId, userId);
  await syncRsvpTasks(repository, context.actor.userId, event);

  if (identity) {
    const user = await requireUser(repository, userId);
    const grants = await repository.listGrantsForUser(userId);
    await identity.syncUser(user, grants);
  }
}

/** Waiting to be confirmed, which nobody can still be once the night has happened. */
const isPotential = (presenter: PresenterOnEvent) =>
  presenter.pipelineStatus === "prospective" || presenter.pipelineStatus === "invited";

const hasHappened = (event: EventRecord) =>
  event.status === "completed" || computeTaskExpiry(event) <= nowIso();

function requirePossibleStatus(event: EventRecord, status: PresenterPipelineStatus): void {
  if (hasHappened(event) && isPotential({ pipelineStatus: status } as PresenterOnEvent)) {
    throw badRequest(
      "VALIDATION_FAILED",
      "This night has happened, so nobody can be waiting to be confirmed for it"
    );
  }
}

/** Run on a schedule: takes those never confirmed off the rosters of nights that are over. */
export async function clearPotentialPresenters(repository: AppRepository): Promise<void> {
  const events = new Map(
    (await repository.listEvents()).filter(hasHappened).map((event) => [event.eventId, event])
  );
  const stale = (await repository.listAllPresenters()).filter(
    (presenter) => isPotential(presenter) && events.has(presenter.eventId)
  );

  for (const { eventId, userId } of stale) {
    try {
      // The list can lag behind, and they may have been confirmed since.
      const presenter = await repository.findPresenterOnEvent(eventId, userId);
      if (presenter && isPotential(presenter)) {
        const event = events.get(eventId)!;
        await removeFromRoster({ repository, context: scheduler, event, presenter });
      }
    } catch (error) {
      console.error(`Could not take ${userId} off the roster of ${eventId}`, error);
    }
  }
}

/** Their record across events, oldest first. */
function historyOf(
  userId: string,
  records: PresenterOnEvent[],
  events: Map<string, EventRecord>
): ContactEntry["history"] {
  return records
    .flatMap((record) => {
      const event = events.get(record.eventId);
      return record.userId === userId && event
        ? [
            {
              eventId: event.eventId,
              eventName: event.name,
              eventDate: event.date,
              outcome: historyOutcome(record, event)
            }
          ]
        : [];
    })
    .sort((left, right) => left.eventDate.localeCompare(right.eventDate));
}

function isOnboardedPresenter(presenter: PresenterOnEvent): boolean {
  return presenter.pipelineStatus === "confirmed";
}

/**
 * Sends the "your template is ready" notification once communication is flowing for the
 * presenter. Safe to call repeatedly: it no-ops until the presenter is onboarded, and marks
 * `templateNotifiedAt` after queueing (the notification is also deduped by key).
 */
async function notifyPresenterTemplateIfReady(input: {
  repository: AppRepository;
  notifications?: NotificationService;
  context: AppRequestContext;
  event: EventRecord;
  presenter: PresenterOnEvent;
  user: User;
}): Promise<PresenterOnEvent> {
  const { repository, notifications, context, event, presenter, user } = input;
  const { template } = await loadPresentation(
    repository,
    event.eventId,
    presentationIdFor(presenter)
  );

  if (
    !notifications ||
    !template ||
    presenter.templateNotifiedAt ||
    !isOnboardedPresenter(presenter) ||
    user.status !== "active"
  ) {
    return presenter;
  }

  await notifications.queuePresenterTemplateNotification(context, event, template, user);

  const updated: PresenterOnEvent = {
    ...presenter,
    templateNotifiedAt: nowIso(),
    updatedAt: nowIso()
  };
  await repository.savePresenterOnEvent(updated, event.date);
  return updated;
}

/** Copies the template for a presentation and keeps the link to it. */
async function createTemplate(input: {
  repository: AppRepository;
  onedrive: OneDriveService;
  event: EventRecord;
  presentationId: string;
  user: User;
}) {
  const { repository, onedrive, event, presentationId, user } = input;
  const copy = await onedrive.provisionPresenterTemplate({ event, user });
  const presentation = await loadPresentation(repository, event.eventId, presentationId);
  const template = {
    url: copy.shareUrl,
    fileName: copy.fileName,
    itemId: copy.itemId,
    createdAt: nowIso()
  };
  await repository.savePresentation({ ...presentation, template, updatedAt: nowIso() });
  return template;
}

/** A presenter who pulls out has nothing left to do for the event. */
async function deactivatePresenterTasks(
  repository: AppRepository,
  context: AppRequestContext,
  eventId: string,
  userId: string
): Promise<void> {
  // An organizer keeps the work assigned to them as an organizer.
  const organizer = isOrganizerOrAdmin(await repository.listGrantsForUser(userId));

  for (const task of await repository.listTasksForEvent(eventId)) {
    const theirs =
      task.subjectUserId === userId || (!organizer && task.assigneeIds.includes(userId));
    if (!theirs || task.status === "completed" || task.status === "dismissed") {
      continue;
    }
    if (task.templateId === rsvpTemplateId) {
      continue;
    }

    const others = task.assigneeIds.filter((id) => id !== userId);
    const updated: TaskRecord =
      task.subjectUserId !== userId && others.length > 0
        ? { ...task, assigneeIds: others, updatedAt: nowIso() }
        : {
            ...task,
            status: "dismissed",
            deactivatedAt: nowIso(),
            nextReminderAt: undefined,
            updatedAt: nowIso()
          };
    await repository.saveTask(updated);
    await buildAudit(repository, context, "Task", task.taskId, "update", task, updated);
  }
}

async function restorePresenterTasks(
  repository: AppRepository,
  context: AppRequestContext,
  eventId: string,
  userId: string
): Promise<void> {
  for (const task of await repository.listTasksForEvent(eventId)) {
    if (!task.deactivatedAt || !task.assigneeIds.includes(userId)) {
      continue;
    }

    const updated: TaskRecord = {
      ...task,
      status: "open",
      deactivatedAt: undefined,
      ...computeReminderSchedule(task.dueDate),
      updatedAt: nowIso()
    };
    await repository.saveTask(updated);
    await buildAudit(repository, context, "Task", task.taskId, "update", task, updated);
  }
}

/** Over once its day is, after which what its program says no longer changes. */
function isPastEvent(event: EventRecord): boolean {
  return Boolean(event.archivedAt) || computeTaskExpiry(event) <= nowIso();
}

/**
 * Carries a profile edit to the events still ahead. Past events keep what they had, so the name
 * and photo they were reading from the profile are written down before those move on.
 */
async function followProfile(input: {
  repository: AppRepository;
  notifications?: NotificationService;
  context: AppRequestContext;
  before: User;
  after: User;
}): Promise<void> {
  const { repository, context, before, after } = input;
  const renamed = before.displayName !== after.displayName;
  const rephotographed = before.photoUrl !== after.photoUrl;
  const rebio = before.bio !== after.bio;
  const repronouned = before.pronouns !== after.pronouns;
  const relinked = before.socialLinks?.instagram !== after.socialLinks?.instagram;
  if (!renamed && !rephotographed && !rebio && !repronouned && !relinked) {
    return;
  }

  for (const presenter of await repository.listPresentationsForUser(after.userId)) {
    const event = await repository.findEventById(presenter.eventId);
    if (!event) {
      continue;
    }

    const past = isPastEvent(event);
    const change: Partial<PresenterOnEvent> = {};
    if (past) {
      if (renamed && !presenter.programDisplayName) {
        change.programDisplayName = before.displayName;
      }
      if (rephotographed && !presenter.headshotUrl && before.photoUrl) {
        change.headshotUrl = before.photoUrl;
      }
    } else {
      if (rebio) {
        change.bio = after.bio;
        change.bioSubmittedAt = after.bio ? nowIso() : undefined;
      }
      if (repronouned) {
        change.preferredPronouns = after.pronouns;
      }
      if (relinked) {
        change.socialLinks = after.socialLinks;
      }
      // A copy of the old profile photo, rather than one chosen for this event.
      if (
        rephotographed &&
        before.photoUrl &&
        presenter.headshotUrl === before.photoUrl &&
        !before.photoUrl.includes("/presenter-assets/")
      ) {
        change.headshotUrl = undefined;
      }
    }
    if (Object.keys(change).length === 0) {
      continue;
    }

    const updated: PresenterOnEvent = { ...presenter, ...change, updatedAt: nowIso() };
    await repository.savePresenterOnEvent(updated, event.date);
    await buildAudit(
      repository,
      context,
      "PresenterOnEvent",
      `${event.eventId}:${after.userId}`,
      "update",
      presenter,
      updated
    );

    if (!past && rebio && presenter.pipelineStatus === "confirmed") {
      await syncActionTasks({
        repository,
        actorUserId: context.actor.userId,
        eventId: event.eventId,
        type: "submit_bio",
        matches: (task) => task.subjectUserId === after.userId,
        facts: { presenter: updated }
      });
      if (after.bio) {
        await input.notifications?.queuePresenterSubmissionNotifications(
          context,
          event.eventId,
          `${after.displayName} submitted presenter materials`
        );
      }
    }
  }
}

/** For profile text: left out it keeps its value, and blank it is cleared. */
function profileText(current: string | undefined, value: unknown, field: string) {
  return value == null ? current : optionalString(value, field);
}

async function displayNameForNewUser(
  repository: AppRepository,
  requested: string | undefined,
  fallback: string
): Promise<string> {
  return requested
    ? claimDisplayName(repository, requested)
    : availableDisplayName(repository, fallback);
}

// Names are only checked when they change, so other edits never fail on them.
async function changedDisplayName(
  repository: AppRepository,
  current: User,
  value: unknown
): Promise<string> {
  const requested = optionalString(value, "displayName");
  return requested && requested !== current.displayName
    ? claimDisplayName(repository, requested, current.userId)
    : current.displayName;
}

function appearanceUpdate(current: User, value: unknown): User["appearance"] {
  const requested = optionalRecord(value, "appearance");
  if (!requested) {
    return current.appearance;
  }

  const next = { ...current.appearance };
  if (requested.theme != null) {
    next.theme = assertEnumValue(requested.theme, "appearance.theme", themes);
  }
  if (requested.accentColor != null) {
    next.accentColor = assertEnumValue(
      requested.accentColor,
      "appearance.accentColor",
      accentColors
    );
  }
  if (requested.timeFormat != null) {
    next.timeFormat = assertEnumValue(requested.timeFormat, "appearance.timeFormat", timeFormats);
  }
  if (requested.hidePastEvents != null) {
    next.hidePastEvents = optionalBoolean(requested.hidePastEvents, "appearance.hidePastEvents");
  }
  return next;
}

// A new or removed number has to be confirmed again.
function phoneUpdate(current: User, value: unknown): Pick<User, "phone" | "phoneConfirmedAt"> {
  const requested = value === undefined ? current.phone : optionalString(value, "phone");
  // Only a changed number is checked, so an old one never blocks other edits.
  const phone = requested && requested !== current.phone ? requirePhone(requested) : requested;
  // The same number saved in an older format stays confirmed.
  const unchanged = phone === current.phone || phone === normalizePhone(current.phone ?? "");
  return {
    phone,
    phoneConfirmedAt: unchanged ? current.phoneConfirmedAt : undefined
  };
}

function optionalPhone(value: unknown): string | undefined {
  const phone = optionalString(value, "phone");
  return phone && requirePhone(phone);
}

// Absent keeps the current value; blank clears it.
function namePart(current: string | undefined, value: unknown, field: string): string | undefined {
  return value === undefined ? current : optionalString(value, field);
}

async function assertEmailFree(
  repository: AppRepository,
  email: string,
  userId: string
): Promise<void> {
  const owner = await repository.findUserByEmail(email);
  if (owner && owner.userId !== userId) {
    throw conflict("EMAIL_TAKEN", "That email address belongs to another account");
  }
}

// Their email is how they sign in, so once the account is active only an admin may move it.
// An organizer manages everyone else, but not their fellow organizers and admins.
async function requireMayManage(
  repository: AppRepository,
  context: AppRequestContext,
  userId: string
): Promise<void> {
  if (context.actor.userId === userId || hasOrgRole(context, ["admin"])) {
    return;
  }

  if (isOrganizerOrAdmin(await repository.listGrantsForUser(userId))) {
    throw forbidden(
      "GRANT_REQUIRED",
      "Only an administrator can manage another organizer or administrator"
    );
  }
}

// Kept so that someone who has not signed in yet can be told apart from someone never asked.
async function markInvited(repository: AppRepository, user: User): Promise<User> {
  const invited: User = { ...user, invitedAt: nowIso(), updatedAt: nowIso() };
  await repository.saveUser(invited);
  return invited;
}

/** Names read out of the display name follow it. Ones somebody typed are left alone. */
function followingNames(current: User, displayName: string): Partial<User> {
  if (displayName === current.displayName) {
    return {};
  }

  const read = splitDisplayName(current.displayName);
  const typed =
    (current.firstName || current.lastName) &&
    (current.firstName !== read?.firstName || current.lastName !== read?.lastName);
  const next = splitDisplayName(displayName);
  return typed ? {} : { firstName: next?.firstName, lastName: next?.lastName };
}

/** What the profile keeps for cropping again. It goes with the photo it belongs to. */
function originalPhoto(
  current: User,
  payload: Record<string, unknown>,
  photos?: ProfilePhotoStore
): Pick<User, "photoOriginalUrl" | "photoCrop"> {
  if (payload.useGravatar === true || payload.photoUrl === "") {
    return { photoOriginalUrl: undefined, photoCrop: undefined };
  }
  if (!optionalString(payload.photoUrl, "photoUrl")) {
    return { photoOriginalUrl: current.photoOriginalUrl, photoCrop: current.photoCrop };
  }

  const url = optionalString(payload.photoOriginalUrl, "photoOriginalUrl");
  const held = url === current.photoOriginalUrl || url === current.photoUrl;
  if (url && !held && photos && !photos.keyFor(url, current.userId)) {
    throw badRequest("VALIDATION_FAILED", "That picture isn't one you uploaded");
  }
  const crop = url ? optionalRecord(payload.photoCrop, "photoCrop") : undefined;
  const number = (key: string) => {
    const value = crop?.[key];
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw badRequest("VALIDATION_FAILED", "photoCrop is not a crop");
    }
    return value;
  };

  return {
    photoOriginalUrl: url,
    photoCrop: crop && {
      zoom: number("zoom"),
      turns: number("turns"),
      x: number("x"),
      y: number("y")
    }
  };
}

/** The whole pictures set aside, once `next` is what is shown. A crop is not kept. */
function photoHistory(current: User, next: Partial<User>): User["photoHistory"] {
  const replaced = current.photoOriginalUrl ?? current.photoUrl;
  const chosen = next.photoUrl ? (next.photoOriginalUrl ?? next.photoUrl) : undefined;
  const history = (current.photoHistory ?? []).map(
    (entry) => entry.photoOriginalUrl ?? entry.photoUrl
  );

  return dedupeStrings([...(replaced ? [replaced] : []), ...history])
    .filter((picture) => picture !== chosen)
    .map((photoUrl) => ({ photoUrl }));
}

/**
 * An organizer's change to someone's photo. A picture they replace or remove is set aside,
 * never erased. Only the whole picture is: a crop is just how it is shown while it is current.
 */
function organizerPhoto(
  current: User,
  payload: Record<string, unknown>,
  /** The other pictures held of them, any of which may be chosen again. */
  others: string[],
  photos?: ProfilePhotoStore
): Partial<User> {
  if (typeof payload.photoUrl !== "string" || payload.photoUrl === (current.photoUrl ?? "")) {
    return {};
  }

  const url = payload.photoUrl;
  const restored = others.includes(url);
  if (url && !restored && photos && !photos.keyFor(url, current.userId)) {
    throw badRequest("VALIDATION_FAILED", "That picture isn't one uploaded for them");
  }

  const next = {
    photoUrl: url || undefined,
    photoRemoved: !url,
    ...(restored
      ? { photoOriginalUrl: undefined, photoCrop: undefined }
      : originalPhoto(current, payload, photos))
  };

  return { ...next, photoHistory: photoHistory(current, next) };
}

/** Erases the files of `before` that `after` no longer has any use for, such as an old crop. */
async function discardUnusedPhotos(
  repository: AppRepository,
  photos: ProfilePhotoStore,
  before: User,
  after: User
): Promise<void> {
  const filesOf = (user: User) =>
    [user, ...(user.photoHistory ?? [])].flatMap((entry) => [
      entry.photoUrl,
      entry.photoOriginalUrl
    ]);
  const held = new Set(filesOf(after));
  for (const url of new Set(filesOf(before))) {
    if (url && !held.has(url)) {
      await discardPhoto(repository, photos, before.userId, url);
    }
  }
}

// Deletes a photo nobody's profile uses any more. Event headshots copied from it keep
// their own file. The profile is already saved, so a failure is only logged.
async function discardPhoto(
  repository: AppRepository,
  photos: ProfilePhotoStore,
  userId: string,
  url: string
): Promise<void> {
  const key = photos.keyFor(url, userId);
  if (!key) {
    return;
  }

  try {
    for (const presenter of await repository.listPresentationsForUser(userId)) {
      if (presenter.headshotUrl !== url) {
        continue;
      }

      const event = await repository.findEventById(presenter.eventId);
      const headshotUrl = await photos.copyToHeadshot(key, userId, presenter.eventId);
      await repository.savePresenterOnEvent({ ...presenter, headshotUrl }, event?.date);
    }

    await photos.erase(key);
  } catch (error) {
    console.error("Could not delete an old profile photo", error);
  }
}

function toDisplayNameFromEmail(email: string): string {
  const [local] = email.split("@");
  return local || email;
}

function dedupeRoles(roles: string[] | undefined): Role[] {
  const unique = Array.from(new Set(roles ?? []));
  return unique.map((role) => assertEnumValue(role, "eligibleRoles", allRoles));
}

function dedupeStrings(values: string[] | undefined): string[] {
  return Array.from(new Set(values ?? []));
}

function optionalNumber(value: unknown, field: string): number | undefined {
  if (value == null) {
    return undefined;
  }

  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw badRequest("VALIDATION_FAILED", `Field '${field}' must be a number`);
  }

  return value;
}

function currentUserCanSeeTask(
  context: AppRequestContext,
  eventId: string,
  task: TaskRecord
): boolean {
  if (isOrganizer(context)) {
    return true;
  }

  if (task.subjectUserId === context.actor.userId) {
    return true;
  }

  if (task.assigneeIds.includes(context.actor.userId)) {
    return true;
  }

  // Tasks scoped to a specific subject are only visible to that subject,
  // its assignees, and organizers - regardless of eligible roles.
  if (task.visibility === "subject_and_organizers") {
    return false;
  }

  const eventRolesForUser = context.grants
    .filter((grant) => isLiveGrant(grant))
    .filter((grant) => {
      if (grant.kind === "event" && grant.eventId === eventId) {
        return true;
      }

      return grant.kind === "standing" && grant.role === "volunteer";
    })
    .map((grant) => grant.role);

  return eventRolesForUser.some((role) => task.eligibleRoles.includes(role));
}

function canActOnTask(context: AppRequestContext, task: TaskRecord): boolean {
  if (isOrganizer(context)) {
    return true;
  }

  return (
    task.subjectUserId === context.actor.userId || task.assigneeIds.includes(context.actor.userId)
  );
}

async function buildAudit(
  repository: AppRepository,
  context: AppRequestContext,
  entityType: string,
  entityId: string,
  action: string,
  before: unknown,
  after: unknown
): Promise<void> {
  await repository.saveAudit({
    auditId: makeId("audit"),
    actorUserId: context.actor.userId,
    entityType,
    entityId,
    action,
    before,
    after,
    timestamp: nowIso(),
    requestContext: {
      requestId: context.requestId,
      ip: context.sourceIp,
      source: "app"
    }
  });
}

async function requireEvent(repository: AppRepository, eventId: string): Promise<EventRecord> {
  const event = await repository.findEventById(eventId);
  if (!event || event.archivedAt) {
    throw notFound("EVENT_NOT_FOUND", `Event '${eventId}' was not found`);
  }

  return event;
}

async function requireUser(repository: AppRepository, userId: string): Promise<User> {
  const user = await repository.findUserById(userId);
  if (!user) {
    throw notFound("USER_NOT_FOUND", `User '${userId}' was not found`);
  }

  return user;
}

async function requirePresenter(
  repository: AppRepository,
  eventId: string,
  userId: string
): Promise<PresenterOnEvent> {
  const presenter = await repository.findPresenterOnEvent(eventId, userId);
  if (!presenter) {
    throw notFound(
      "PRESENTER_NOT_FOUND",
      `Presenter '${userId}' is not attached to event '${eventId}'`
    );
  }

  return presenter;
}

async function requireTask(repository: AppRepository, taskId: string): Promise<TaskRecord> {
  const task = await repository.findTaskById(taskId);
  if (!task) {
    throw notFound("TASK_NOT_FOUND", `Task '${taskId}' was not found`);
  }

  return task;
}

async function ensurePresenterGrant(
  repository: AppRepository,
  context: AppRequestContext,
  eventId: string,
  userId: string
): Promise<void> {
  const grants = await repository.listGrantsForUser(userId);
  const grantId = grantIdFor({ kind: "event", eventId, role: "presenter" });
  if (grants.some((grant) => grant.grantId === grantId)) {
    return;
  }

  const grant: Grant = {
    grantId,
    userId,
    kind: "event",
    eventId,
    role: "presenter",
    grantedAt: nowIso(),
    grantedBy: context.actor.userId
  };

  await repository.saveGrant(grant);
  await buildAudit(repository, context, "Grant", grant.grantId, "create", undefined, grant);
}

const isAdminGrant = (grant: Grant) => grant.kind === "org" && grant.role === "admin";

/**
 * Call before taking away or limiting someone's admin access. Someone else has to hold it with
 * no end date, or the app could be left with nobody able to give it back.
 */
async function requireAnotherAdmin(repository: AppRepository, userId: string): Promise<void> {
  for (const grant of await repository.listAllGrants()) {
    if (isAdminGrant(grant) && !grant.expiresAt && grant.userId !== userId) {
      if ((await repository.findUserById(grant.userId))?.status === "active") {
        return;
      }
    }
  }
  throw conflict("LAST_ADMIN", "Make someone else an admin with no expiry date first");
}

async function ensurePresenterTasks(
  repository: AppRepository,
  context: AppRequestContext,
  event: EventRecord,
  presenter: PresenterOnEvent
): Promise<void> {
  const existingTasks = await repository.listTasksForEvent(event.eventId);

  for (const template of presenterTaskTemplates()) {
    const existing = existingTasks.find(
      (task) => task.subjectUserId === presenter.userId && task.templateId === template.templateId
    );

    if (existing) {
      continue;
    }

    const task: TaskRecord = {
      taskId: makeId("task"),
      eventId: event.eventId,
      title: template.title,
      description: template.description,
      templateId: template.templateId,
      actionType: template.actionType,
      generatorId: `generator:${template.templateId}`,
      assigneeIds: [presenter.userId],
      eligibleRoles: template.eligibleRoles,
      assignmentMode: template.assignmentMode,
      dueDate: computeTaskDueDate(event, template.dueOffsetDays),
      expiresAt: computeTaskExpiry(event),
      reminderPolicy: template.reminderPolicy,
      // Already done, where the rule is met: their profile bio is the one the event will use.
      ...(template.actionType && taskActions[template.actionType].isComplete({ presenter })
        ? {
            status: "completed" as const,
            completedAt: nowIso(),
            completedBy: presenter.userId
          }
        : { status: "open" as const }),
      subjectUserId: presenter.userId,
      visibility: "subject_and_organizers",
      nextReminderAt: computeInitialReminderAt(computeTaskDueDate(event, template.dueOffsetDays)),
      reminderStepIndex: 0,
      createdAt: nowIso(),
      createdBy: context.actor.userId,
      updatedAt: nowIso()
    };

    await repository.saveTask(task);
    await buildAudit(repository, context, "Task", task.taskId, "create", undefined, task);
  }
}

/**
 * Makes a confirmed presenter a user: role, tasks, account and invitation. Without an email
 * address there can be no account.
 *
 * Nothing is sent unless asked for. Someone with no account yet who isn't to be sent one is
 * left as they are, so that no job or later edit has anything to send them.
 */
async function onboardPresenter(input: {
  repository: AppRepository;
  identity?: IdentityService;
  notifications?: NotificationService;
  context: AppRequestContext;
  event: EventRecord;
  presenter: PresenterOnEvent;
  user: User;
  /** Whether an organizer asked for an invitation to be emailed. */
  sendInvitation: boolean;
  /** False when one invitation is already being sent for all of their events. */
  invite?: boolean;
  onedrive?: OneDriveService;
}): Promise<{
  user: User;
  presenter: PresenterOnEvent;
  invitationSent: boolean;
  deferred?: boolean;
}> {
  const { repository, identity, context, event, presenter } = input;
  const { userId, eventId } = presenter;

  // Correcting who was on a night that is over sends nothing and asks nothing of anyone.
  if (isPastEvent(event)) {
    return { user: input.user, presenter, invitationSent: false };
  }

  // They stay on the roster, but only an admin can give them access again.
  if (input.user.status === "deactivated") {
    return { user: input.user, presenter, invitationSent: false };
  }

  // The invitation task asks for whatever is missing.
  if (!input.user.email || (!input.sendInvitation && !(await hasAccount(identity, input.user)))) {
    return {
      user: input.user,
      presenter,
      invitationSent: false,
      deferred: Boolean(input.user.email)
    };
  }

  const user = await activateContact(repository, context, input.user);
  await ensurePresenterGrant(repository, context, eventId, userId);
  await ensurePresenterTasks(repository, context, event, presenter);
  await syncRsvpTasks(repository, context.actor.userId, event);
  const grants = await repository.listGrantsForUser(userId);
  const invited =
    input.sendInvitation && input.invite !== false
      ? await identity?.inviteUser(user, grants)
      : undefined;
  if (!invited) {
    await identity?.syncUser(user, grants);
  }
  const onboarded = invited?.invitationSent ? await markInvited(repository, user) : user;
  if (input.onedrive?.isConfigured()) {
    const presentationId = presentationIdFor(presenter);
    if (!(await loadPresentation(repository, eventId, presentationId)).template) {
      // Confirming them matters more. An organizer can create it from the roster.
      await createTemplate({
        repository,
        onedrive: input.onedrive,
        event,
        presentationId,
        user: onboarded
      }).catch((error) => console.warn("Template not created", error));
    }
  }
  const notified = await notifyPresenterTemplateIfReady({
    repository,
    notifications: input.notifications,
    context,
    event,
    presenter,
    user: onboarded
  });

  return { user: onboarded, presenter: notified, invitationSent: invited?.invitationSent ?? false };
}

/** Whether someone has been sent a way in, or has one already. */
async function hasAccount(identity: IdentityService | undefined, user: User): Promise<boolean> {
  if (user.authSubject || user.invitedAt) {
    return true;
  }
  return Boolean(user.email && (await identity?.getAccount(user, []))?.accountExists);
}

/**
 * Onboards someone for every night still ahead that they are confirmed for, sending at most
 * one invitation.
 */
async function onboardUpcoming(input: {
  repository: AppRepository;
  identity?: IdentityService;
  notifications?: NotificationService;
  context: AppRequestContext;
  user: User;
  sendInvitation: boolean;
  /** False when the invitation is sent separately. */
  invite?: boolean;
  onedrive?: OneDriveService;
  /** One saved a moment ago, which the list of their presentations may not show yet. */
  justAdded?: PresenterOnEvent;
}): Promise<User> {
  let user = input.user;
  let invite = input.invite ?? true;
  const listed = await input.repository.listPresentationsForUser(user.userId);
  const presentations = input.justAdded
    ? [...listed.filter((entry) => entry.eventId !== input.justAdded!.eventId), input.justAdded]
    : listed;
  for (const presenter of presentations) {
    const event = await input.repository.findEventById(presenter.eventId);
    // Someone who presented before is not invited to a night that is over.
    if (
      presenter.pipelineStatus !== "confirmed" ||
      !event ||
      event.status === "cancelled" ||
      isPastEvent(event)
    ) {
      continue;
    }

    ({ user } = await onboardPresenter({ ...input, event, presenter, user, invite }));
    invite = false;
  }
  return user;
}

function requireNoAction(task: TaskRecord): void {
  const type = actionTypeOf(task);
  if (type && !taskActions[type].tickable) {
    throw badRequest("TASK_NEEDS_ACTION", "This task is completed by doing what it asks");
  }
}

export function createAppService(
  repository: AppRepository,
  notifications?: NotificationService,
  identity?: IdentityService,
  mailchimp?: MailchimpService,
  onedrive?: OneDriveService,
  emailSender?: EmailSender,
  closeConnections?: CloseUserConnections,
  photos?: ProfilePhotoStore,
  publishRedirects?: PublishRedirects
): AppService {
  const syncInvite = (
    context: AppRequestContext,
    userId: string,
    change: { presenter?: PresenterOnEvent; confirmedNow?: boolean } = {}
  ) =>
    syncInvitationTask({
      repository,
      notifications,
      actorUserId: context.actor.userId,
      userId,
      ...change
    });
  const syncEventInvites = (context: AppRequestContext, eventId: string) =>
    syncEventInvitationTasks({
      repository,
      notifications,
      actorUserId: context.actor.userId,
      eventId
    });

  return {
    async getMe(context) {
      return {
        ok: true,
        user: context.actor,
        grants: context.grants,
        hasPresented: await hasPresented(repository, context.actor.userId)
      };
    },

    async patchMe(context, body) {
      const current = context.actor;
      const payload = optionalRecord(body, "body") ?? {};
      // The email address is the sign-in name, so it only changes through syncMyEmail.
      const email = optionalString(payload.email, "email");
      if (email && email.toLowerCase() !== current.email?.toLowerCase()) {
        throw badRequest("VALIDATION_FAILED", "Email changes must be verified");
      }

      // An empty string removes the photo; leaving it out keeps it.
      const photoUrl = optionalString(payload.photoUrl, "photoUrl");
      const removingPhoto = payload.photoUrl === "";
      const useGravatar = payload.useGravatar === true;

      const updated: User = {
        ...current,
        displayName: await changedDisplayName(repository, current, payload.displayName),
        firstName: namePart(current.firstName, payload.firstName, "firstName"),
        lastName: namePart(current.lastName, payload.lastName, "lastName"),
        pronouns: profileText(current.pronouns, payload.pronouns, "pronouns"),
        socialLinks: sanitizeSocialLinks(payload.socialLinks) ?? current.socialLinks,
        dietaryRestrictions: dietaryUpdate(current, payload.dietaryRestrictions),
        photoUrl: removingPhoto || useGravatar ? undefined : (photoUrl ?? current.photoUrl),
        photoRemoved: removingPhoto || (photoUrl || useGravatar ? false : current.photoRemoved),
        ...originalPhoto(current, payload, photos),
        ...phoneUpdate(current, payload.phone),
        bio: sanitizeBio(profileText(current.bio, payload.bio, "bio"), current.bio),
        notificationPreferences:
          (optionalRecord(
            payload.notificationPreferences,
            "notificationPreferences"
          ) as User["notificationPreferences"]) ?? current.notificationPreferences,
        appearance: appearanceUpdate(current, payload.appearance),
        mailingListPreferences: await updateMailingLists({
          mailchimp,
          user: current,
          hasPresented: await hasPresented(repository, current.userId),
          value: payload.mailingListPreferences
        }),
        updatedAt: nowIso()
      };
      if (updated.photoUrl !== current.photoUrl) {
        updated.photoHistory = photoHistory(current, updated);
      }

      await repository.saveUser(updated);
      await buildAudit(repository, context, "User", updated.userId, "update", current, updated);
      // Before the old photo is discarded, so that the events using it get their own copy.
      await followProfile({
        repository,
        notifications,
        context,
        before: current,
        after: updated
      });
      if (payload.mailingListPreferences) {
        await completeMailingListTasks(repository, context, updated);
      }
      if (photos) {
        await discardUnusedPhotos(repository, photos, current, updated);
      }

      return {
        ok: true,
        user: updated,
        grants: context.grants
      };
    },

    async checkMyEmail(context, body) {
      const email = requireEmail(optionalRecord(body, "body")?.email);
      await assertEmailFree(repository, email, context.actor.userId);
      return { ok: true };
    },

    // Takes the address from the token, never from the client.
    async syncMyEmail(context) {
      const current = context.actor;
      const email = context.verifiedEmail;
      if (!email) {
        throw badRequest("VALIDATION_FAILED", "The new email address is not verified yet");
      }

      if (email !== current.email) {
        await assertEmailFree(repository, email, current.userId);
        const updated: User = { ...current, email, updatedAt: nowIso() };
        await repository.saveUser(updated);
        await buildAudit(repository, context, "User", updated.userId, "update", current, updated);
      }

      return { ok: true };
    },

    async listUsers(context, query) {
      requireOrganizer(context);
      const includeArchived = query.includeArchived === "true";
      const search = query.search?.trim().toLowerCase();
      let users = await repository.listUsers();

      if (!includeArchived) {
        users = users.filter((user) => !user.archivedAt);
      }

      if (search) {
        users = users.filter((user) => {
          return (
            user.displayName.toLowerCase().includes(search) ||
            user.email?.toLowerCase().includes(search) ||
            false
          );
        });
      }

      const organizers = organizerIds(await repository.listAllGrants());

      return {
        ok: true,
        users,
        organizerIds: users
          .filter((user) => user.status === "active" && organizers.has(user.userId))
          .map((user) => user.userId)
      };
    },

    async createUser(context, body) {
      requireOrganizer(context);
      const payload = optionalRecord(body, "body") ?? {};
      const email = optionalString(payload.email, "email");
      if (email) {
        const existing = await repository.findUserByEmail(email);
        if (existing?.status === "contact") {
          return { ok: true, user: await activateContact(repository, context, existing) };
        }
        if (existing) {
          throw conflict("USER_ALREADY_EXISTS", `A user already exists for email '${email}'`);
        }
      }

      const now = nowIso();
      const requested = optionalString(payload.displayName, "displayName");
      const user: User = {
        userId: makeId("user"),
        displayName: await displayNameForNewUser(
          repository,
          requested,
          email ? toDisplayNameFromEmail(email) : "Unnamed User"
        ),
        ...splitDisplayName(requested ?? ""),
        pronouns: optionalString(payload.pronouns, "pronouns"),
        photoUrl: optionalString(payload.photoUrl, "photoUrl"),
        email,
        phone: optionalPhone(payload.phone),
        bio: sanitizeBio(optionalString(payload.bio, "bio")),
        notificationPreferences: optionalRecord(
          payload.notificationPreferences,
          "notificationPreferences"
        ) as User["notificationPreferences"],
        status: "active",
        createdAt: now,
        createdBy: context.actor.userId,
        updatedAt: now
      };

      await repository.saveUser(user);
      await buildAudit(repository, context, "User", user.userId, "create", undefined, user);
      return { ok: true, user };
    },

    async inviteUser(context, userId) {
      requireOrganizer(context);
      if (!identity) {
        throw new Error("Identity service is required for invitations");
      }

      let user = await requireUser(repository, userId);
      if (!user.email) {
        throw badRequest("VALIDATION_FAILED", "Invited users must have an email address");
      }
      await requireMayManage(repository, context, userId);
      requireNotDeactivated(user);
      user = await activateContact(repository, context, user);
      // Anything left undone by confirming them without an invitation is done first.
      user = await onboardUpcoming({
        repository,
        identity,
        notifications,
        context,
        user,
        sendInvitation: true,
        invite: false,
        onedrive
      });

      const grants = await repository.listGrantsForUser(user.userId);
      const result = await identity.inviteUser(user, grants);
      if (result.invitationSent) {
        user = await markInvited(repository, user);
      }
      await syncInvite(context, userId);

      await buildAudit(repository, context, "User", user.userId, "invite", user, {
        invitationSent: result.invitationSent,
        groups: result.groups,
        email: user.email
      });

      return {
        ok: true,
        user,
        invitationSent: result.invitationSent,
        groups: result.groups
      };
    },

    async getUserAccount(context, userId) {
      requireOrganizer(context);
      if (!identity) {
        throw new Error("Identity service is required for account lookup");
      }

      const user = await requireUser(repository, userId);
      const grants = await repository.listGrantsForUser(user.userId);
      const result = await identity.getAccount(user, grants);

      return {
        ok: true,
        user,
        accountExists: result.accountExists,
        enabled: result.enabled,
        userStatus: result.userStatus,
        groups: result.groups
      };
    },

    async resetUserPassword(context, userId) {
      requireOrganizer(context);
      if (!identity) {
        throw new Error("Identity service is required for password reset");
      }

      const user = await requireUser(repository, userId);
      if (!user.email) {
        throw badRequest("VALIDATION_FAILED", "Password reset requires a user email address");
      }

      await requireMayManage(repository, context, userId);
      requireNotDeactivated(user);

      const grants = await repository.listGrantsForUser(user.userId);
      const result = await identity.resetPassword(user, grants);

      await buildAudit(repository, context, "User", user.userId, "reset-password", user, {
        passwordResetSent: result.passwordResetSent,
        accountExists: result.accountExists,
        userStatus: result.userStatus,
        groups: result.groups,
        email: user.email
      });

      return {
        ok: true,
        user,
        passwordResetSent: result.passwordResetSent,
        accountExists: result.accountExists,
        enabled: result.enabled,
        userStatus: result.userStatus,
        groups: result.groups
      };
    },

    async getUser(context, userId) {
      requireOwnerOrOrganizer(context, userId);
      const user = await requireUser(repository, userId);
      const grants = await repository.listGrantsForUser(userId);
      const records = await repository.listPresentationsForUser(userId);
      const events = await repository.listEvents();
      const history = historyOf(
        userId,
        records,
        new Map(events.map((event) => [event.eventId, event]))
      );
      // Which events someone was considered for is for organizers only.
      return {
        ok: true,
        user,
        grants,
        photos: otherPhotos(user, records),
        history: hasOrgRole(context, ["organizer", "admin"]) ? history : []
      };
    },

    async deleteUser(context, userId) {
      requireAdmin(context);
      const user = await requireUser(repository, userId);
      if (userId === context.actor.userId) {
        throw conflict("OWN_ACCOUNT", "You can't delete yourself");
      }
      if (isOrganizerOrAdmin(await repository.listGrantsForUser(userId))) {
        throw conflict("USER_IS_ORGANIZER", "Revoke their organizer access first");
      }
      if (await hasPresented(repository, userId)) {
        throw conflict("USER_HAS_PRESENTED", "Someone who has presented can't be deleted");
      }
      const records = await repository.listPresentationsForUser(userId);
      for (const record of records) {
        const event = await repository.findEventById(record.eventId);
        if (record.pipelineStatus === "confirmed" && event && !isPastEvent(event)) {
          throw conflict("USER_CONFIRMED", `Remove them from ${event.name} first`);
        }
      }
      if ((await repository.listExpenses()).some((expense) => expense.paidByUserId === userId)) {
        throw conflict(
          "USER_HAS_EXPENSES",
          "They are named on an expense, so archive them instead"
        );
      }

      // First, so that a failure leaves the record to try again with.
      await identity?.deleteAccount(user);
      for (const proposal of await repository.listProposals()) {
        if (proposal.userId === userId) {
          // The task first, since the proposal is what leads back to it.
          await repository.deleteTask(proposal.taskId, GENERAL_EVENT_ID);
          await repository.deleteProposal(proposal.proposalId);
        }
      }
      for (const record of records) {
        const { eventId } = record;
        const presentationId = presentationIdFor(record);
        const shared = (await repository.listPresentersForEvent(eventId)).some(
          (other) => other.userId !== userId && presentationIdFor(other) === presentationId
        );
        if (!shared) {
          for (const material of await repository.listPresentationMaterials(
            eventId,
            presentationId
          )) {
            await repository.deletePresentationMaterial(material);
          }
          await repository.deletePresentation(eventId, presentationId);
        }
        for (const task of await repository.listTasksForEvent(eventId)) {
          if (
            task.subjectUserId === userId ||
            task.generatorId === `${inviteTemplateId}:${userId}`
          ) {
            await repository.deleteTask(task.taskId, eventId);
          } else if (task.assigneeIds.includes(userId)) {
            const assigneeIds = task.assigneeIds.filter((id) => id !== userId);
            await repository.saveTask({ ...task, assigneeIds });
          }
        }
      }
      await repository.deleteUser(userId);
      await buildAudit(repository, context, "User", userId, "delete", user, undefined);
      if (photos) {
        const pictures = [user, ...(user.photoHistory ?? [])];
        for (const url of new Set(pictures.flatMap((p) => [p.photoUrl, p.photoOriginalUrl]))) {
          const key = url && photos.keyFor(url, userId);
          if (key) {
            await photos
              .erase(key)
              .catch((error) => console.error("Could not delete a photo", error));
          }
        }
      }
      return { ok: true };
    },

    async requirePhotoUploadFor(context, userId) {
      requireOrganizer(context);
      await requireUser(repository, userId);
    },

    async requirePhotoEditor(context, userId) {
      requireOwnerOrOrganizer(context, userId);
      await requireUser(repository, userId);
      await requireMayManage(repository, context, userId);
    },

    async patchUser(context, userId, body) {
      requireOwnerOrOrganizer(context, userId);
      const current = await requireUser(repository, userId);
      await requireMayManage(repository, context, userId);
      const payload = optionalRecord(body, "body") ?? {};

      const email = optionalString(payload.email, "email");
      const nextEmail =
        email && email.toLowerCase() !== current.email?.toLowerCase()
          ? requireEmail(email)
          : current.email;
      const emailChanged = nextEmail !== current.email;
      let signInUpdated = false;
      if (emailChanged) {
        // Your own address goes through the verified flow on Profile, admins included.
        if (context.actor.userId === userId) {
          throw forbidden("EMAIL_LOCKED", "Change your own email address from your Profile");
        }
        // Someone with no address yet has none to protect.
        // Passwordless accounts count as confirmed from the start, so ask whether they signed in.
        if (current.email && current.authSubject && !hasOrgRole(context, ["admin"])) {
          throw forbidden(
            "EMAIL_LOCKED",
            "Only an administrator can change the email of an active account"
          );
        }
        await assertEmailFree(repository, nextEmail!, userId);
        signInUpdated = (await identity?.changeEmail(current, nextEmail!)) ?? false;
      }

      const displayName = await changedDisplayName(repository, current, payload.displayName);
      const others =
        typeof payload.photoUrl === "string"
          ? otherPhotos(current, await repository.listPresentationsForUser(userId))
          : [];
      const updated: User = {
        ...current,
        displayName,
        ...followingNames(current, displayName),
        pronouns: profileText(current.pronouns, payload.pronouns, "pronouns"),
        ...organizerPhoto(current, payload, others, photos),
        email: nextEmail,
        ...phoneUpdate(current, payload.phone),
        bio: sanitizeBio(profileText(current.bio, payload.bio, "bio"), current.bio),
        notificationPreferences:
          (optionalRecord(
            payload.notificationPreferences,
            "notificationPreferences"
          ) as User["notificationPreferences"]) ?? current.notificationPreferences,
        sessionsRevokedAt: signInUpdated ? nowIso() : current.sessionsRevokedAt,
        updatedAt: nowIso()
      };

      await repository.saveUser(updated);
      await buildAudit(repository, context, "User", updated.userId, "update", current, updated);
      await followProfile({
        repository,
        notifications,
        context,
        before: current,
        after: updated
      });
      if (photos) {
        await discardUnusedPhotos(repository, photos, current, updated);
      }
      if (signInUpdated) {
        await closeConnections?.(userId);
      }

      // A first address settles what was waiting for one, and invites them only if asked.
      if (!current.email && updated.email) {
        await onboardUpcoming({
          sendInvitation: payload.sendInvitation === true,
          repository,
          identity,
          notifications,
          context,
          user: updated,
          onedrive
        });
      }
      // Their address and name are in the wording of their invitation task.
      if (current.email !== updated.email || current.displayName !== updated.displayName) {
        await syncInvite(context, userId);
      }
      if (!current.email && updated.email) {
        return { ok: true, user: await requireUser(repository, userId) };
      }

      if (!emailChanged) {
        return { ok: true, user: updated };
      }

      // Tells the old mailbox, in case the change wasn't theirs. The new address is left out.
      const outcome =
        signInUpdated && current.email
          ? await emailSender?.send({
              toAddress: current.email,
              subject: "PK GO: your sign-in email was changed",
              bodyText:
                "An organizer or administrator changed the email address used to sign in to your PK GO account. If you didn't expect this, contact an organizer."
            })
          : undefined;

      return {
        ok: true,
        user: updated,
        signInUpdated,
        previousAddressNotified: outcome?.ok ?? false
      };
    },

    async issueGrant(context, userId, body) {
      requireOrganizer(context);
      const grantee = await requireUser(repository, userId);
      const payload = optionalRecord(body, "body") ?? {};
      const kind = assertEnumValue(payload.kind, "kind", grantKinds);
      const role = assertEnumValue(payload.role, "role", allRoles);
      const eventId = optionalString(payload.eventId, "eventId");
      const expiresAt = optionalString(payload.expiresAt, "expiresAt");

      if (kind === "org" && !["admin", "organizer"].includes(role)) {
        throw badRequest("VALIDATION_FAILED", "Org grants must use admin or organizer roles");
      }

      if (kind === "event" && !eventRoles.includes(role as EventRole)) {
        throw badRequest(
          "VALIDATION_FAILED",
          "Event grants must use presenter, emcee, or volunteer roles"
        );
      }

      if (kind === "standing" && role !== "volunteer") {
        throw badRequest("VALIDATION_FAILED", "Standing grants currently support volunteer only");
      }

      if (kind === "event" && !eventId) {
        throw badRequest("VALIDATION_FAILED", "Field 'eventId' is required for event grants");
      }

      await requireMayManage(repository, context, userId);
      if (kind === "org") {
        requireAdmin(context);
      }

      const grant: Grant = {
        grantId: grantIdFor({ kind, role, eventId }),
        userId,
        kind,
        role,
        eventId,
        expiresAt,
        grantedAt: nowIso(),
        grantedBy: context.actor.userId
      };

      if (grantee.status === "contact") {
        throw conflict("USER_IS_CONTACT", "Invite them to PK GO first");
      }
      if (isAdminGrant(grant) && expiresAt) {
        await requireAnotherAdmin(repository, userId);
      }
      await repository.saveGrant(grant);
      await buildAudit(repository, context, "Grant", grant.grantId, "create", undefined, grant);
      // Reissued already expired, it takes the role away.
      if (kind === "org" && !isOrganizerOrAdmin(await repository.listGrantsForUser(userId))) {
        await releaseOrganizerTasks(repository, context, userId);
      }
      if (identity) {
        const user = await requireUser(repository, userId);
        const grants = await repository.listGrantsForUser(userId);
        await identity.syncUser(user, grants);
      }
      return { ok: true, grant };
    },

    async revokeGrant(context, userId, grantId) {
      requireOrganizer(context);
      const grants = await repository.listGrantsForUser(userId);
      const grant = grants.find((entry) => entry.grantId === grantId);
      if (!grant) {
        throw notFound("GRANT_NOT_FOUND", `Grant '${grantId}' was not found`);
      }

      await requireMayManage(repository, context, userId);
      if (grant.kind === "org") {
        requireAdmin(context);
      }
      if (isAdminGrant(grant)) {
        await requireAnotherAdmin(repository, userId);
      }

      // Before the grant goes, so that a failure part way can be tried again.
      if (
        grant.kind === "org" &&
        !isOrganizerOrAdmin(grants.filter((entry) => entry.grantId !== grantId))
      ) {
        await releaseOrganizerTasks(repository, context, userId);
      }
      await repository.deleteGrant(userId, grantId);
      await buildAudit(repository, context, "Grant", grant.grantId, "delete", grant, undefined);
      if (identity) {
        const user = await requireUser(repository, userId);
        const grants = await repository.listGrantsForUser(userId);
        await identity.syncUser(user, grants);
      }
      return { ok: true };
    },

    async getUserHandover(context, userId) {
      requireAdmin(context);
      await requireUser(repository, userId);
      return { ok: true, taskCount: await countTasksToHandOver(repository, userId) };
    },

    async deactivateUser(context, userId, body) {
      requireAdmin(context);
      const current = await requireUser(repository, userId);
      if (current.status !== "active") {
        throw conflict("USER_NOT_ACTIVE", "Only an active user can be deactivated");
      }
      if (context.actor.userId === userId) {
        throw conflict("CANNOT_DEACTIVATE_SELF", "You cannot deactivate your own account");
      }
      if ((await repository.listGrantsForUser(userId)).some(isAdminGrant)) {
        await requireAnotherAdmin(repository, userId);
      }

      // Whoever is asking takes their tasks over, unless they say otherwise.
      const handoverTo =
        optionalString(optionalRecord(body, "body")?.handoverTo, "handoverTo") ??
        context.actor.userId;
      if (handoverTo !== "claimable" && handoverTo !== context.actor.userId) {
        const organizers = organizerIds(await repository.listAllGrants());
        const heir = await repository.findUserById(handoverTo);
        if (handoverTo === userId || heir?.status !== "active" || !organizers.has(handoverTo)) {
          throw badRequest("VALIDATION_FAILED", "Tasks can only be handed to an active organizer");
        }
      }

      // The account first, so that a failure there leaves the user as they were.
      if (identity && current.email) {
        await identity.disableAccount(current, await repository.listGrantsForUser(userId));
      }
      // Before the record changes, so that a failure part way can be tried again.
      await handOverTasks({ repository, notifications, context, userId, handoverTo });
      const updated: User = {
        ...current,
        status: "deactivated",
        sessionsRevokedAt: nowIso(),
        updatedAt: nowIso()
      };
      await repository.saveUser(updated);
      await closeConnections?.(userId);
      await buildAudit(repository, context, "User", userId, "deactivate", current, updated);
      await syncInvite(context, userId);
      return { ok: true, user: updated };
    },

    async reactivateUser(context, userId) {
      requireAdmin(context);
      const current = await requireUser(repository, userId);
      if (current.status !== "deactivated") {
        throw conflict("USER_NOT_DEACTIVATED", "Only a deactivated user can be reactivated");
      }

      if (identity && current.email) {
        await identity.enableAccount(current, await repository.listGrantsForUser(userId));
      }
      const updated: User = {
        ...current,
        status: "active",
        archivedAt: undefined,
        updatedAt: nowIso()
      };
      await repository.saveUser(updated);
      await buildAudit(repository, context, "User", userId, "reactivate", current, updated);
      await restoreOwnTasks(repository, context, userId);
      await syncInvite(context, userId);
      return { ok: true, user: updated };
    },

    async archiveUser(context, userId) {
      requireOrganizer(context);
      const current = await requireUser(repository, userId);
      await requireMayManage(repository, context, userId);
      if (current.status === "active") {
        throw conflict("USER_ACTIVE", "An active user cannot be archived; deactivate them first");
      }
      if (await hasPresented(repository, userId)) {
        throw conflict("USER_HAS_PRESENTED", "Someone who has presented can't be archived");
      }
      const user = await setArchived(repository, context, current, true);
      await syncInvite(context, userId);
      return { ok: true, user };
    },

    async unarchiveUser(context, userId) {
      requireOrganizer(context);
      const current = await requireUser(repository, userId);
      await requireMayManage(repository, context, userId);
      const user = await setArchived(repository, context, current, false);
      await syncInvite(context, userId);
      return { ok: true, user };
    },

    async listUserComments(context, userId) {
      requireOrganizer(context);
      await requireUser(repository, userId);
      const comments = await repository.listComments(userPk(userId));
      return { ok: true, comments };
    },

    async addUserComment(context, userId, body) {
      requireOrganizer(context);
      await requireUser(repository, userId);
      const payload = optionalRecord(body, "body") ?? {};
      const comment: CommentRecord = {
        commentId: makeId("comment"),
        targetEntityType: "User",
        targetEntityId: userId,
        authorUserId: context.actor.userId,
        body: requireString(payload.body, "body"),
        visibility: assertEnumValue(
          payload.visibility ?? "organizer_only",
          "visibility",
          commentVisibilities
        ),
        createdAt: nowIso()
      };

      await repository.saveComment(userPk(userId), comment);
      await buildAudit(
        repository,
        context,
        "Comment",
        comment.commentId,
        "create",
        undefined,
        comment
      );
      return { ok: true, comment };
    },

    async listVenues(context) {
      const venues = await repository.listVenues();
      // Anyone signed in may see where a venue is; the notes on it are for organizers.
      return {
        ok: true,
        venues: isOrganizer(context)
          ? venues
          : venues.map((venue) => ({ ...venue, notes: undefined }))
      };
    },

    async createVenue(context, body) {
      requireOrganizer(context);
      const payload = optionalRecord(body, "body") ?? {};
      const name = requireString(payload.name, "name");
      await requireVenueNameFree(repository, name);
      const now = nowIso();
      const venue: VenueRecord = {
        venueId: makeId("venue"),
        name,
        address: optionalString(payload.address, "address"),
        websiteUrl: optionalWebUrl(payload.websiteUrl, "websiteUrl"),
        notes: optionalString(payload.notes, "notes"),
        createdAt: now,
        createdBy: context.actor.userId,
        updatedAt: now
      };

      await repository.saveVenue(venue);
      await buildAudit(repository, context, "Venue", venue.venueId, "create", undefined, venue);
      return { ok: true, venue };
    },

    async patchVenue(context, venueId, body) {
      requireOrganizer(context);
      const current = await repository.findVenueById(venueId);
      if (!current) {
        throw notFound("VENUE_NOT_FOUND", `Venue '${venueId}' was not found`);
      }

      const payload = optionalRecord(body, "body") ?? {};
      const name = optionalString(payload.name, "name") ?? current.name;
      await requireVenueNameFree(repository, name, venueId);
      const updated: VenueRecord = {
        ...current,
        name,
        address:
          payload.address === undefined
            ? current.address
            : optionalString(payload.address, "address"),
        websiteUrl:
          payload.websiteUrl === undefined
            ? current.websiteUrl
            : optionalWebUrl(payload.websiteUrl, "websiteUrl"),
        notes: payload.notes === undefined ? current.notes : optionalString(payload.notes, "notes"),
        updatedAt: nowIso()
      };

      await repository.saveVenue(updated);
      await buildAudit(repository, context, "Venue", venueId, "update", current, updated);
      if (updated.name !== current.name) {
        await renameVenueOnEvents(repository, context, current.name, updated.name);
      }
      return { ok: true, venue: updated };
    },

    async deleteVenue(context, venueId) {
      requireOrganizer(context);
      const current = await repository.findVenueById(venueId);
      if (!current) {
        throw notFound("VENUE_NOT_FOUND", `Venue '${venueId}' was not found`);
      }

      await repository.deleteVenue(venueId);
      await buildAudit(repository, context, "Venue", venueId, "delete", current, undefined);
      return { ok: true };
    },

    async listContacts(context) {
      requireOrganizer(context);
      const [records, users, events] = await Promise.all([
        repository.listAllPresenters(),
        repository.listUsers(),
        repository.listEvents()
      ]);
      const eventsById = new Map(events.map((event) => [event.eventId, event]));
      const contacts = users
        .map(
          (user): ContactEntry => ({
            userId: user.userId,
            name: user.displayName,
            firstName: user.firstName,
            lastName: user.lastName,
            appearance: user.appearance,
            photoUrl: user.photoUrl,
            photoRemoved: user.photoRemoved,
            email: user.email,
            phone: user.phone,
            status: user.status,
            archivedAt: user.archivedAt,
            history: historyOf(user.userId, records, eventsById)
          })
        )
        .sort((left, right) => left.name.localeCompare(right.name));

      return { ok: true, contacts };
    },

    async listEvents(context, query) {
      requireOrganizer(context);
      const includeArchived = query.includeArchived === "true";
      const status = query.status;
      let events = await repository.listEvents();

      if (!includeArchived) {
        events = events.filter((event) => !event.archivedAt);
      }

      if (status) {
        events = events.filter((event) => event.status === status);
      }

      return { ok: true, events };
    },

    async createEvent(context, body) {
      requireOrganizer(context);
      const payload = optionalRecord(body, "body") ?? {};
      const slug = requireString(payload.slug, "slug");
      if (await repository.findEventBySlug(slug)) {
        throw conflict("EVENT_SLUG_EXISTS", `Event slug '${slug}' already exists`);
      }

      const volumeNumberValue = payload.volumeNumber;
      const volumeNumber = typeof volumeNumberValue === "number" ? volumeNumberValue : undefined;
      const isVolume = optionalBoolean(payload.isVolume, "isVolume") ?? volumeNumber !== undefined;
      const date = requireString(payload.date, "date");
      const name =
        optionalString(payload.name, "name") ??
        (isVolume && volumeNumber
          ? `PechaKucha Night Vol. ${volumeNumber}`
          : `PechaKucha Night ${slug}`);

      const now = nowIso();
      const event: EventRecord = {
        eventId: await availableEventId(slug, (eventId) => repository.findEventById(eventId)),
        slug,
        name,
        isVolume,
        volumeNumber,
        date,
        venueName: optionalString(payload.venueName, "venueName") ?? "TBD",
        doorsTime: optionalString(payload.doorsTime, "doorsTime") ?? "18:00",
        eventStartTime: optionalString(payload.eventStartTime, "eventStartTime") ?? "19:30",
        eventEndTime: optionalString(payload.eventEndTime, "eventEndTime") ?? "21:30",
        foodTruckInfo: optionalString(payload.foodTruckInfo, "foodTruckInfo"),
        accessibilityNotesOverride: optionalString(
          payload.accessibilityNotesOverride,
          "accessibilityNotesOverride"
        ),
        universeEventId: optionalString(payload.universeEventId, "universeEventId"),
        facebookEventId: optionalString(payload.facebookEventId, "facebookEventId"),
        mailchimpCampaignId: optionalString(payload.mailchimpCampaignId, "mailchimpCampaignId"),
        posterAssetIds: optionalArrayOfStrings(payload.posterAssetIds, "posterAssetIds"),
        collaborators: parseCollaborators(payload.collaborators),
        publicDescription: description(payload.publicDescription),
        posterImageUrl: optionalString(payload.posterImageUrl, "posterImageUrl"),
        ticketUrl: optionalString(payload.ticketUrl, "ticketUrl"),
        programPublishedAt: optionalString(payload.programPublishedAt, "programPublishedAt"),
        status: assertEnumValue(payload.status ?? "draft", "status", eventStatuses),
        createdAt: now,
        createdBy: context.actor.userId,
        updatedAt: now
      };

      await repository.saveEvent(event, { create: true });
      await buildAudit(repository, context, "Event", event.eventId, "create", undefined, event);
      await ensureMainSession(repository, context.actor.userId, event);

      const createdTasks: TaskRecord[] = [];
      for (const template of eventTaskTemplates()) {
        const task: TaskRecord = {
          taskId: makeId("task"),
          eventId: event.eventId,
          title: template.title,
          description: template.description,
          templateId: template.templateId,
          actionType: template.actionType,
          assigneeIds: [],
          eligibleRoles: template.eligibleRoles,
          assignmentMode: template.assignmentMode,
          dueDate: computeTaskDueDate(event, template.dueOffsetDays),
          expiresAt: computeTaskExpiry(event),
          reminderPolicy: template.reminderPolicy,
          status: "open",
          visibility: "eligible_and_organizers",
          nextReminderAt: computeInitialReminderAt(
            computeTaskDueDate(event, template.dueOffsetDays)
          ),
          reminderStepIndex: 0,
          createdAt: nowIso(),
          createdBy: context.actor.userId,
          updatedAt: nowIso()
        };

        await repository.saveTask(task);
        await buildAudit(repository, context, "Task", task.taskId, "create", undefined, task);
        createdTasks.push(task);
      }

      return { ok: true, event, createdTasks };
    },

    async getEvent(context, eventId) {
      const event = await requireEvent(repository, eventId);
      requireEventAccess(context, eventId, ["presenter", "emcee", "volunteer"]);
      return { ok: true, event };
    },

    async patchEvent(context, eventId, body) {
      requireOrganizer(context);
      const current = await requireEvent(repository, eventId);
      const payload = optionalRecord(body, "body") ?? {};
      const posters = payload.posters === undefined ? undefined : parsePosters(payload.posters);
      const slug = optionalString(payload.slug, "slug") ?? current.slug;
      const slugOwner = slug === current.slug ? undefined : await repository.findEventBySlug(slug);
      if (slugOwner && slugOwner.eventId !== eventId) {
        throw conflict("EVENT_SLUG_EXISTS", `Event slug '${slug}' already exists`);
      }
      // Absent keeps a value; blank or null clears it.
      const clearable = (field: "foodTruckInfo" | "accessibilityNotesOverride" | "ticketUrl") =>
        payload[field] === undefined ? current[field] : optionalString(payload[field], field);
      const updated: EventRecord = {
        ...current,
        slug,
        name: optionalString(payload.name, "name") ?? current.name,
        isVolume: optionalBoolean(payload.isVolume, "isVolume") ?? current.isVolume,
        volumeNumber:
          payload.volumeNumber === null
            ? undefined
            : typeof payload.volumeNumber === "number"
              ? payload.volumeNumber
              : current.volumeNumber,
        date: optionalString(payload.date, "date") ?? current.date,
        venueName: optionalString(payload.venueName, "venueName") ?? current.venueName,
        doorsTime: optionalString(payload.doorsTime, "doorsTime") ?? current.doorsTime,
        eventStartTime:
          optionalString(payload.eventStartTime, "eventStartTime") ?? current.eventStartTime,
        eventEndTime: optionalString(payload.eventEndTime, "eventEndTime") ?? current.eventEndTime,
        foodTruckInfo: clearable("foodTruckInfo"),
        accessibilityNotesOverride: clearable("accessibilityNotesOverride"),
        universeEventId:
          optionalString(payload.universeEventId, "universeEventId") ?? current.universeEventId,
        facebookEventId:
          optionalString(payload.facebookEventId, "facebookEventId") ?? current.facebookEventId,
        mailchimpCampaignId:
          optionalString(payload.mailchimpCampaignId, "mailchimpCampaignId") ??
          current.mailchimpCampaignId,
        posters: posters ?? current.posters,
        collaborators:
          payload.collaborators === undefined
            ? current.collaborators
            : parseCollaborators(payload.collaborators),
        posterAssetIds:
          posters?.map((poster) => poster.posterId) ??
          optionalArrayOfStrings(payload.posterAssetIds, "posterAssetIds") ??
          current.posterAssetIds,
        publicDescription:
          payload.publicDescription === undefined
            ? current.publicDescription
            : description(payload.publicDescription),
        // The website's template takes its image from the landscape slot.
        posterImageUrl: posters
          ? websiteImage(posters.find((poster) => poster.slot === "landscape"))
          : (optionalString(payload.posterImageUrl, "posterImageUrl") ?? current.posterImageUrl),
        ticketUrl: clearable("ticketUrl"),
        programPublishedAt:
          optionalBoolean(payload.programPublished, "programPublished") != null
            ? payload.programPublished === true
              ? (current.programPublishedAt ?? nowIso())
              : undefined
            : (optionalString(payload.programPublishedAt, "programPublishedAt") ??
              current.programPublishedAt),
        status:
          payload.status != null
            ? assertEnumValue(payload.status, "status", eventStatuses)
            : current.status,
        updatedAt: nowIso()
      };

      await repository.saveEvent(updated);
      if (posters && photos) {
        await erasePosters(photos, current, posters);
      }
      await followEvent(repository, current, updated);
      if (updated.date !== current.date) {
        await syncRsvpTasks(repository, context.actor.userId, updated);
      }
      await buildAudit(repository, context, "Event", eventId, "update", current, updated);
      if (updated.date !== current.date) {
        await moveEventDates(repository, context, current, updated);
      }
      await followTriggeredTasks(repository, context.actor.userId, updated);
      if (updated.status === "cancelled" && current.status !== "cancelled") {
        await dismissOpenTasks(repository, context, eventId);
      }
      if (updated.date !== current.date || updated.status !== current.status) {
        await syncEventInvites(context, eventId);
      }
      if (!isPastEvent(updated)) {
        await syncActionTasks({
          repository,
          actorUserId: context.actor.userId,
          eventId,
          type: "publish_poster",
          facts: { event: updated }
        });
      }
      return { ok: true, event: updated };
    },

    async cancelEvent(context, eventId) {
      requireOrganizer(context);
      const current = await requireEvent(repository, eventId);
      const updated: EventRecord = { ...current, status: "cancelled", updatedAt: nowIso() };
      await repository.saveEvent(updated);
      await buildAudit(repository, context, "Event", eventId, "cancel", current, updated);

      const dismissedTaskCount = await dismissOpenTasks(repository, context, eventId);
      await syncEventInvites(context, eventId);

      return { ok: true, event: updated, dismissedTaskCount };
    },

    async archiveEvent(context, eventId) {
      requireAdmin(context);
      const current = await requireEvent(repository, eventId);
      const updated: EventRecord = { ...current, archivedAt: nowIso(), updatedAt: nowIso() };
      await repository.saveEvent(updated);
      await buildAudit(repository, context, "Event", eventId, "archive", current, updated);
      await syncEventInvites(context, eventId);
      return { ok: true, event: updated };
    },

    async listSessions(context, eventId) {
      await requireEvent(repository, eventId);
      requireEventAccess(context, eventId, ["presenter", "emcee", "volunteer"]);
      return { ok: true, sessions: await repository.listSessionsForEvent(eventId) };
    },

    async createSession(context, eventId, body) {
      requireOrganizer(context);
      await requireEvent(repository, eventId);
      const payload = optionalRecord(body, "body") ?? {};
      const now = nowIso();
      const session: SessionRecord = {
        sessionId: makeId("session"),
        eventId,
        kind: assertEnumValue(payload.kind, "kind", sessionKinds),
        date: requireString(payload.date, "date"),
        startTime: optionalString(payload.startTime, "startTime"),
        endTime: optionalString(payload.endTime, "endTime"),
        venueOverride: optionalString(payload.venueOverride, "venueOverride"),
        isVirtual: optionalBoolean(payload.isVirtual, "isVirtual"),
        meetingUrl: optionalString(payload.meetingUrl, "meetingUrl"),
        presenterRsvpDeadline: optionalString(
          payload.presenterRsvpDeadline,
          "presenterRsvpDeadline"
        ),
        rsvpEnabled: optionalBoolean(payload.rsvpEnabled, "rsvpEnabled"),
        googleCalendarEventId: optionalString(
          payload.googleCalendarEventId,
          "googleCalendarEventId"
        ),
        notes: optionalString(payload.notes, "notes"),
        createdAt: now,
        createdBy: context.actor.userId,
        updatedAt: now
      };

      if (session.kind === "event" && (await findMainSession(repository, eventId))) {
        throw conflict("MAIN_SESSION_EXISTS", "An event has only one session of kind 'event'");
      }
      assertRsvpDeadline(session);

      await repository.saveSession(session);
      await buildAudit(
        repository,
        context,
        "Session",
        session.sessionId,
        "create",
        undefined,
        session
      );
      await syncRsvpTasks(
        repository,
        context.actor.userId,
        await requireEvent(repository, eventId)
      );
      return { ok: true, session };
    },

    async patchSession(context, eventId, sessionId, body) {
      requireOrganizer(context);
      const current = await repository.findSession(eventId, sessionId);
      if (!current) {
        throw notFound("SESSION_NOT_FOUND", `Session '${sessionId}' was not found`);
      }

      const payload = optionalRecord(body, "body") ?? {};
      const updated: SessionRecord = {
        ...current,
        kind:
          payload.kind != null ? assertEnumValue(payload.kind, "kind", sessionKinds) : current.kind,
        date: optionalString(payload.date, "date") ?? current.date,
        startTime:
          payload.startTime === undefined
            ? current.startTime
            : optionalString(payload.startTime, "startTime"),
        endTime:
          payload.endTime === undefined
            ? current.endTime
            : optionalString(payload.endTime, "endTime"),
        venueOverride:
          payload.venueOverride === undefined
            ? current.venueOverride
            : optionalString(payload.venueOverride, "venueOverride"),
        isVirtual: optionalBoolean(payload.isVirtual, "isVirtual") ?? current.isVirtual,
        meetingUrl: optionalString(payload.meetingUrl, "meetingUrl") ?? current.meetingUrl,
        presenterRsvpDeadline:
          payload.presenterRsvpDeadline === undefined
            ? current.presenterRsvpDeadline
            : optionalString(payload.presenterRsvpDeadline, "presenterRsvpDeadline"),
        rsvpEnabled: optionalBoolean(payload.rsvpEnabled, "rsvpEnabled") ?? current.rsvpEnabled,
        googleCalendarEventId:
          optionalString(payload.googleCalendarEventId, "googleCalendarEventId") ??
          current.googleCalendarEventId,
        notes: optionalString(payload.notes, "notes") ?? current.notes,
        updatedAt: nowIso()
      };

      if (current.kind === "event" && updated.kind !== "event") {
        throw conflict("MAIN_SESSION_REQUIRED", "The event's own session cannot change kind");
      }
      if (
        current.kind !== "event" &&
        updated.kind === "event" &&
        (await findMainSession(repository, eventId))
      ) {
        throw conflict("MAIN_SESSION_EXISTS", "An event has only one session of kind 'event'");
      }

      // Sessions saved before this rule can still have other things changed.
      if (payload.date != null || payload.presenterRsvpDeadline != null) {
        assertRsvpDeadline(updated);
      }

      await repository.saveSession(updated);
      await buildAudit(repository, context, "Session", sessionId, "update", current, updated);
      if (updated.kind === "event") {
        await followMainSession(repository, await requireEvent(repository, eventId), updated);
      }
      await followTriggeredTasks(
        repository,
        context.actor.userId,
        await requireEvent(repository, eventId)
      );
      await syncRsvpTasks(
        repository,
        context.actor.userId,
        await requireEvent(repository, eventId)
      );
      return { ok: true, session: updated };
    },

    async deleteSession(context, eventId, sessionId) {
      requireOrganizer(context);
      const current = await repository.findSession(eventId, sessionId);
      if (!current) {
        throw notFound("SESSION_NOT_FOUND", `Session '${sessionId}' was not found`);
      }

      if (current.kind === "event") {
        throw conflict("MAIN_SESSION_REQUIRED", "The event's own session cannot be deleted");
      }

      await repository.deleteSession(eventId, sessionId);
      await buildAudit(repository, context, "Session", sessionId, "delete", current, undefined);
      await followTriggeredTasks(
        repository,
        context.actor.userId,
        await requireEvent(repository, eventId)
      );
      await syncRsvpTasks(
        repository,
        context.actor.userId,
        await requireEvent(repository, eventId)
      );
      return { ok: true };
    },

    async listPresenters(context, eventId) {
      requireEventAccess(context, eventId, ["presenter", "emcee", "volunteer"]);
      const presenters = await repository.listPresentersForEvent(eventId);

      if (isOrganizer(context)) {
        return { ok: true, presenters };
      }

      // Non-organizers only get program-facing peer fields. Everything
      // operational (RSVPs, upload/collaboration links, notes, mailing list
      // state, pipeline timestamps) stays organizer-only; emcees additionally
      // see emcee notes.
      const isEmcee = hasEventRole(context, eventId, ["emcee"]);
      return {
        ok: true,
        presenters: presenters.map(
          (presenter): PresenterOnEvent => ({
            eventId: presenter.eventId,
            userId: presenter.userId,
            pipelineStatus: presenter.pipelineStatus,
            programDisplayName: presenter.programDisplayName,
            preferredPronouns: presenter.preferredPronouns,
            bio: presenter.bio,
            headshotUrl: presenter.headshotUrl,
            socialLinks: presenter.socialLinks,
            orderIndex: presenter.orderIndex,
            hiddenFromProgram: presenter.hiddenFromProgram,
            emceeNotes: isEmcee ? presenter.emceeNotes : undefined,
            createdAt: presenter.createdAt,
            createdBy: "redacted",
            updatedAt: presenter.updatedAt
          })
        )
      };
    },

    async createPresenter(context, eventId, body) {
      requireOrganizer(context);
      const event = await requireEvent(repository, eventId);
      const payload = optionalRecord(body, "body") ?? {};
      const existingUserId = optionalString(payload.userId, "userId");
      const email = optionalString(payload.email, "email");

      const requestedName = optionalString(payload.displayName, "displayName");

      if (!existingUserId && !email && !requestedName) {
        throw badRequest(
          "VALIDATION_FAILED",
          "One of 'userId', 'email' or 'displayName' is required"
        );
      }

      const requestedPhone = optionalString(payload.phone, "phone");
      const phone = requestedPhone ? requirePhone(requestedPhone) : undefined;
      let user = existingUserId ? await requireUser(repository, existingUserId) : undefined;
      if (!user && email) {
        user = await repository.findUserByEmail(email);
      }

      const isNew = !user;
      const status = assertEnumValue(
        payload.pipelineStatus ?? (hasHappened(event) ? "confirmed" : "prospective"),
        "pipelineStatus",
        presenterPipelineStatuses
      );
      requirePossibleStatus(event, status);
      if (!user) {
        const now = nowIso();
        user = {
          userId: makeId("user"),
          displayName: await displayNameForNewUser(
            repository,
            requestedName,
            toDisplayNameFromEmail(email ?? "presenter")
          ),
          ...splitDisplayName(requestedName ?? ""),
          email,
          phone: optionalPhone(payload.phone),
          // Someone new is only a contact until they are invited or confirmed.
          status: "contact",
          createdAt: now,
          createdBy: context.actor.userId,
          updatedAt: now
        };

        await repository.saveUser(user);
        await buildAudit(repository, context, "User", user.userId, "create", undefined, user);
      }

      const existingPresenter = await repository.findPresenterOnEvent(eventId, user.userId);
      if (existingPresenter && !isRemoved(existingPresenter)) {
        throw conflict(
          "PRESENTER_EXISTS",
          `User '${user.userId}' is already attached to event '${eventId}'`
        );
      }

      // Being put on a roster brings an archived person back into use.
      if (user.archivedAt) {
        user = await setArchived(repository, context, user, false);
      }

      // Fills in missing details only; existing ones are edited on the user's page.
      const missingEmail = !user.email && email ? requireEmail(email) : undefined;
      if (missingEmail) {
        await assertEmailFree(repository, missingEmail, user.userId);
      }
      if (!isNew && ((phone && !user.phone) || missingEmail)) {
        const before = user;
        user = {
          ...user,
          email: user.email ?? missingEmail,
          phone: user.phone ?? phone,
          updatedAt: nowIso()
        };
        await repository.saveUser(user);
        await buildAudit(repository, context, "User", user.userId, "update", before, user);
      }

      const now = nowIso();
      const pipelineStatus = status;

      const given: PresenterOnEvent = {
        eventId,
        userId: user.userId,
        pipelineStatus,
        organizerIds: [
          ...new Set([...(existingPresenter?.organizerIds ?? []), context.actor.userId])
        ],
        invitedAt: pipelineStatus === "invited" ? now : undefined,
        confirmedAt: pipelineStatus === "confirmed" ? now : undefined,
        preferredPronouns: user.pronouns,
        bio: user.bio,
        bioSubmittedAt: user.bio ? now : undefined,
        socialLinks: user.socialLinks,
        photoUploadUrl: optionalString(payload.photoUploadUrl, "photoUploadUrl"),
        orderIndex: optionalString(payload.orderIndex, "orderIndex"),
        emceeNotes: optionalString(payload.emceeNotes, "emceeNotes"),
        internalNotes: optionalString(payload.internalNotes, "internalNotes"),
        dietaryRestrictions: optionalString(payload.dietaryRestrictions, "dietaryRestrictions"),
        rsvpBySession: optionalRecord(payload.rsvpBySession, "rsvpBySession") as
          | Record<string, string>
          | undefined,
        hiddenFromProgram: optionalBoolean(payload.hiddenFromProgram, "hiddenFromProgram"),
        createdAt: existingPresenter?.createdAt ?? now,
        createdBy: existingPresenter?.createdBy ?? context.actor.userId,
        updatedAt: now
      };

      // A talk they once had to themselves may since have gained others, who keep it.
      const shared = await presentersOf(repository, eventId, `presentation_${user.userId}`);
      if (!existingPresenter && shared.length > 0) {
        given.presentationId = makeId("presentation");
      }

      // Someone removed earlier keeps what they had already sent in.
      const presenter: PresenterOnEvent = {
        ...existingPresenter,
        ...(Object.fromEntries(
          Object.entries(given).filter(([, value]) => value !== undefined)
        ) as PresenterOnEvent)
      };

      await repository.savePresenterOnEvent(presenter, event.date);
      await buildAudit(
        repository,
        context,
        "PresenterOnEvent",
        `${eventId}:${user.userId}`,
        existingPresenter ? "update" : "create",
        existingPresenter,
        presenter
      );

      const sendInvitation = payload.sendInvitation === true;

      // An address first given here also settles what was waiting on other events.
      if (missingEmail) {
        await onboardUpcoming({
          sendInvitation,
          repository,
          identity,
          notifications,
          context,
          user,
          justAdded: presenter,
          onedrive
        });
        user = await requireUser(repository, user.userId);
      }

      // Nobody gets an account or an email until they are confirmed.
      if (pipelineStatus === "confirmed") {
        const onboarded = await onboardPresenter({
          repository,
          identity,
          notifications,
          context,
          event,
          presenter,
          user,
          sendInvitation,
          // Already sent, if one was wanted.
          invite: !missingEmail,
          onedrive
        });
        user = onboarded.user;
        if (existingPresenter && !onboarded.deferred) {
          await restorePresenterTasks(repository, context, eventId, user.userId);
        }
      }

      await syncInvite(context, user.userId, {
        presenter,
        confirmedNow: pipelineStatus === "confirmed"
      });
      return { ok: true, presenter, user };
    },

    async patchPresenter(context, eventId, userId, body) {
      requireOrganizer(context);
      const event = await requireEvent(repository, eventId);
      const current = await requirePresenter(repository, eventId, userId);
      const user = await requireUser(repository, userId);
      const payload = optionalRecord(body, "body") ?? {};
      const nextStatus =
        payload.pipelineStatus != null
          ? assertEnumValue(payload.pipelineStatus, "pipelineStatus", presenterPipelineStatuses)
          : current.pipelineStatus;

      if (nextStatus !== current.pipelineStatus) {
        requirePossibleStatus(event, nextStatus);
      }

      const confirmedTransition =
        current.pipelineStatus !== "confirmed" && nextStatus === "confirmed";
      const invitedTransition =
        current.pipelineStatus === "prospective" && nextStatus === "invited";
      const nextRsvpBySession =
        (optionalRecord(payload.rsvpBySession, "rsvpBySession") as
          | Record<string, string>
          | undefined) ?? current.rsvpBySession;
      const now = nowIso();
      // Their bio and photo for this event: absent keeps one, and blank clears it.
      const bio =
        payload.bio === undefined
          ? current.bio
          : sanitizeBio(optionalString(payload.bio, "bio"), current.bio);
      const headshotUrl =
        payload.headshotUrl === undefined
          ? current.headshotUrl
          : optionalString(payload.headshotUrl, "headshotUrl");
      const rebio = bio !== current.bio;
      const rephotographed = headshotUrl !== current.headshotUrl;
      const presentationId =
        payload.presentsWithUserId === undefined
          ? current.presentationId
          : await regroupPresenter({
              repository,
              eventDate: event.date,
              presenter: current,
              withUserId: optionalString(payload.presentsWithUserId, "presentsWithUserId") ?? ""
            });
      const updated: PresenterOnEvent = {
        ...current,
        presentationId,
        pipelineStatus: nextStatus,
        organizerIds:
          payload.organizerIds === undefined
            ? current.organizerIds
            : stringList(payload.organizerIds, "organizerIds"),
        invitedAt: invitedTransition ? now : current.invitedAt,
        confirmedAt: confirmedTransition ? now : current.confirmedAt,
        programDisplayName:
          payload.programDisplayName === undefined
            ? current.programDisplayName
            : optionalString(payload.programDisplayName, "programDisplayName"),
        preferredPronouns:
          optionalString(payload.preferredPronouns, "preferredPronouns") ??
          current.preferredPronouns,
        bio,
        headshotUrl,
        socialLinks: sanitizeSocialLinks(payload.socialLinks) ?? current.socialLinks,
        photoUploadUrl:
          optionalString(payload.photoUploadUrl, "photoUploadUrl") ?? current.photoUploadUrl,
        bioSubmittedAt:
          optionalString(payload.bioSubmittedAt, "bioSubmittedAt") ??
          (rebio ? (bio ? now : undefined) : current.bioSubmittedAt),
        photoSubmittedAt:
          optionalString(payload.photoSubmittedAt, "photoSubmittedAt") ??
          (rephotographed ? now : current.photoSubmittedAt),
        orderIndex: optionalString(payload.orderIndex, "orderIndex") ?? current.orderIndex,
        emceeNotes: optionalString(payload.emceeNotes, "emceeNotes") ?? current.emceeNotes,
        internalNotes:
          optionalString(payload.internalNotes, "internalNotes") ?? current.internalNotes,
        dietaryRestrictions:
          optionalString(payload.dietaryRestrictions, "dietaryRestrictions") ??
          current.dietaryRestrictions,
        rsvpBySession: nextRsvpBySession,
        videoProofApprovedAt:
          optionalString(payload.videoProofApprovedAt, "videoProofApprovedAt") ??
          current.videoProofApprovedAt,
        hiddenFromProgram:
          optionalBoolean(payload.hiddenFromProgram, "hiddenFromProgram") ??
          current.hiddenFromProgram,
        updatedAt: now
      };

      await repository.savePresenterOnEvent(updated, event.date);
      await buildAudit(
        repository,
        context,
        "PresenterOnEvent",
        `${eventId}:${userId}`,
        "update",
        current,
        updated
      );

      let deferred = false;
      if (confirmedTransition) {
        ({ deferred = false } = await onboardPresenter({
          repository,
          identity,
          notifications,
          context,
          event,
          presenter: updated,
          user,
          sendInvitation: payload.sendInvitation === true,
          onedrive
        }));
      } else {
        if (identity) {
          await identity.syncUser(user, await repository.listGrantsForUser(userId));
        }
      }

      // What an organizer fills in for them completes the task that asked them for it.
      for (const type of [
        ...(rebio ? (["submit_bio"] as const) : []),
        ...(rephotographed ? (["submit_headshot"] as const) : [])
      ]) {
        await syncActionTasks({
          repository,
          actorUserId: context.actor.userId,
          eventId,
          type,
          matches: (task) => task.subjectUserId === userId,
          facts: { presenter: updated }
        });
      }

      const leaving = nextStatus === "declined" || nextStatus === "withdrew";
      if (leaving && nextStatus !== current.pipelineStatus) {
        await deactivatePresenterTasks(repository, context, eventId, userId);
      }
      if (confirmedTransition && !deferred) {
        await restorePresenterTasks(repository, context, eventId, userId);
      }
      if (nextStatus !== current.pipelineStatus) {
        await syncInvite(context, userId, {
          presenter: updated,
          confirmedNow: confirmedTransition
        });
      }

      const rsvpSessionIds = changedSessionIds(current.rsvpBySession, updated.rsvpBySession);
      const stoppedTakingPart =
        current.pipelineStatus === "confirmed" && nextStatus !== "confirmed";
      // An answer recorded for them completes their RSVP task, the same as their own would.
      if (stoppedTakingPart || rsvpSessionIds.length > 0) {
        await syncRsvpTasks(repository, context.actor.userId, event);
      }

      if (rsvpSessionIds.length > 0) {
        await notifications?.queueRehearsalSummaryNotifications(context, eventId, {
          sessionIds: rsvpSessionIds
        });
      }

      return { ok: true, presenter: await requirePresenter(repository, eventId, userId) };
    },

    async reorderPresenters(context, eventId, body) {
      requireOrganizer(context);
      const event = await requireEvent(repository, eventId);
      const payload = optionalRecord(body, "body") ?? {};
      const userIds = payload.userIds;

      if (
        !Array.isArray(userIds) ||
        userIds.length === 0 ||
        userIds.some((entry) => typeof entry !== "string" || entry.trim().length === 0)
      ) {
        throw badRequest(
          "VALIDATION_FAILED",
          "Field 'userIds' must be a non-empty array of presenter user ids"
        );
      }

      const uniqueIds = new Set(userIds as string[]);
      if (uniqueIds.size !== userIds.length) {
        throw badRequest("VALIDATION_FAILED", "Field 'userIds' contains duplicate user ids");
      }

      const presenters = await repository.listPresentersForEvent(eventId);
      const byUserId = new Map(presenters.map((presenter) => [presenter.userId, presenter]));

      for (const userId of userIds as string[]) {
        if (!byUserId.has(userId)) {
          throw badRequest(
            "VALIDATION_FAILED",
            `User '${userId}' is not a presenter on event '${eventId}'`
          );
        }
      }

      // The whole order is replaced, so one made from an outdated lineup would undo whatever
      // had changed in it since.
      if (payload.seen !== undefined) {
        const seen = optionalRecord(payload.seen, "seen") ?? {};
        const lineup = presenters.filter((presenter) => presenter.pipelineStatus === "confirmed");
        if (
          Object.keys(seen).length !== lineup.length ||
          lineup.some((presenter) => seen[presenter.userId] !== (presenter.orderIndex ?? ""))
        ) {
          throw conflict(
            "ORDER_CHANGED",
            "The lineup changed while you were working. Check it and try again."
          );
        }
      }

      const now = nowIso();
      const updated: PresenterOnEvent[] = [];

      for (const [index, userId] of (userIds as string[]).entries()) {
        const current = byUserId.get(userId)!;
        const orderIndex = String(index + 1).padStart(3, "0");
        if (current.orderIndex === orderIndex) {
          updated.push(current);
          continue;
        }

        const next: PresenterOnEvent = { ...current, orderIndex, updatedAt: now };
        await repository.savePresenterOnEvent(next, event.date);
        await buildAudit(
          repository,
          context,
          "PresenterOnEvent",
          `${eventId}:${userId}`,
          "reorder",
          current,
          next
        );
        updated.push(next);
      }

      const untouched = presenters.filter((presenter) => !uniqueIds.has(presenter.userId));
      const all = [...updated, ...untouched].sort((left, right) =>
        (left.orderIndex ?? "999").localeCompare(right.orderIndex ?? "999")
      );

      return { ok: true, presenters: all };
    },

    async provisionPresenterTemplate(context, eventId, userId) {
      requireOrganizer(context);
      const event = await requireEvent(repository, eventId);
      const current = await requirePresenter(repository, eventId, userId);
      const user = await requireUser(repository, userId);

      if (!onedrive || !onedrive.isConfigured()) {
        throw badRequest(
          "ONEDRIVE_NOT_CONFIGURED",
          "OneDrive template provisioning requires Microsoft Graph configuration"
        );
      }

      const presentationId = presentationIdFor(current);
      try {
        await createTemplate({ repository, onedrive, event, presentationId, user });
      } catch (error) {
        throw badRequest(
          "ONEDRIVE_PROVISION_FAILED",
          error instanceof Error ? error.message : "OneDrive template provisioning failed"
        );
      }

      const { template } = await loadPresentation(repository, eventId, presentationId);
      await buildAudit(
        repository,
        context,
        "PresenterOnEvent",
        `${eventId}:${userId}`,
        "onedrive_template_provision",
        current,
        template
      );

      // A fresh copy means a fresh link, which everyone giving the talk needs.
      let notified = current;
      for (const member of await presentersOf(repository, eventId, presentationId)) {
        const result = await notifyPresenterTemplateIfReady({
          repository,
          notifications,
          context,
          event,
          presenter: { ...member, templateNotifiedAt: undefined },
          user: await requireUser(repository, member.userId)
        });
        if (member.userId === userId) {
          notified = result;
        }
      }

      return {
        ok: true,
        presenter: notified,
        fileName: template!.fileName,
        notificationQueued: Boolean(notified.templateNotifiedAt)
      };
    },

    async deletePresenter(context, eventId, userId) {
      requireOrganizer(context);
      const event = await requireEvent(repository, eventId);
      const presenter = await requirePresenter(repository, eventId, userId);
      await removeFromRoster({ repository, identity, context, event, presenter });
      return { ok: true };
    },

    async invitePresenter(context, eventId, userId) {
      requireOrganizer(context);
      const event = await requireEvent(repository, eventId);
      const current = await requirePresenter(repository, eventId, userId);
      if (current.pipelineStatus !== "confirmed") {
        throw conflict("PRESENTER_NOT_CONFIRMED", "Only confirmed presenters are sent invitations");
      }
      const user = await requireUser(repository, userId);
      requireNotDeactivated(user);
      requireAccountEmail(user);

      const result = await onboardPresenter({
        repository,
        identity,
        notifications,
        context,
        event,
        presenter: current,
        user,
        sendInvitation: true,
        onedrive
      });
      // Their other nights may have been confirmed without an invitation.
      await onboardUpcoming({
        repository,
        identity,
        notifications,
        context,
        user: result.user,
        sendInvitation: true,
        invite: false,
        onedrive
      });
      await syncInvite(context, userId);
      await buildAudit(
        repository,
        context,
        "PresenterOnEvent",
        `${eventId}:${userId}`,
        "invite",
        current,
        result.presenter
      );

      return {
        ok: true,
        presenter: result.presenter,
        invitationRecorded: true,
        invitationSent: result.invitationSent,
        groups: (await repository.listGrantsForUser(userId)).map((grant) => grant.role)
      };
    },

    async listWorkspace(context) {
      requireOrganizer(context);
      const events = (await repository.listEvents()).filter((event) => !event.archivedAt);
      const partitions = await Promise.all(
        events.map((event) => repository.listEventItems(event.eventId))
      );
      const items = partitions.flat();
      const ofType = <T>(entityType: string) =>
        items.filter((item) => item.entityType === entityType).map((item) => item.data as T);

      return {
        ok: true,
        events,
        sessions: ofType<SessionRecord>("Session"),
        tasks: [
          ...ofType<TaskRecord>("Task"),
          ...(await repository.listTasksForEvent(GENERAL_EVENT_ID))
        ].map(withAction)
      };
    },

    async listTasks(context, eventId, query) {
      if (eventId !== GENERAL_EVENT_ID) {
        await requireEvent(repository, eventId);
        requireEventAccess(context, eventId, ["presenter", "emcee", "volunteer"]);
      }

      const includeDismissed = query.includeDismissed === "true";
      let tasks = await repository.listTasksForEvent(eventId);

      if (!includeDismissed) {
        tasks = tasks.filter((task) => task.status !== "dismissed");
      }

      if (!isOrganizer(context)) {
        tasks = tasks.filter((task) => currentUserCanSeeTask(context, eventId, task));
      }

      return { ok: true, tasks: tasks.map(withAction) };
    },

    async createTask(context, eventId, body) {
      requireOrganizer(context);
      if (eventId !== GENERAL_EVENT_ID) {
        await requireEvent(repository, eventId);
      }
      const payload = optionalRecord(body, "body") ?? {};
      const dueDate = optionalString(payload.dueDate, "dueDate");
      const task: TaskRecord = {
        taskId: makeId("task"),
        eventId,
        title: requireString(payload.title, "title"),
        description: optionalString(payload.description, "description"),
        templateId: optionalString(payload.templateId, "templateId"),
        generatorId: optionalString(payload.generatorId, "generatorId"),
        assigneeIds: dedupeStrings(optionalArrayOfStrings(payload.assigneeIds, "assigneeIds")),
        eligibleRoles: dedupeRoles(
          optionalArrayOfStrings(payload.eligibleRoles, "eligibleRoles") ?? ["organizer"]
        ),
        assignmentMode: assertEnumValue(
          payload.assignmentMode ?? "assigned",
          "assignmentMode",
          taskAssignmentModes
        ),
        dueDate,
        expiresAt: optionalString(payload.expiresAt, "expiresAt"),
        reminderPolicy: optionalString(payload.reminderPolicy, "reminderPolicy") ?? "default",
        status: assertEnumValue(payload.status ?? "open", "status", taskStatuses),
        subjectUserId: optionalString(payload.subjectUserId, "subjectUserId"),
        visibility: payload.subjectUserId ? "subject_and_organizers" : "eligible_and_organizers",
        nextReminderAt:
          optionalString(payload.nextReminderAt, "nextReminderAt") ??
          computeInitialReminderAt(dueDate),
        reminderStepIndex:
          typeof payload.reminderStepIndex === "number" ? payload.reminderStepIndex : 0,
        createdAt: nowIso(),
        createdBy: context.actor.userId,
        updatedAt: nowIso()
      };

      await repository.saveTask(task);
      await buildAudit(repository, context, "Task", task.taskId, "create", undefined, task);
      await notifications?.queueAssignmentNotifications(context, task);
      return { ok: true, task: withAction(task) };
    },

    async patchTask(context, taskId, body) {
      const current = await requireTask(repository, taskId);
      requireTaskAccess(context, current);

      const payload = optionalRecord(body, "body") ?? {};
      if (!isOrganizer(context)) {
        if (Object.keys(payload).some((key) => key !== "status")) {
          throw forbidden("GRANT_REQUIRED", "Only organizers may edit task details");
        }
        if (!canActOnTask(context, current)) {
          throw forbidden("GRANT_REQUIRED", "This task is not available to the current user");
        }
        // They may take back a completion, but not dismiss a task or revive a dismissed one.
        const reopening = ["open", "claimed", "in_progress"].includes(String(payload.status));
        if (payload.status != null && (!reopening || current.status === "dismissed")) {
          throw forbidden("GRANT_REQUIRED", "Only organizers may make that change");
        }
      }

      // An omitted field is left alone, while a blank one clears the stored value.
      const edited = (field: "description" | "dueDate" | "expiresAt") =>
        isOrganizer(context) && field in payload
          ? optionalString(payload[field], field)
          : current[field];
      const dueDate = edited("dueDate");
      const assigneeIds = isOrganizer(context)
        ? dedupeStrings(
            optionalArrayOfStrings(payload.assigneeIds, "assigneeIds") ?? current.assigneeIds
          )
        : current.assigneeIds;
      const unassigned = current.assigneeIds.length > 0 && assigneeIds.length === 0;
      const reassigned = [...assigneeIds].sort().join() !== [...current.assigneeIds].sort().join();

      const updated: TaskRecord = {
        ...current,
        title: isOrganizer(context)
          ? (optionalString(payload.title, "title") ?? current.title)
          : current.title,
        description: edited("description"),
        assigneeIds,
        eligibleRoles: isOrganizer(context)
          ? dedupeRoles(
              optionalArrayOfStrings(payload.eligibleRoles, "eligibleRoles") ??
                current.eligibleRoles
            )
          : current.eligibleRoles,
        assignmentMode:
          isOrganizer(context) && payload.assignmentMode != null
            ? assertEnumValue(payload.assignmentMode, "assignmentMode", taskAssignmentModes)
            : // Left with nobody, it is there to be claimed.
              reassigned && assigneeIds.length === 0
              ? "claimable"
              : current.assignmentMode,
        dueDate,
        expiresAt: edited("expiresAt"),
        reminderPolicy: isOrganizer(context)
          ? (optionalString(payload.reminderPolicy, "reminderPolicy") ?? current.reminderPolicy)
          : current.reminderPolicy,
        status:
          payload.status != null
            ? assertEnumValue(payload.status, "status", taskStatuses)
            : unassigned && current.status === "claimed"
              ? "open"
              : current.status,
        nextReminderAt:
          optionalString(payload.nextReminderAt, "nextReminderAt") ?? current.nextReminderAt,
        updatedAt: nowIso()
      };
      if (
        isPersonal(current) &&
        (reassigned || updated.assignmentMode !== current.assignmentMode)
      ) {
        throw conflict(
          "TASK_NOT_REASSIGNABLE",
          "This task is one person's own, so it can't be reassigned or made claimable"
        );
      }
      if (dueDate !== current.dueDate) {
        Object.assign(updated, computeReminderSchedule(dueDate));
        if (current.templateId === rsvpTemplateId) {
          const calculated = current.calculatedDueDate ?? current.dueDate;
          // Going back to the calculated date ends the override.
          updated.calculatedDueDate = dueDate === calculated ? undefined : calculated;
        }
      }

      if (updated.status === "completed" && current.status !== "completed") {
        requireNoAction(current);
      }
      // Reopened, so it is no longer done by anyone and is reminded about again.
      if (current.status === "completed" && updated.status !== "completed") {
        Object.assign(updated, computeReminderSchedule(updated.dueDate), {
          completedAt: undefined,
          completedBy: undefined,
          completionEvidence: undefined
        });
      }

      await repository.saveTask(updated);
      await buildAudit(repository, context, "Task", taskId, "update", current, updated);
      const followed = await followReviewTask(repository, context, current, updated);
      if (isOrganizer(context) && updated.assigneeIds.join(",") !== current.assigneeIds.join(",")) {
        await notifications?.queueAssignmentNotifications(context, updated);
      }
      return { ok: true, task: withAction(followed) };
    },

    async claimTask(context, taskId) {
      const current = await requireTask(repository, taskId);
      requireTaskAccess(context, current);
      if (current.assignmentMode !== "claimable" || isPersonal(current)) {
        throw conflict("TASK_NOT_CLAIMABLE", `Task '${taskId}' is not claimable`);
      }

      if (!currentUserCanSeeTask(context, current.eventId, current)) {
        throw forbidden("GRANT_REQUIRED", "This task is not visible to the current user");
      }

      const updated: TaskRecord = {
        ...current,
        assigneeIds: dedupeStrings([...current.assigneeIds, context.actor.userId]),
        updatedAt: nowIso()
      };

      await repository.saveTask(updated);
      await buildAudit(repository, context, "Task", taskId, "claim", current, updated);
      return { ok: true, task: withAction(updated) };
    },

    async completeTask(context, taskId, body) {
      const current = await requireTask(repository, taskId);
      requireTaskAccess(context, current);
      if (!canActOnTask(context, current)) {
        throw forbidden("GRANT_REQUIRED", "This task is not available to the current user");
      }

      requireNoAction(current);

      const payload = optionalRecord(body, "body") ?? {};
      const note = optionalString(payload.note, "note");
      const updated: TaskRecord = {
        ...current,
        status: "completed",
        completedAt: nowIso(),
        completedBy: context.actor.userId,
        completionEvidence: note ? { note } : undefined,
        updatedAt: nowIso()
      };

      await repository.saveTask(updated);
      await buildAudit(repository, context, "Task", taskId, "complete", current, updated);
      const followed = await followReviewTask(repository, context, current, updated);
      return { ok: true, task: withAction(followed) };
    },

    async dismissTask(context, taskId, body) {
      requireOrganizer(context);
      const current = await requireTask(repository, taskId);
      const payload = optionalRecord(body, "body") ?? {};
      const note = optionalString(payload.note, "note");

      const updated: TaskRecord = {
        ...current,
        status: "dismissed",
        userDeactivatedAt: undefined,
        completionEvidence: note ? { note } : current.completionEvidence,
        updatedAt: nowIso()
      };

      await repository.saveTask(updated);
      await buildAudit(repository, context, "Task", taskId, "dismiss", current, updated);
      return { ok: true, task: withAction(updated) };
    },

    async getEventDashboard(context, eventId) {
      requireOrganizer(context);
      const items = await repository.listEventItems(eventId);
      const event = items.find((item) => item.entityType === "Event")?.data as
        | EventRecord
        | undefined;
      if (!event || event.archivedAt) {
        throw notFound("EVENT_NOT_FOUND", `Event '${eventId}' was not found`);
      }

      const sessions = items
        .filter((item) => item.entityType === "Session")
        .map((item) => item.data as SessionRecord);
      const described = new Set(
        items
          .filter((item) => item.entityType === "Presentation")
          .map((item) => item.data as Presentation)
          .filter((presentation) => taskActions.submit_video_details.isComplete({ presentation }))
          .map((presentation) => presentation.presentationId)
      );
      const presenters = items
        .filter((item) => item.entityType === "PresenterOnEvent")
        .map((item) => item.data as PresenterOnEvent)
        .map((presenter) => ({
          ...presenter,
          hasVideoDetails: described.has(presentationIdFor(presenter))
        }));
      const tasks = items
        .filter((item) => item.entityType === "Task")
        .map((item) => item.data as TaskRecord);
      const organizerRsvps = items
        .filter((item) => item.entityType === "EventRsvp")
        .map((item) => item.data as EventRsvp);

      const presenterCounts = presenters.reduce<Record<string, number>>((counts, presenter) => {
        counts[presenter.pipelineStatus] = (counts[presenter.pipelineStatus] ?? 0) + 1;
        return counts;
      }, {});

      const now = nowIso();
      const taskCounts = tasks.reduce<Record<string, number>>((counts, task) => {
        const expired =
          task.expiresAt &&
          task.expiresAt <= now &&
          task.status !== "completed" &&
          task.status !== "dismissed";
        const status = expired ? "expired" : task.status;
        counts[status] = (counts[status] ?? 0) + 1;
        return counts;
      }, {});

      return {
        ok: true,
        dashboard: {
          event,
          sessions,
          rsvpSessions: rsvpSessions(sessions),
          presenters,
          tasks: tasks.map(withAction),
          organizerRsvps,
          presenterCounts,
          taskCounts
        }
      };
    },

    async getRosterMatrix(context, eventId) {
      requireOrganizer(context);
      await requireEvent(repository, eventId);
      const presenters = await repository.listPresentersForEvent(eventId);
      const tasks = await repository.listTasksForEvent(eventId);
      const subjectTasks = tasks.filter((task) => task.subjectUserId);
      const taskColumns = Array.from(
        new Set(subjectTasks.map((task) => task.templateId ?? task.title))
      );

      const rows = presenters.map((presenter) => {
        const row: Record<string, unknown> = {
          userId: presenter.userId,
          pipelineStatus: presenter.pipelineStatus,
          hiddenFromProgram: Boolean(presenter.hiddenFromProgram)
        };

        for (const column of taskColumns) {
          const matchingTask = subjectTasks.find(
            (task) =>
              task.subjectUserId === presenter.userId && (task.templateId ?? task.title) === column
          );
          row[column] = matchingTask?.status ?? null;
        }

        return row;
      });

      return { ok: true, presenters, taskColumns, rows };
    },

    async listAudit(context, query) {
      requireOrganizer(context);
      // Without a record named, the latest changes to anything.
      if (!query.entityType && !query.entityId) {
        return { ok: true, ...(await repository.listRecentAudit(50, query.after)) };
      }
      const entityType = requireString(query.entityType, "entityType");
      const entityId = requireString(query.entityId, "entityId");
      const entries = await repository.listAudit(entityType, entityId);
      return { ok: true, entries };
    },

    async listExpenses(context) {
      requireOrganizer(context);
      const expenses = await repository.listExpenses();
      return { ok: true, expenses };
    },

    async createExpense(context, body) {
      requireOrganizer(context);
      const payload = optionalRecord(body, "body") ?? {};
      const now = nowIso();
      const expense: ExpenseRecord = {
        expenseId: makeId("expense"),
        eventId: optionalString(payload.eventId, "eventId"),
        paidByUserId: optionalString(payload.paidByUserId, "paidByUserId"),
        merchant: optionalString(payload.merchant, "merchant"),
        category: optionalString(payload.category, "category"),
        amountCents: optionalNumber(payload.amountCents, "amountCents") ?? 0,
        currency: optionalString(payload.currency, "currency") ?? "USD",
        status: assertEnumValue(payload.status ?? "submitted", "status", expenseStatuses),
        comment: optionalString(payload.comment, "comment"),
        receiptAssetUrl: optionalString(payload.receiptAssetUrl, "receiptAssetUrl"),
        occurredAt: optionalString(payload.occurredAt, "occurredAt") ?? now,
        transfers: [],
        createdAt: now,
        createdBy: context.actor.userId,
        updatedAt: now
      };

      await repository.saveExpense(expense);
      await buildAudit(
        repository,
        context,
        "Expense",
        expense.expenseId,
        "create",
        undefined,
        expense
      );
      return { ok: true, expense };
    },

    async patchExpense(context, expenseId, body) {
      requireOrganizer(context);
      const current = await repository.findExpenseById(expenseId);
      if (!current) {
        throw notFound("EXPENSE_NOT_FOUND", `Expense '${expenseId}' was not found`);
      }

      const payload = optionalRecord(body, "body") ?? {};
      const transferPayload = optionalRecord(payload.transfer, "transfer");
      const nextTransfers = [...current.transfers];
      if (transferPayload) {
        const transfer: ExpenseTransferRecord = {
          transferId: makeId("expense-transfer"),
          fromUserId: optionalString(transferPayload.fromUserId, "transfer.fromUserId"),
          toUserId: optionalString(transferPayload.toUserId, "transfer.toUserId"),
          amountCents: optionalNumber(transferPayload.amountCents, "transfer.amountCents") ?? 0,
          note: optionalString(transferPayload.note, "transfer.note"),
          occurredAt: optionalString(transferPayload.occurredAt, "transfer.occurredAt") ?? nowIso(),
          recordedBy: context.actor.userId
        };
        nextTransfers.push(transfer);
      }

      const updated: ExpenseRecord = {
        ...current,
        eventId: optionalString(payload.eventId, "eventId") ?? current.eventId,
        paidByUserId: optionalString(payload.paidByUserId, "paidByUserId") ?? current.paidByUserId,
        merchant: optionalString(payload.merchant, "merchant") ?? current.merchant,
        category: optionalString(payload.category, "category") ?? current.category,
        amountCents: optionalNumber(payload.amountCents, "amountCents") ?? current.amountCents,
        currency: optionalString(payload.currency, "currency") ?? current.currency,
        status: payload.status
          ? assertEnumValue(payload.status, "status", expenseStatuses)
          : current.status,
        comment: optionalString(payload.comment, "comment") ?? current.comment,
        receiptAssetUrl:
          optionalString(payload.receiptAssetUrl, "receiptAssetUrl") ?? current.receiptAssetUrl,
        occurredAt: optionalString(payload.occurredAt, "occurredAt") ?? current.occurredAt,
        transfers: nextTransfers,
        updatedAt: nowIso()
      };

      await repository.saveExpense(updated);
      await buildAudit(repository, context, "Expense", expenseId, "update", current, updated);
      return { ok: true, expense: updated };
    },

    async listPresenterMeEvents(context) {
      const presentations = (
        await repository.listPresentationsForUser(context.actor.userId)
      ).filter((presentation) => presentation.pipelineStatus === "confirmed");

      const pairs: Array<{ event: EventRecord; presenter: PresenterOnEvent }> = [];
      for (const presenter of presentations) {
        const event = await repository.findEventById(presenter.eventId);
        if (event && !event.archivedAt) {
          const sessions = await repository.listSessionsForEvent(event.eventId);
          const tasks = (await repository.listTasksForEvent(event.eventId)).filter(
            (task) => task.subjectUserId === context.actor.userId && !task.deactivatedAt
          );
          pairs.push({
            event: {
              ...event,
              sessions,
              tasks: tasks.map(withAction)
            } as EventRecord & { sessions: SessionRecord[]; tasks: TaskRecord[] },
            presenter: ownView(presenter)
          });
        }
      }

      return { ok: true, events: pairs };
    },

    async getMyRsvp(context, eventId) {
      const event = await requireEvent(repository, eventId);
      const userId = context.actor.userId;
      const presenter = await repository.findPresenterOnEvent(eventId, userId);
      const asPresenter = presenter && isTakingPart(presenter) ? presenter : undefined;
      const source =
        asPresenter ??
        (isOrganizer(context)
          ? (await repository.listEventRsvps(eventId)).find((entry) => entry.userId === userId)
          : undefined);
      if (!asPresenter && !isOrganizer(context)) {
        throw forbidden("GRANT_REQUIRED", "You are not taking part in this event");
      }

      const sessions = await datedRsvpSessions(repository, eventId);
      return {
        ok: true,
        rsvp: {
          // A presenter is expected at the event night, so is not asked about it.
          sessions: asPresenter ? sessions.filter((session) => session.kind !== "event") : sessions,
          rsvpBySession: source?.rsvpBySession ?? {},
          rsvpNotesBySession: source?.rsvpNotesBySession ?? {},
          event: { name: event.name, venueName: event.venueName }
        }
      };
    },

    async putMyRsvp(context, eventId, body) {
      const event = await requireEvent(repository, eventId);
      const userId = context.actor.userId;
      const presenter = await repository.findPresenterOnEvent(eventId, userId);
      const asPresenter = presenter && isTakingPart(presenter) ? presenter : undefined;
      if (!asPresenter && !isOrganizer(context)) {
        throw forbidden("GRANT_REQUIRED", "You are not taking part in this event");
      }

      const payload = optionalRecord(body, "body") ?? {};
      const previous =
        asPresenter ??
        (await repository.listEventRsvps(eventId)).find((entry) => entry.userId === userId);
      const night = asPresenter
        ? (await findMainSession(repository, eventId))?.sessionId
        : undefined;
      // The event night is settled for presenters, and nothing that has started can be changed.
      const closed = new Set(
        (await datedRsvpSessions(repository, eventId))
          .filter((session) => session.passed)
          .map((session) => session.sessionId)
      );
      if (night) {
        closed.add(night);
      }
      const given = optionalRecord(payload.rsvpBySession, "rsvpBySession") ?? {};
      const rsvpBySession = { ...previous?.rsvpBySession };
      for (const [sessionId, answer] of Object.entries(given)) {
        if (!closed.has(sessionId)) {
          rsvpBySession[sessionId] = optionalString(answer, "rsvpBySession") ?? "";
        }
      }
      // Only the sessions sent change, so that notes on past ones survive. A blank removes one.
      const notes = parseRsvpNotes(payload.rsvpNotesBySession) ?? {};
      const rsvpNotesBySession = { ...previous?.rsvpNotesBySession };
      for (const sessionId of Object.keys(
        optionalRecord(payload.rsvpNotesBySession, "rsvpNotesBySession") ?? {}
      )) {
        if (closed.has(sessionId)) {
          continue;
        }
        const note = notes[sessionId];
        if (note) {
          rsvpNotesBySession[sessionId] = note;
        } else {
          delete rsvpNotesBySession[sessionId];
        }
      }
      const answers = { rsvpBySession, rsvpNotesBySession, updatedAt: nowIso() };

      if (asPresenter) {
        await repository.savePresenterOnEvent({ ...asPresenter, ...answers }, event.date);
      } else {
        await repository.saveEventRsvp({ eventId, userId, ...answers });
      }
      await buildAudit(
        repository,
        context,
        "Rsvp",
        `${eventId}:${userId}`,
        "update",
        previous,
        answers
      );
      await syncRsvpTasks(repository, userId, event);

      const sessionIds = changedSessionIds(previous?.rsvpBySession, rsvpBySession);
      if (sessionIds.length > 0) {
        await notifications?.queueRehearsalSummaryNotifications(context, eventId, { sessionIds });
      }

      return { ok: true };
    },

    async patchPresenterMeEvent(context, eventId, body) {
      requireEventAccess(context, eventId, ["presenter"]);
      const event = await requireEvent(repository, eventId);
      const presenter = await requirePresenter(repository, eventId, context.actor.userId);
      const currentUser = await requireUser(repository, context.actor.userId);
      const payload = optionalRecord(body, "body") ?? {};
      const nextRsvpBySession =
        (optionalRecord(payload.rsvpBySession, "rsvpBySession") as
          | Record<string, string>
          | undefined) ?? presenter.rsvpBySession;
      const now = nowIso();
      const rsvpNotes = parseRsvpNotes(payload.rsvpNotesBySession);

      const useProfilePhoto = optionalBoolean(payload.useProfilePhoto, "useProfilePhoto") === true;
      const headshotUrl = optionalString(payload.headshotUrl, "headshotUrl");

      const updatedUser: User = {
        ...currentUser,
        dietaryRestrictions: dietaryUpdate(currentUser, payload.dietaryRestrictions),
        updatedAt: now
      };

      const updatedPresenter: PresenterOnEvent = {
        ...presenter,
        programDisplayName:
          payload.programDisplayName === undefined
            ? presenter.programDisplayName
            : optionalString(payload.programDisplayName, "programDisplayName"),
        // Empty means the profile photo, which is then read from the profile.
        headshotUrl: useProfilePhoto ? undefined : (headshotUrl ?? presenter.headshotUrl),
        photoUploadUrl:
          optionalString(payload.photoUploadUrl, "photoUploadUrl") ?? presenter.photoUploadUrl,
        photoSubmittedAt: useProfilePhoto || headshotUrl ? now : presenter.photoSubmittedAt,
        rsvpBySession: nextRsvpBySession,
        rsvpNotesBySession: rsvpNotes ?? presenter.rsvpNotesBySession,
        dietaryRestrictions:
          optionalString(payload.dietaryRestrictions, "dietaryRestrictions") ??
          presenter.dietaryRestrictions,
        updatedAt: now
      };

      await repository.saveUser(updatedUser);
      await repository.savePresenterOnEvent(updatedPresenter, event.date);
      await buildAudit(
        repository,
        context,
        "User",
        updatedUser.userId,
        "update",
        currentUser,
        updatedUser
      );
      await buildAudit(
        repository,
        context,
        "PresenterOnEvent",
        `${eventId}:${context.actor.userId}`,
        "update",
        presenter,
        updatedPresenter
      );

      await syncActionTasks({
        repository,
        actorUserId: context.actor.userId,
        eventId,
        type: "submit_headshot",
        matches: (task) => task.subjectUserId === context.actor.userId,
        facts: { presenter: updatedPresenter }
      });

      await syncRsvpTasks(repository, context.actor.userId, event);

      const rsvpSessionIds = changedSessionIds(
        presenter.rsvpBySession,
        updatedPresenter.rsvpBySession
      );
      if (rsvpSessionIds.length > 0) {
        await notifications?.queueRehearsalSummaryNotifications(context, eventId, {
          sessionIds: rsvpSessionIds
        });
      }

      if (useProfilePhoto || headshotUrl) {
        await notifications?.queuePresenterSubmissionNotifications(
          context,
          eventId,
          `${context.actor.displayName} submitted presenter materials`
        );
      }

      return { ok: true, user: updatedUser, presenter: ownView(updatedPresenter) };
    },

    async getPresentation(context, eventId, presentationId) {
      const presentation = await viewPresentation({
        repository,
        context,
        organizer: isOrganizer(context),
        eventId,
        presentationId,
        templateModifiedAt: onedrive?.isConfigured()
          ? async (itemId) => onedrive.lastModifiedAt?.(itemId)
          : undefined
      });
      return { ok: true, presentation };
    },

    async patchPresentation(context, eventId, presentationId, body) {
      const before = await loadPresentation(repository, eventId, presentationId);
      const payload = optionalRecord(body, "body") ?? {};
      // The link is saved on its own, apart from what the presenter says about the talk.
      const save = payload.videoUrl === undefined ? saveVideoDetails : saveVideoLink;
      const after = await save({
        repository,
        context,
        organizer: isOrganizer(context),
        eventId,
        presentationId,
        payload
      });
      await buildAudit(
        repository,
        context,
        "Presentation",
        `${eventId}:${presentationId}`,
        "update",
        before,
        after
      );
      return { ok: true };
    },

    async addPresentationMaterial(context, eventId, presentationId, body) {
      const material = await addMaterial({
        repository,
        context,
        organizer: isOrganizer(context),
        eventId,
        presentationId,
        payload: optionalRecord(body, "body") ?? {}
      });
      await buildAudit(
        repository,
        context,
        "Presentation",
        `${eventId}:${presentationId}`,
        "add_material",
        undefined,
        material
      );
      await notifications?.queuePresenterSubmissionNotifications(
        context,
        eventId,
        `${context.actor.displayName} added presentation materials`
      );
      return { ok: true };
    },

    async getPresentationFile(context, eventId, presentationId, materialId) {
      return findFile({
        repository,
        context,
        organizer: isOrganizer(context),
        eventId,
        presentationId,
        materialId
      });
    },

    async countMyOpenTasks(context) {
      const me = context.actor.userId;
      const events = isOrganizer(context)
        ? await repository.listEvents()
        : await Promise.all(
            [
              ...new Set([
                ...(await repository.listPresentationsForUser(me))
                  .filter((presenter) => presenter.pipelineStatus === "confirmed")
                  .map((presenter) => presenter.eventId),
                ...context.grants.flatMap((grant) => (grant.eventId ? [grant.eventId] : []))
              ])
            ].map((eventId) => repository.findEventById(eventId))
          );
      const eventIds = new Set([
        GENERAL_EVENT_ID,
        ...events.flatMap((event) => (event && !event.archivedAt ? [event.eventId] : []))
      ]);
      const now = nowIso();
      const mine = (task: TaskRecord) => task.subjectUserId === me || task.assigneeIds.includes(me);
      // The index finds theirs, and each is then read as it is now.
      const tasks = (
        await Promise.all(
          (await repository.listOpenTasks())
            .filter((task) => mine(task) && eventIds.has(task.eventId))
            .map((task) => repository.findTaskById(task.taskId))
        )
      ).flatMap((task) => task ?? []);

      // The same tasks the Tasks page lists as mine and open.
      const count = tasks.filter(
        (task) =>
          mine(task) &&
          task.status !== "completed" &&
          task.status !== "dismissed" &&
          !(task.expiresAt && task.expiresAt <= now)
      ).length;
      return { ok: true, count };
    },

    async getRedirects(context) {
      requireOrganizer(context);
      return { ok: true, mappings: (await repository.findRedirects())?.mappings ?? "" };
    },

    async putRedirects(context, body) {
      requireOrganizer(context);
      const { mappings } = optionalRecord(body, "body") ?? {};
      if (typeof mappings !== "string" || mappings.length > MAPPINGS_LIMIT) {
        throw badRequest("VALIDATION_FAILED", "Field 'mappings' must be the list of redirects");
      }
      const { rules, errors } = parseRedirects(mappings);
      if (errors.length > 0) {
        throw badRequest("VALIDATION_FAILED", errors.slice(0, 5).join(". "));
      }

      const current = await repository.findRedirects();
      const redirects: RedirectsRecord = {
        mappings,
        updatedAt: nowIso(),
        updatedBy: context.actor.userId
      };
      // Published first, so that a failure leaves the saved list matching the website.
      await publishRedirects?.(storeEntries(rules));
      await repository.saveRedirects(redirects);
      await buildAudit(
        repository,
        context,
        "Redirects",
        "website",
        current ? "update" : "create",
        current,
        redirects
      );
      return { ok: true, count: rules.length };
    }
  };
}
