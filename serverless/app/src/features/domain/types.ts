import type { TaskActionType } from "./task-actions";
import type { TaskTriggerStamp } from "./task-triggers";
export const orgRoles = ["admin", "organizer"] as const;
export const eventRoles = ["presenter", "emcee", "volunteer"] as const;
export const allRoles = ["admin", "organizer", "presenter", "emcee", "volunteer"] as const;

export const grantKinds = ["org", "event", "standing"] as const;
// A contact is someone on record with no role and no sign-in account.
export const userStatuses = ["active", "contact", "deactivated"] as const;
export const eventStatuses = ["draft", "planned", "in_progress", "completed", "cancelled"] as const;
export const sessionKinds = [
  "rehearsal_1",
  "rehearsal_2",
  "rehearsal_3",
  "event",
  "debrief",
  "custom"
] as const;
export const presenterPipelineStatuses = [
  "prospective",
  "invited",
  "confirmed",
  "declined",
  "withdrew"
] as const;
export const taskStatuses = ["open", "claimed", "in_progress", "completed", "dismissed"] as const;
export const taskAssignmentModes = ["claimable", "assigned"] as const;
export const commentVisibilities = ["organizer_only", "task_visible"] as const;
export const notificationChannels = ["slack", "email", "sms"] as const;
export const notificationStates = ["queued", "sent", "failed", "skipped"] as const;
export const expenseStatuses = ["submitted", "paid", "reimbursed"] as const;
// "saved" is a good idea kept for a later night.
export const proposalStatuses = [
  "new",
  "in_conversation",
  "accepted",
  "saved",
  "declined"
] as const;
export const heardFromChoices = [
  "facebook",
  "instagram",
  "attended_event",
  "know_organizer",
  "other"
] as const;
export const imagesDeadlineChoices = ["yes", "unsure"] as const;
export const rehearsalChoices = ["yes", "need_dates", "might_skip"] as const;

export type Role = (typeof allRoles)[number];
export type OrgRole = (typeof orgRoles)[number];
export type EventRole = (typeof eventRoles)[number];
export type GrantKind = (typeof grantKinds)[number];
export type UserStatus = (typeof userStatuses)[number];
export type EventStatus = (typeof eventStatuses)[number];
export type SessionKind = (typeof sessionKinds)[number];
export type PresenterPipelineStatus = (typeof presenterPipelineStatuses)[number];
export type TaskStatus = (typeof taskStatuses)[number];
export type TaskAssignmentMode = (typeof taskAssignmentModes)[number];
export type CommentVisibility = (typeof commentVisibilities)[number];
export type NotificationChannel = (typeof notificationChannels)[number];
export type NotificationState = (typeof notificationStates)[number];
export type ExpenseStatus = (typeof expenseStatuses)[number];
export type ProposalStatus = (typeof proposalStatuses)[number];

export interface NotificationPreferences {
  channels?: Record<string, unknown>;
  perEventType?: Record<string, unknown>;
}

export const themes = ["light", "dark", "system"] as const;
export const accentColors = [
  "blue",
  "indigo",
  "violet",
  "pink",
  "red",
  "orange",
  "green",
  "teal"
] as const;

export const timeFormats = ["12h", "24h"] as const;

export interface AppearancePreferences {
  timeFormat?: (typeof timeFormats)[number];
  theme?: (typeof themes)[number];
  accentColor?: (typeof accentColors)[number];
  /** Leaves past events out of the events list. */
  hidePastEvents?: boolean;
}

export interface SocialLinks {
  instagram?: string;
  bluesky?: string;
  linkedin?: string;
  website?: string;
}

export interface MailingListPreferences {
  /** When they last saved their choices. */
  chosenAt?: string;
  general?: boolean;
  presenterAlumni?: boolean;
  syncedAt?: string;
  lastError?: string;
}

/** How the square crop sits on the original picture. */
export interface PhotoCrop {
  zoom: number;
  turns: number;
  x: number;
  y: number;
}

export interface User {
  /** Kept on the profile. Blank means none; absent means never asked. */
  dietaryRestrictions?: string;
  userId: string;
  displayName: string;
  firstName?: string;
  lastName?: string;
  pronouns?: string;
  photoUrl?: string;
  /** The whole picture that photoUrl was cropped from, so that it can be cropped again. */
  photoOriginalUrl?: string;
  photoCrop?: PhotoCrop;
  /** Pictures an organizer replaced or removed, newest first. None of their files are erased. */
  photoHistory?: { photoUrl: string; photoOriginalUrl?: string; photoCrop?: PhotoCrop }[];
  /** They removed their photo, so no Gravatar is shown in its place. */
  photoRemoved?: boolean;
  email?: string;
  phone?: string;
  phoneConfirmedAt?: string;
  bio?: string;
  socialLinks?: SocialLinks;
  notificationPreferences?: NotificationPreferences;
  appearance?: AppearancePreferences;
  /** Absent until they have answered. */
  mailingListPreferences?: MailingListPreferences;
  slackUserId?: string;
  /** When Slack last confirmed that slackUserId is a member of the workspace. */
  slackVerifiedAt?: string;
  /** Lets someone who is not an organizer link Slack. */
  slackEnabled?: boolean;
  status: UserStatus;
  /** Set while hidden from lists and suggestions; separate from the account status. */
  archivedAt?: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  claimedAt?: string;
  authSubject?: string;
  /** When they were last emailed an invitation. */
  invitedAt?: string;
  /** Tokens from sign-ins up to this time are refused. */
  sessionsRevokedAt?: string;
}

export interface Grant {
  grantId: string;
  userId: string;
  kind: GrantKind;
  role: Role;
  eventId?: string;
  grantedAt: string;
  grantedBy: string;
  expiresAt?: string;
  /** When an expired organizer grant had its holder's tasks taken off them. */
  releasedAt?: string;
}

/** Tasks that belong to no event are filed under this id. */
export const GENERAL_EVENT_ID = "general";

// The standard versions of a poster. "plain" ones leave the event details off.
export const posterSlots = ["portrait", "portrait_plain", "landscape", "landscape_plain"] as const;

export type PosterSlot = (typeof posterSlots)[number];

export interface EventPoster {
  posterId: string;
  /** The file as uploaded, for download and print. */
  url: string;
  /** Smaller copies for the app and the website, where the browser could make them. */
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
  /** An http or https address, which the venue's name links to. */
  websiteUrl?: string;
  notes?: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
}

export interface EventRecord {
  eventId: string;
  slug: string;
  name: string;
  isVolume: boolean;
  volumeNumber?: number;
  date: string;
  venueName: string;
  doorsTime?: string;
  eventStartTime?: string;
  eventEndTime?: string;
  foodTruckInfo?: string;
  accessibilityNotesOverride?: string;
  universeEventId?: string;
  facebookEventId?: string;
  mailchimpCampaignId?: string;
  posterAssetIds?: string[];
  posters?: EventPoster[];
  /** Organizations the night is put on with. */
  collaborators?: string[];
  publicDescription?: string;
  posterImageUrl?: string;
  ticketUrl?: string;
  programPublishedAt?: string;
  status: EventStatus;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  archivedAt?: string;
}

export interface SessionRecord {
  sessionId: string;
  eventId: string;
  kind: SessionKind;
  date: string;
  startTime?: string;
  endTime?: string;
  venueOverride?: string;
  isVirtual?: boolean;
  meetingUrl?: string;
  presenterRsvpDeadline?: string;
  /** Sessions ask for RSVPs unless this is false. */
  rsvpEnabled?: boolean;
  googleCalendarEventId?: string;
  notes?: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
}

export interface PresenterOnEvent {
  eventId: string;
  userId: string;
  pipelineStatus: PresenterPipelineStatus;
  /** Who is recruiting them, and so who to ask about where things stand. */
  organizerIds?: string[];
  invitedAt?: string;
  confirmedAt?: string;
  programDisplayName?: string;
  preferredPronouns?: string;
  bio?: string;
  headshotUrl?: string;
  socialLinks?: SocialLinks;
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
  /** Confirmed presenters are named in the public program unless this is set. */
  hiddenFromProgram?: boolean;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
}

export interface TaskCompletionEvidence {
  note: string;
}

/** The rehearsal answers of an organizer, who has no presenter record to hold them. */
export interface EventRsvp {
  eventId: string;
  userId: string;
  rsvpBySession: Record<string, string>;
  dietaryRestrictions?: string;
  rsvpNotesBySession?: Record<string, string>;
  updatedAt: string;
}

export interface TaskRecord {
  taskId: string;
  eventId: string;
  title: string;
  description?: string;
  templateId?: string;
  generatorId?: string;
  /** Set on a task made by a triggered task. */
  trigger?: TaskTriggerStamp;
  /** Set on a task that is done by doing something, rather than ticked off. */
  actionType?: TaskActionType;
  assigneeIds: string[];
  eligibleRoles: Role[];
  assignmentMode: TaskAssignmentMode;
  dueDate?: string;
  /**
   * Set while an organizer's due date overrides a calculated one: the calculated date at the time.
   * The override lasts until the calculation gives something else.
   */
  calculatedDueDate?: string;
  /** When the task stops mattering. Unlike an overdue task, an expired one needs no action. */
  expiresAt?: string;
  /** The rehearsals an RSVP task covers. */
  sessionIds?: string[];
  /** Set when a presenter's withdrawal dismissed the task, so that returning restores it. */
  deactivatedAt?: string;
  /** Set when deactivating its person dismissed the task, so that reactivating restores it. */
  userDeactivatedAt?: string;
  /** When the app closed it itself. A later change by hand moves updatedAt past this. */
  autoClosedAt?: string;
  reminderPolicy: string;
  status: TaskStatus;
  completedAt?: string;
  completedBy?: string;
  completionEvidence?: TaskCompletionEvidence;
  subjectUserId?: string;
  visibility: "eligible_and_organizers" | "subject_and_organizers";
  nextReminderAt?: string;
  reminderStepIndex?: number;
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
  visibility: CommentVisibility;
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
  requestContext?: {
    requestId?: string;
    ip?: string;
    source?: string;
  };
}

export interface NotificationDelivery {
  notificationId: string;
  userId: string;
  channel: NotificationChannel;
  notificationType: string;
  dedupeKey?: string;
  state: NotificationState;
  taskId?: string;
  eventId?: string;
  message: string;
  attemptCount: number;
  createdAt: string;
  updatedAt: string;
  lastAttemptAt?: string;
  failureReason?: string;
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
  status: ExpenseStatus;
  comment?: string;
  receiptAssetUrl?: string;
  occurredAt: string;
  transfers: ExpenseTransferRecord[];
  createdAt: string;
  createdBy: string;
  updatedAt: string;
}

/** The public website's redirects, kept as the list organizers edit. */
export interface RedirectsRecord {
  mappings: string;
  updatedAt: string;
  updatedBy: string;
}

export interface EventDashboard {
  event: EventRecord;
  sessions: SessionRecord[];
  presenters: PresenterOnEvent[];
  tasks: TaskRecord[];
  presenterCounts: Record<string, number>;
  taskCounts: Record<string, number>;
}

export interface AppRequestContext {
  actor: User;
  /** The token's email address, only when Cognito has verified it. */
  verifiedEmail?: string;
  grants: Grant[];
  cognitoGroups: string[];
  requestId?: string;
  sourceIp?: string;
}

/** The PowerPoint the backend copies for a presentation, and the link it is edited through. */
export interface PresentationTemplate {
  url: string;
  fileName: string;
  itemId?: string;
  createdAt: string;
}

export interface Presentation {
  presentationId: string;
  eventId: string;
  template?: PresentationTemplate;
  /** What the video of the talk is published under, asked for after the night. */
  title?: string;
  description?: string;
  /** The published video, shown on the website once the night is over. */
  videoUrl?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * A file or link a presenter has handed in. Each is its own record and none is replaced, so
 * they make a history, and two presenters adding at once cannot lose one.
 */
export interface PresentationMaterial {
  materialId: string;
  eventId: string;
  presentationId: string;
  kind: "file" | "link";
  name: string;
  /** A link's address, or a file's private storage reference. */
  value: string;
  addedBy: string;
  addedAt: string;
}

/** What someone sent through the website's proposal form, and where organizers have got with it. */
export interface Proposal {
  proposalId: string;
  /** The person it came from: an existing record with that email, or a contact made for them. */
  userId: string;
  /** As typed. The form never changes an existing record, so these can differ from it. */
  name: string;
  email: string;
  phone: string;
  occupation?: string;
  company?: string;
  heardFrom?: (typeof heardFromChoices)[number];
  heardFromOther?: string;
  title: string;
  topic?: string;
  /** "What's the point?" */
  takeaway: string;
  imagesDeadline: (typeof imagesDeadlineChoices)[number];
  rehearsals: (typeof rehearsalChoices)[number];
  status: ProposalStatus;
  /** The task to review it and follow up. */
  taskId: string;
  submittedAt: string;
  updatedAt: string;
}

/** Whether the website's form is being taken. With no record, it is. */
export interface ProposalIntake {
  open: boolean;
  /** Counts reopenings. The limits on everyone together start afresh with each. */
  epoch: number;
  /** Why it was last closed or reopened. */
  reason: "organizer" | "hourly_limit" | "daily_limit";
  changedAt: string;
  /** The organizer who did it. Absent when it closed itself. */
  changedBy?: string;
}
