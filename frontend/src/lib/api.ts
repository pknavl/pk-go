import { getIdToken } from "./auth";
import { recentWritesHeader, rememberWrites } from "./recentWrites";

export type AppRole = "admin" | "organizer" | "presenter" | "emcee" | "volunteer";

export interface SocialLinksRecord {
  instagram?: string;
  bluesky?: string;
  linkedin?: string;
  website?: string;
}

export interface UserRecord {
  invitedAt?: string;
  dietaryRestrictions?: string;
  userId: string;
  displayName: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  phoneConfirmedAt?: string;
  bio?: string;
  photoUrl?: string;
  photoOriginalUrl?: string;
  photoCrop?: { zoom: number; turns: number; x: number; y: number };
  /** Pictures an organizer replaced or removed, newest first. */
  photoHistory?: Pick<UserRecord, "photoUrl" | "photoOriginalUrl" | "photoCrop">[];
  photoRemoved?: boolean;
  pronouns?: string;
  socialLinks?: SocialLinksRecord;
  notificationPreferences?: {
    channels?: Record<string, unknown>;
    perEventType?: Record<string, unknown>;
  };
  appearance?: {
    theme?: "light" | "dark" | "system";
    accentColor?: string;
    timeFormat?: "12h" | "24h";
    hidePastEvents?: boolean;
  };
  mailingListPreferences?: {
    general?: boolean;
    presenterAlumni?: boolean;
    syncedAt?: string;
    lastError?: string;
  };
  slackUserId?: string;
  slackVerifiedAt?: string;
  slackEnabled?: boolean;
  status: "active" | "contact" | "deactivated";
  archivedAt?: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  claimedAt?: string;
  authSubject?: string;
}

export interface GrantRecord {
  grantId: string;
  userId: string;
  kind: "org" | "event" | "standing";
  role: AppRole;
  eventId?: string;
  grantedAt: string;
  grantedBy: string;
  expiresAt?: string;
}

export type PosterSlot = "portrait" | "portrait_plain" | "landscape" | "landscape_plain";

export interface EventPoster {
  posterId: string;
  url: string;
  thumbnailUrl?: string;
  webUrl?: string;
  /** Absent for extras that are not one of the standard versions. */
  slot?: PosterSlot;
  description?: string;
}

export interface VenueRecord {
  venueId: string;
  name: string;
  address?: string;
  websiteUrl?: string;
  notes?: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
}

export interface ContactEntry {
  userId: string;
  name: string;
  firstName?: string;
  lastName?: string;
  appearance?: UserRecord["appearance"];
  photoUrl?: string;
  photoRemoved?: boolean;
  email?: string;
  phone?: string;
  status: string;
  archivedAt?: string;
  history: Array<{ eventId: string; eventName: string; eventDate: string; outcome: string }>;
}

export interface EventRecord {
  eventId: string;
  slug: string;
  name: string;
  isVolume: boolean;
  volumeNumber?: number;
  date: string;
  venueName: string;
  collaborators?: string[];
  doorsTime?: string;
  eventStartTime?: string;
  eventEndTime?: string;
  foodTruckInfo?: string;
  accessibilityNotesOverride?: string;
  posterAssetIds?: string[];
  posters?: EventPoster[];
  publicDescription?: string;
  posterImageUrl?: string;
  ticketUrl?: string;
  programPublishedAt?: string;
  status: "draft" | "planned" | "in_progress" | "completed" | "cancelled";
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  archivedAt?: string;
  sessions?: SessionRecord[];
  tasks?: TaskRecord[];
}

export interface PresenterOnEventRecord {
  eventId: string;
  userId: string;
  pipelineStatus: "prospective" | "invited" | "confirmed" | "declined" | "withdrew";
  organizerIds?: string[];
  invitedAt?: string;
  confirmedAt?: string;
  programDisplayName?: string;
  preferredPronouns?: string;
  bio?: string;
  headshotUrl?: string;
  socialLinks?: SocialLinksRecord;
  /** Shared by presenters who give one talk together. */
  presentationId?: string;
  templateNotifiedAt?: string;
  photoUploadUrl?: string;
  bioSubmittedAt?: string;
  photoSubmittedAt?: string;
  orderIndex?: string;
  emceeNotes?: string;
  internalNotes?: string;
  dietaryRestrictions?: string;
  rsvpBySession?: Record<string, string>;
  rsvpNotesBySession?: Record<string, string>;
  videoProofApprovedAt?: string;
  hiddenFromProgram?: boolean;
  /** On the event dashboard: their talk has its title and description. */
  hasVideoDetails?: boolean;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
}

export interface TaskRecord {
  taskId: string;
  eventId: string;
  title: string;
  description?: string;
  templateId?: string;
  generatorId?: string;
  assigneeIds: string[];
  eligibleRoles: AppRole[];
  assignmentMode: "claimable" | "assigned";
  dueDate?: string;
  reminderPolicy: string;
  status: "open" | "claimed" | "in_progress" | "completed" | "dismissed";
  completedAt?: string;
  completedBy?: string;
  completionEvidence?: { note: string };
  /** How a task that can't be ticked off gets done. */
  action?: {
    type: string;
    label: string;
    href: string;
    performedBy: "assignee" | "organizer";
    completesWhen: string;
    tickable?: boolean;
    revisitable?: boolean;
  };
  /** Set on a task made by a triggered task. */
  trigger?: { oneEach?: boolean };
  subjectUserId?: string;
  visibility: "eligible_and_organizers" | "subject_and_organizers";
  nextReminderAt?: string;
  reminderStepIndex?: number;
  expiresAt?: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
}

export interface EventDashboard {
  event: EventRecord;
  sessions: SessionRecord[];
  presenters: PresenterOnEventRecord[];
  tasks: TaskRecord[];
  /** Includes the event night, whether or not it has a session of its own. */
  rsvpSessions?: SessionRecord[];
  organizerRsvps?: Array<{
    userId: string;
    rsvpBySession: Record<string, string>;
    dietaryRestrictions?: string;
    rsvpNotesBySession?: Record<string, string>;
  }>;
  presenterCounts: Record<string, number>;
  taskCounts: Record<string, number>;
}

export interface CurrentMeResponse {
  ok: true;
  user: UserRecord;
  grants: GrantRecord[];
  /** Whether they have presented at a night that is over. */
  hasPresented?: boolean;
}

export interface SessionRecord {
  sessionId: string;
  eventId: string;
  kind: "rehearsal_1" | "rehearsal_2" | "rehearsal_3" | "event" | "debrief" | "custom";
  date: string;
  startTime?: string;
  endTime?: string;
  venueOverride?: string;
  isVirtual?: boolean;
  meetingUrl?: string;
  presenterRsvpDeadline?: string;
  rsvpEnabled?: boolean;
  googleCalendarEventId?: string;
  notes?: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
}

export interface CommentRecord {
  commentId: string;
  targetEntityType: string;
  targetEntityId: string;
  authorUserId: string;
  body: string;
  visibility: "organizer_only" | "task_visible";
  createdAt: string;
}

export interface AuditEntry {
  auditId: string;
  actorUserId: string;
  entityType: string;
  entityId: string;
  action: string;
  before?: unknown;
  after?: unknown;
  timestamp: string;
}

export interface UserAccountRecord {
  ok: true;
  user: UserRecord;
  accountExists: boolean;
  enabled?: boolean;
  userStatus?: string;
  groups: string[];
}

export interface PresenterAssetUploadRecord {
  assetKind: "headshot" | "presentation" | "receipt" | "poster";
  assetKey: string;
  assetUrl: string;
  uploadUrl: string;
  headers: Record<string, string>;
}

export interface ExpenseTransferRecord {
  transferId: string;
  fromUserId?: string;
  toUserId?: string;
  amountCents: number;
  note?: string;
  occurredAt: string;
  recordedBy: string;
}

export interface ExpenseRecord {
  expenseId: string;
  eventId?: string;
  paidByUserId?: string;
  merchant?: string;
  category?: string;
  amountCents: number;
  currency: string;
  status: "submitted" | "paid" | "reimbursed";
  comment?: string;
  receiptAssetUrl?: string;
  occurredAt: string;
  transfers: ExpenseTransferRecord[];
  createdAt: string;
  createdBy: string;
  updatedAt: string;
}

// Callers hold the token from sign-in, which expires; prefer the current one.
async function authorizationHeader(signInToken: string): Promise<string> {
  return `Bearer ${(await getIdToken()) ?? signInToken}`;
}

/** Fired when the API refuses a session that was ended elsewhere. */
export const SESSION_REVOKED_EVENT = "pkgo:session-revoked";

/** Fired after anything is changed, for what is shown outside the page that changed it. */
export const DATA_CHANGED_EVENT = "pkgo:data-changed";

async function request<T>(input: {
  baseUrl: string;
  token: string;
  path: string;
  method?: string;
  body?: unknown;
}): Promise<T> {
  const response = await fetch(`${input.baseUrl}${input.path}`, {
    method: input.method ?? "GET",
    headers: {
      ...recentWritesHeader(),
      authorization: await authorizationHeader(input.token),
      ...(input.body ? { "content-type": "application/json" } : {})
    },
    body: input.body ? JSON.stringify(input.body) : undefined
  });

  // Also after a failure, which can come part way through.
  rememberWrites(response);

  if (!response.ok) {
    const text = await response.text();
    if (response.status === 401 && text.includes('"SESSION_REVOKED"')) {
      window.dispatchEvent(new Event(SESSION_REVOKED_EVENT));
    }
    // These messages are written for the person using the app.
    if (/"(DISPLAY_NAME_TAKEN|EMAIL_TAKEN|EMAIL_LOCKED)"|"code":"SLACK_/.test(text)) {
      throw new Error((JSON.parse(text) as { error: { message: string } }).error.message);
    }
    throw new Error(
      `${input.method ?? "GET"} ${input.path} failed (${response.status})${text ? `: ${text}` : ""}`
    );
  }

  if (input.method && input.method !== "GET") {
    window.dispatchEvent(new Event(DATA_CHANGED_EVENT));
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export function getMyTaskCount(input: { baseUrl: string; token: string }) {
  return request<{ ok: true; count: number }>({ ...input, path: "/v1/me/task-count" });
}

export function getMe(input: { baseUrl: string; token: string }) {
  return request<CurrentMeResponse>({ ...input, path: "/v1/me" });
}

export function patchMe(input: {
  baseUrl: string;
  token: string;
  body: Partial<UserRecord> & { useGravatar?: boolean };
}) {
  return request<CurrentMeResponse>({
    ...input,
    path: "/v1/me",
    method: "PATCH",
    body: input.body
  });
}

export function listUsers(input: {
  baseUrl: string;
  token: string;
  search?: string;
  includeArchived?: boolean;
}) {
  const params = new URLSearchParams();
  if (input.search) {
    params.set("search", input.search);
  }
  if (input.includeArchived) {
    params.set("includeArchived", "true");
  }
  const query = params.size > 0 ? `?${params.toString()}` : "";
  return request<{ ok: true; users: UserRecord[]; organizerIds: string[] }>({
    baseUrl: input.baseUrl,
    token: input.token,
    path: `/v1/users${query}`
  });
}

export function createUser(input: {
  baseUrl: string;
  token: string;
  body: Record<string, unknown>;
}) {
  return request<{ ok: true; user: UserRecord }>({
    ...input,
    path: "/v1/users",
    method: "POST",
    body: input.body
  });
}

export function getUser(input: { baseUrl: string; token: string; userId: string }) {
  return request<{
    ok: true;
    user: UserRecord;
    grants: GrantRecord[];
    history: ContactEntry["history"];
    /** Other pictures held of them, which can be chosen again. */
    photos?: string[];
  }>({
    ...input,
    path: `/v1/users/${input.userId}`
  });
}

export function deleteUser(input: { baseUrl: string; token: string; userId: string }) {
  return request<{ ok: true }>({ ...input, path: `/v1/users/${input.userId}`, method: "DELETE" });
}

export function issueGrant(input: {
  baseUrl: string;
  token: string;
  userId: string;
  body: Record<string, unknown>;
}) {
  return request<{ ok: true; grant: GrantRecord }>({
    ...input,
    path: `/v1/users/${input.userId}/grants`,
    method: "POST",
    body: input.body
  });
}

export function revokeGrant(input: {
  baseUrl: string;
  token: string;
  userId: string;
  grantId: string;
}) {
  return request<{ ok: true }>({
    ...input,
    path: `/v1/users/${input.userId}/grants/${encodeURIComponent(input.grantId)}`,
    method: "DELETE"
  });
}

export function inviteUser(input: { baseUrl: string; token: string; userId: string }) {
  return request<{ ok: true; user: UserRecord; invitationSent: boolean; groups: string[] }>({
    ...input,
    path: `/v1/users/${input.userId}/invite`,
    method: "POST"
  });
}

export function getUserAccount(input: { baseUrl: string; token: string; userId: string }) {
  return request<UserAccountRecord>({
    ...input,
    path: `/v1/users/${input.userId}/account`
  });
}

export function resetUserPassword(input: { baseUrl: string; token: string; userId: string }) {
  return request<{
    ok: true;
    user: UserRecord;
    passwordResetSent: boolean;
    accountExists: boolean;
    enabled?: boolean;
    userStatus?: string;
    groups: string[];
  }>({
    ...input,
    path: `/v1/users/${input.userId}/password/reset`,
    method: "POST"
  });
}

function userAction(action: string) {
  return (input: { baseUrl: string; token: string; userId: string }) =>
    request<{ ok: true; user: UserRecord }>({
      ...input,
      path: `/v1/users/${input.userId}/${action}`,
      method: "POST"
    });
}

/** How many open tasks someone would have to hand over if deactivated. */
export function getUserHandover(input: { baseUrl: string; token: string; userId: string }) {
  return request<{ ok: true; taskCount: number }>({
    ...input,
    path: `/v1/users/${input.userId}/handover`
  });
}

export function deactivateUser(input: {
  baseUrl: string;
  token: string;
  userId: string;
  /** An organizer's user id, or "claimable". Absent with nothing to hand over. */
  handoverTo?: string;
}) {
  return request<{ ok: true; user: UserRecord }>({
    ...input,
    path: `/v1/users/${input.userId}/deactivate`,
    method: "POST",
    body: { handoverTo: input.handoverTo }
  });
}
export const reactivateUser = userAction("reactivate");
export const archiveUser = userAction("archive");
export const unarchiveUser = userAction("unarchive");

export function listUserComments(input: { baseUrl: string; token: string; userId: string }) {
  return request<{ ok: true; comments: CommentRecord[] }>({
    ...input,
    path: `/v1/users/${input.userId}/comments`
  });
}

export function addUserComment(input: {
  baseUrl: string;
  token: string;
  userId: string;
  body: Record<string, unknown>;
}) {
  return request<{ ok: true; comment: CommentRecord }>({
    ...input,
    path: `/v1/users/${input.userId}/comments`,
    method: "POST",
    body: input.body
  });
}

export function listEvents(input: { baseUrl: string; token: string }) {
  return request<{ ok: true; events: EventRecord[] }>({ ...input, path: "/v1/events" });
}

export function getEvent(input: { baseUrl: string; token: string; eventId: string }) {
  return request<{ ok: true; event: EventRecord }>({
    ...input,
    path: `/v1/events/${input.eventId}`
  });
}

export function createEvent(input: {
  baseUrl: string;
  token: string;
  body: Partial<EventRecord> & { slug: string; date: string };
}) {
  return request<{ ok: true; event: EventRecord; createdTasks: TaskRecord[] }>({
    ...input,
    path: "/v1/events",
    method: "POST",
    body: input.body
  });
}

export function getEventDashboard(input: { baseUrl: string; token: string; eventId: string }) {
  return request<{ ok: true; dashboard: EventDashboard }>({
    ...input,
    path: `/v1/events/${input.eventId}/dashboard`
  });
}

export function listExpenses(input: { baseUrl: string; token: string }) {
  return request<{ ok: true; expenses: ExpenseRecord[] }>({
    ...input,
    path: "/v1/expenses"
  });
}

export function createExpense(input: {
  baseUrl: string;
  token: string;
  body: Record<string, unknown>;
}) {
  return request<{ ok: true; expense: ExpenseRecord }>({
    ...input,
    path: "/v1/expenses",
    method: "POST",
    body: input.body
  });
}

export function patchExpense(input: {
  baseUrl: string;
  token: string;
  expenseId: string;
  body: Record<string, unknown>;
}) {
  return request<{ ok: true; expense: ExpenseRecord }>({
    ...input,
    path: `/v1/expenses/${input.expenseId}`,
    method: "PATCH",
    body: input.body
  });
}

export function listSessions(input: { baseUrl: string; token: string; eventId: string }) {
  return request<{ ok: true; sessions: SessionRecord[] }>({
    ...input,
    path: `/v1/events/${input.eventId}/sessions`
  });
}

export function createSession(input: {
  baseUrl: string;
  token: string;
  eventId: string;
  body: Record<string, unknown>;
}) {
  return request<{ ok: true; session: SessionRecord }>({
    ...input,
    path: `/v1/events/${input.eventId}/sessions`,
    method: "POST",
    body: input.body
  });
}

export function patchSession(input: {
  baseUrl: string;
  token: string;
  eventId: string;
  sessionId: string;
  body: Record<string, unknown>;
}) {
  return request<{ ok: true; session: SessionRecord }>({
    ...input,
    path: `/v1/events/${input.eventId}/sessions/${input.sessionId}`,
    method: "PATCH",
    body: input.body
  });
}

export function listRecentAudit(input: { baseUrl: string; token: string; after?: string }) {
  return request<{ ok: true; entries: AuditEntry[]; next?: string }>({
    baseUrl: input.baseUrl,
    token: input.token,
    path: input.after ? `/v1/audit?${new URLSearchParams({ after: input.after })}` : "/v1/audit"
  });
}

export function listAudit(input: {
  baseUrl: string;
  token: string;
  entityType: string;
  entityId: string;
}) {
  const query = new URLSearchParams({
    entityType: input.entityType,
    entityId: input.entityId
  }).toString();

  return request<{ ok: true; entries: AuditEntry[] }>({
    baseUrl: input.baseUrl,
    token: input.token,
    path: `/v1/audit?${query}`
  });
}

/** For organizers: every event with its sessions and tasks, and the general tasks. */
export function getWorkspace(input: { baseUrl: string; token: string }) {
  return request<{
    ok: true;
    events: EventRecord[];
    sessions: SessionRecord[];
    tasks: TaskRecord[];
  }>({ ...input, path: "/v1/tasks" });
}

export function listEventTasks(input: {
  baseUrl: string;
  token: string;
  eventId: string;
  includeDismissed?: boolean;
}) {
  return request<{ ok: true; tasks: TaskRecord[] }>({
    ...input,
    path: `/v1/events/${input.eventId}/tasks${input.includeDismissed ? "?includeDismissed=true" : ""}`
  });
}

export type TriggerType =
  | "event_created"
  | "rehearsal_scheduled"
  | "before_event"
  | "before_rehearsal"
  | "after_event"
  | "after_rehearsal";
export type OffsetUnit = "hours" | "days";

export interface TaskTriggerRecord {
  triggerId: string;
  title: string;
  description?: string;
  when: { type: TriggerType; offset?: { amount: number; unit: OffsetUnit } };
  due?: { relativeTo: "before" | "after" | "firing"; amount: number; unit: OffsetUnit };
  audience:
    | { kind: "claimable" }
    | { kind: "assigned"; assigneeIds: string[] }
    | { kind: "presenters" }
    | { kind: "organizers" };
  enabled: boolean;
}

export type TaskTriggerInput = Pick<TaskTriggerRecord, "title" | "when" | "audience"> & {
  description: string;
  /** Null for no due date. */
  due: NonNullable<TaskTriggerRecord["due"]> | null;
};

export function listTaskTriggers(input: { baseUrl: string; token: string }) {
  return request<{ ok: true; triggers: TaskTriggerRecord[] }>({
    ...input,
    path: "/v1/task-triggers"
  });
}

export function createTaskTrigger(input: {
  baseUrl: string;
  token: string;
  body: TaskTriggerInput;
}) {
  return request<{ ok: true; trigger: TaskTriggerRecord }>({
    ...input,
    path: "/v1/task-triggers",
    method: "POST",
    body: input.body
  });
}

export function patchTaskTrigger(input: {
  baseUrl: string;
  token: string;
  triggerId: string;
  body: Partial<TaskTriggerInput> & { enabled?: boolean };
}) {
  return request<{ ok: true; trigger: TaskTriggerRecord }>({
    ...input,
    path: `/v1/task-triggers/${input.triggerId}`,
    method: "PATCH",
    body: input.body
  });
}

export function deleteTaskTrigger(input: { baseUrl: string; token: string; triggerId: string }) {
  return request<{ ok: true }>({
    ...input,
    path: `/v1/task-triggers/${input.triggerId}`,
    method: "DELETE"
  });
}

export function createEventTask(input: {
  baseUrl: string;
  token: string;
  eventId: string;
  body: Partial<TaskRecord> & { title: string };
}) {
  return request<{ ok: true; task: TaskRecord }>({
    ...input,
    path: `/v1/events/${input.eventId}/tasks`,
    method: "POST",
    body: input.body
  });
}

export function patchTask(input: {
  baseUrl: string;
  token: string;
  taskId: string;
  body: Record<string, unknown>;
}) {
  return request<{ ok: true; task: TaskRecord }>({
    ...input,
    path: `/v1/tasks/${input.taskId}`,
    method: "PATCH",
    body: input.body
  });
}

export function claimTask(input: { baseUrl: string; token: string; taskId: string }) {
  return request<{ ok: true; task: TaskRecord }>({
    ...input,
    path: `/v1/tasks/${input.taskId}/claim`,
    method: "POST"
  });
}

export function completeTask(input: {
  baseUrl: string;
  token: string;
  taskId: string;
  note?: string;
}) {
  return request<{ ok: true; task: TaskRecord }>({
    ...input,
    path: `/v1/tasks/${input.taskId}/complete`,
    method: "POST",
    body: input.note ? { note: input.note } : {}
  });
}

export function dismissTask(input: {
  baseUrl: string;
  token: string;
  taskId: string;
  note?: string;
}) {
  return request<{ ok: true; task: TaskRecord }>({
    ...input,
    path: `/v1/tasks/${input.taskId}/dismiss`,
    method: "POST",
    body: input.note ? { note: input.note } : {}
  });
}

export function listPresenters(input: { baseUrl: string; token: string; eventId: string }) {
  return request<{ ok: true; presenters: PresenterOnEventRecord[] }>({
    ...input,
    path: `/v1/events/${input.eventId}/presenters`
  });
}

export function createPresenter(input: {
  baseUrl: string;
  token: string;
  eventId: string;
  body: Record<string, unknown>;
}) {
  return request<{ ok: true; presenter: PresenterOnEventRecord; user: UserRecord }>({
    ...input,
    path: `/v1/events/${input.eventId}/presenters`,
    method: "POST",
    body: input.body
  });
}

export function patchPresenter(input: {
  baseUrl: string;
  token: string;
  eventId: string;
  userId: string;
  body: Record<string, unknown>;
}) {
  return request<{ ok: true; presenter: PresenterOnEventRecord }>({
    ...input,
    path: `/v1/events/${input.eventId}/presenters/${input.userId}`,
    method: "PATCH",
    body: input.body
  });
}

export function deleteSession(input: {
  baseUrl: string;
  token: string;
  eventId: string;
  sessionId: string;
}) {
  return request<{ ok: true }>({
    ...input,
    path: `/v1/events/${input.eventId}/sessions/${input.sessionId}`,
    method: "DELETE"
  });
}

export function removePresenter(input: {
  baseUrl: string;
  token: string;
  eventId: string;
  userId: string;
}) {
  return request<{ ok: true }>({
    ...input,
    path: `/v1/events/${input.eventId}/presenters/${input.userId}`,
    method: "DELETE"
  });
}

export function invitePresenter(input: {
  baseUrl: string;
  token: string;
  eventId: string;
  userId: string;
}) {
  return request<{
    ok: true;
    presenter: PresenterOnEventRecord;
    invitationRecorded: true;
    invitationSent: boolean;
    groups: string[];
  }>({
    ...input,
    path: `/v1/events/${input.eventId}/presenters/${input.userId}/invite`,
    method: "POST"
  });
}

export function listPresenterMeEvents(input: { baseUrl: string; token: string }) {
  return request<{
    ok: true;
    events: Array<{ event: EventRecord; presenter: PresenterOnEventRecord }>;
  }>({
    ...input,
    path: "/v1/presenter/me/events"
  });
}

export interface MyRsvp {
  /** Those that have started can no longer be answered. */
  sessions: (SessionRecord & { passed?: boolean })[];
  rsvpBySession: Record<string, string>;
  rsvpNotesBySession: Record<string, string>;
  event: { name: string; venueName?: string };
}

export function getMyRsvp(input: { baseUrl: string; token: string; eventId: string }) {
  return request<{ ok: true; rsvp: MyRsvp }>({
    ...input,
    path: `/v1/events/${input.eventId}/rsvp`
  });
}

export function putMyRsvp(input: {
  baseUrl: string;
  token: string;
  eventId: string;
  body: Pick<MyRsvp, "rsvpBySession" | "rsvpNotesBySession">;
}) {
  return request<{ ok: true }>({
    ...input,
    path: `/v1/events/${input.eventId}/rsvp`,
    method: "PUT",
    body: input.body
  });
}

export function patchPresenterMeEvent(input: {
  baseUrl: string;
  token: string;
  eventId: string;
  body: Record<string, unknown>;
}) {
  return request<{ ok: true; user: UserRecord; presenter: PresenterOnEventRecord }>({
    ...input,
    path: `/v1/presenter/me/events/${input.eventId}`,
    method: "PATCH",
    body: input.body
  });
}

export function createPresenterAssetUpload(input: {
  baseUrl: string;
  token: string;
  eventId: string;
  body: Record<string, unknown>;
}) {
  return request<PresenterAssetUploadRecord>({
    ...input,
    path: `/v1/events/${input.eventId}/uploads`,
    method: "POST",
    body: input.body
  });
}

export async function fetchExpenseExport(input: {
  baseUrl: string;
  token: string;
  format: "csv" | "pdf";
  eventId?: string;
  status?: string;
}): Promise<{ blob: Blob; fileName: string }> {
  const params = new URLSearchParams({ format: input.format });
  if (input.eventId) {
    params.set("eventId", input.eventId);
  }
  if (input.status) {
    params.set("status", input.status);
  }

  const response = await fetch(`${input.baseUrl}/v1/expenses/export?${params.toString()}`, {
    headers: {
      ...recentWritesHeader(),
      authorization: await authorizationHeader(input.token)
    }
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(
      `GET /v1/expenses/export failed (${response.status})${text ? `: ${text}` : ""}`
    );
  }

  const disposition = response.headers.get("content-disposition") ?? "";
  const match = disposition.match(/filename="([^"]+)"/);
  const fileName = match?.[1] ?? `expenses.${input.format}`;
  return { blob: await response.blob(), fileName };
}

export function patchEvent(input: {
  baseUrl: string;
  token: string;
  eventId: string;
  body: Record<string, unknown>;
}) {
  return request<{ ok: true; event: EventRecord }>({
    ...input,
    path: `/v1/events/${input.eventId}`,
    method: "PATCH",
    body: input.body
  });
}

export function getRedirects(input: { baseUrl: string; token: string }) {
  return request<{ ok: true; mappings: string }>({ ...input, path: "/v1/redirects" });
}

export function putRedirects(input: { baseUrl: string; token: string; mappings: string }) {
  return request<{ ok: true; count: number }>({
    ...input,
    path: "/v1/redirects",
    method: "PUT",
    body: { mappings: input.mappings }
  });
}

export function reorderPresenters(input: {
  baseUrl: string;
  token: string;
  eventId: string;
  userIds: string[];
  /** Where each confirmed presenter stood when the new order was chosen. */
  seen: Record<string, string>;
}) {
  return request<{ ok: true; presenters: PresenterOnEventRecord[] }>({
    ...input,
    path: `/v1/events/${input.eventId}/presenters/reorder`,
    method: "POST",
    body: { userIds: input.userIds, seen: input.seen }
  });
}

export const PRIVATE_ASSET_SCHEME = "s3-private://";

export function isPrivateAssetValue(value: string | undefined): value is string {
  return typeof value === "string" && value.startsWith(PRIVATE_ASSET_SCHEME);
}

export function resolveAsset(input: { baseUrl: string; token: string; value: string }) {
  return request<{ ok: true; url: string; expiresInSeconds: number }>({
    ...input,
    path: "/v1/assets/resolve",
    method: "POST",
    body: { value: input.value }
  });
}

export function provisionPresenterTemplate(input: {
  baseUrl: string;
  token: string;
  eventId: string;
  userId: string;
}) {
  return request<{
    ok: true;
    presenter: PresenterOnEventRecord;
    fileName: string;
    notificationQueued: boolean;
  }>({
    ...input,
    path: `/v1/events/${input.eventId}/presenters/${input.userId}/onedrive-template`,
    method: "POST"
  });
}

export interface RehearsalSummaryRecord {
  sessionId: string;
  eventId: string;
  kind: string;
  date: string;
  counts: {
    yes: number;
    maybe: number;
    no: number;
    pending: number;
  };
  dietary: string[];
  message: string;
}

export function getRehearsalSummaries(input: { baseUrl: string; token: string; eventId: string }) {
  return request<{ ok: true; summaries: RehearsalSummaryRecord[] }>({
    ...input,
    path: `/v1/events/${input.eventId}/rehearsal-summaries`,
    method: "GET"
  });
}

export function queueRehearsalSummaries(input: {
  baseUrl: string;
  token: string;
  eventId: string;
  sessionIds?: string[];
}) {
  return request<{ ok: true; processedSessionCount: number; queuedNotificationCount: number }>({
    ...input,
    path: `/v1/events/${input.eventId}/rehearsal-summaries`,
    method: "POST",
    body: input.sessionIds ? { sessionIds: input.sessionIds } : {}
  });
}

export interface SlackProfileRecord {
  slackUserId: string;
  displayName?: string;
  email?: string;
}

export interface SlackLinkResponse {
  ok: true;
  user: UserRecord;
  slackProfile?: SlackProfileRecord;
  verified: boolean;
}

export function getSlackStatus(input: { baseUrl: string; token: string }) {
  return request<{ ok: true; workspaceConfigured: boolean; signInConfigured: boolean }>({
    ...input,
    path: "/v1/integrations/slack/status"
  });
}

export function startSlackSignIn(input: { baseUrl: string; token: string; redirectUri: string }) {
  return request<{ ok: true; url: string }>({
    ...input,
    path: "/v1/integrations/slack/sign-in/start",
    method: "POST",
    body: { redirectUri: input.redirectUri }
  });
}

export function completeSlackSignIn(input: {
  baseUrl: string;
  token: string;
  code: string;
  state: string;
  redirectUri: string;
}) {
  return request<SlackLinkResponse>({
    ...input,
    path: "/v1/integrations/slack/sign-in/complete",
    method: "POST",
    body: { code: input.code, state: input.state, redirectUri: input.redirectUri }
  });
}

export function setSlackAccess(input: {
  baseUrl: string;
  token: string;
  userId: string;
  enabled: boolean;
}) {
  return request<{ ok: true; user: UserRecord }>({
    ...input,
    path: `/v1/users/${input.userId}/slack-access`,
    method: "PUT",
    body: { enabled: input.enabled }
  });
}

export function linkUserSlack(input: {
  baseUrl: string;
  token: string;
  userId: string;
  slackUserId: string;
}) {
  return request<SlackLinkResponse>({
    ...input,
    path: `/v1/users/${input.userId}/slack`,
    method: "PUT",
    body: { slackUserId: input.slackUserId }
  });
}

export function unlinkUserSlack(input: { baseUrl: string; token: string; userId: string }) {
  return request<{ ok: true; user: UserRecord }>({
    ...input,
    path: `/v1/users/${input.userId}/slack`,
    method: "DELETE"
  });
}

export function linkSlackByEmail(input: { baseUrl: string; token: string }) {
  return request<SlackLinkResponse>({
    ...input,
    path: "/v1/integrations/slack/link-by-email",
    method: "POST"
  });
}

export function unlinkSlack(input: { baseUrl: string; token: string }) {
  return request<{ ok: true; user: UserRecord }>({
    ...input,
    path: "/v1/integrations/slack/unlink",
    method: "POST"
  });
}

export function checkMyEmail(input: { baseUrl: string; token: string; email: string }) {
  return request<{ ok: true }>({
    baseUrl: input.baseUrl,
    token: input.token,
    path: "/v1/me/email/check",
    method: "POST",
    body: { email: input.email }
  });
}

/** Records the address Cognito has verified, as carried by a fresh ID token. */
export function syncMyEmail(input: { baseUrl: string; token: string }) {
  return request<{ ok: true }>({ ...input, path: "/v1/me/email", method: "POST" });
}

export function createProfilePhotoUpload(input: {
  baseUrl: string;
  token: string;
  contentLength: number;
  original?: boolean;
  /** Whose photo, when not your own. */
  userId?: string;
}) {
  return request<{ assetUrl: string; uploadUrl: string; headers: Record<string, string> }>({
    baseUrl: input.baseUrl,
    token: input.token,
    path: input.userId ? `/v1/users/${input.userId}/photo-upload` : "/v1/me/photo-upload",
    method: "POST",
    body: { contentLength: input.contentLength, original: input.original }
  });
}

/** Saves what an organizer changed about someone. Anything left out stays as it was. */
export function updateUser(input: {
  baseUrl: string;
  token: string;
  userId: string;
  body: Partial<
    Pick<
      UserRecord,
      | "displayName"
      | "email"
      | "phone"
      | "pronouns"
      | "bio"
      | "photoUrl"
      | "photoOriginalUrl"
      | "photoCrop"
    >
  > & {
    /** Email a confirmed presenter their invitation along with a first address. */
    sendInvitation?: boolean;
  };
}) {
  return request<{
    ok: true;
    user?: UserRecord;
    signInUpdated?: boolean;
    previousAddressNotified?: boolean;
  }>({
    baseUrl: input.baseUrl,
    token: input.token,
    path: `/v1/users/${input.userId}`,
    method: "PATCH",
    body: input.body
  });
}

export function changeUserEmail(input: {
  baseUrl: string;
  token: string;
  userId: string;
  email: string;
  sendInvitation?: boolean;
}) {
  return request<{
    ok: true;
    user?: UserRecord;
    signInUpdated?: boolean;
    previousAddressNotified?: boolean;
  }>({
    baseUrl: input.baseUrl,
    token: input.token,
    path: `/v1/users/${input.userId}`,
    method: "PATCH",
    body: { email: input.email, sendInvitation: input.sendInvitation }
  });
}

export function listVenues(input: { baseUrl: string; token: string }) {
  return request<{ ok: true; venues: VenueRecord[] }>({ ...input, path: "/v1/venues" });
}

export function createVenue(input: {
  baseUrl: string;
  token: string;
  body: Record<string, unknown>;
}) {
  return request<{ ok: true; venue: VenueRecord }>({
    ...input,
    path: "/v1/venues",
    method: "POST",
    body: input.body
  });
}

export function patchVenue(input: {
  baseUrl: string;
  token: string;
  venueId: string;
  body: Record<string, unknown>;
}) {
  return request<{ ok: true; venue: VenueRecord }>({
    ...input,
    path: `/v1/venues/${input.venueId}`,
    method: "PATCH",
    body: input.body
  });
}

export function deleteVenue(input: { baseUrl: string; token: string; venueId: string }) {
  return request<{ ok: true }>({
    ...input,
    path: `/v1/venues/${input.venueId}`,
    method: "DELETE"
  });
}

export interface ProposalRecord {
  proposalId: string;
  userId: string;
  /** As typed into the website's form, which may differ from the person's record. */
  name: string;
  email: string;
  phone: string;
  occupation?: string;
  company?: string;
  heardFrom?: "facebook" | "instagram" | "attended_event" | "know_organizer" | "other";
  heardFromOther?: string;
  title: string;
  topic?: string;
  takeaway: string;
  imagesDeadline: "yes" | "unsure";
  rehearsals: "yes" | "need_dates" | "might_skip";
  status: "new" | "in_conversation" | "accepted" | "saved" | "declined";
  taskId: string;
  submittedAt: string;
  updatedAt: string;
  contact?: { userId: string; displayName: string; status: string; archivedAt?: string };
  /** The assignees of its review task. */
  handledBy: { userId: string; displayName: string }[];
  /** False for imported history, which nobody can be put on. */
  hasReviewTask?: boolean;
}

export interface ProposalHistoryEntry {
  at: string;
  by: string;
  status?: ProposalRecord["status"];
  assignees?: string[];
  tookItOn?: boolean;
}

export function listProposals(input: { baseUrl: string; token: string; userId?: string }) {
  const query = input.userId ? `?userId=${encodeURIComponent(input.userId)}` : "";
  return request<{ ok: true; proposals: ProposalRecord[] }>({
    ...input,
    path: `/v1/proposals${query}`
  });
}

export function getProposal(input: { baseUrl: string; token: string; proposalId: string }) {
  return request<{ ok: true; proposal: ProposalRecord; history: ProposalHistoryEntry[] }>({
    ...input,
    path: `/v1/proposals/${encodeURIComponent(input.proposalId)}`
  });
}

export function updateProposal(input: {
  baseUrl: string;
  token: string;
  proposalId: string;
  body: { status: ProposalRecord["status"] };
}) {
  return request<{ ok: true }>({
    ...input,
    path: `/v1/proposals/${encodeURIComponent(input.proposalId)}`,
    method: "PATCH"
  });
}

export interface ProposalIntake {
  open: boolean;
  reason?: "organizer" | "hourly_limit" | "daily_limit";
  changedAt?: string;
  changedByName?: string;
}

export function getProposalIntake(input: { baseUrl: string; token: string }) {
  return request<{ ok: true; intake: ProposalIntake }>({ ...input, path: "/v1/proposal-intake" });
}

export function setProposalIntake(input: { baseUrl: string; token: string; open: boolean }) {
  return request<{ ok: true; intake: ProposalIntake }>({
    ...input,
    path: "/v1/proposal-intake",
    method: "PUT",
    body: { open: input.open }
  });
}

export function listContacts(input: { baseUrl: string; token: string }) {
  return request<{ ok: true; contacts: ContactEntry[] }>({ ...input, path: "/v1/contacts" });
}

export interface PresentationRecord {
  presentationId: string;
  /** What the video of the talk is published under. */
  title?: string;
  description?: string;
  videoUrl?: string;
  presenters: { userId: string; name: string }[];
  template?: {
    url: string;
    fileName: string;
    lastModifiedAt?: string;
    /** A picture of each slide, once the API can make them. */
    slides?: string[];
  };
  materials: {
    materialId: string;
    kind: "file" | "link";
    name: string;
    /** For links; a file's address is asked for when it is downloaded. */
    url?: string;
    addedByName: string;
    addedAt: string;
  }[];
}

type PresentationPath = {
  baseUrl: string;
  token: string;
  eventId: string;
  presentationId: string;
};

const presentationPath = ({ eventId, presentationId }: PresentationPath) =>
  `/v1/events/${eventId}/presentations/${presentationId}`;

export function getPresentation(input: PresentationPath) {
  return request<{ ok: true; presentation: PresentationRecord }>({
    ...input,
    path: presentationPath(input)
  });
}

export function patchPresentation(
  input: PresentationPath & { body: { title: string; description: string } | { videoUrl: string } }
) {
  return request<{ ok: true }>({
    ...input,
    path: presentationPath(input),
    method: "PATCH",
    body: input.body
  });
}

export function addPresentationMaterial(
  input: PresentationPath & { body: { kind: "file" | "link"; value: string; name?: string } }
) {
  return request<{ ok: true }>({
    ...input,
    path: `${presentationPath(input)}/materials`,
    method: "POST",
    body: input.body
  });
}

export function getPresentationFileUrl(input: PresentationPath & { materialId: string }) {
  return request<{ ok: true; url: string }>({
    ...input,
    path: `${presentationPath(input)}/materials/${input.materialId}`
  });
}
