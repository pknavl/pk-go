import { makeId } from "../../shared/ids";
import { addDays, nowIso } from "../../shared/time";
import { canUseSlack } from "../auth/access";
import type { AppRepository } from "../data/repository";
import type {
  AppRequestContext,
  EventRecord,
  Grant,
  NotificationChannel,
  NotificationDelivery,
  PresenterOnEvent,
  Role,
  SessionRecord,
  TaskRecord,
  User
} from "../domain/types";

const reminderOffsetsInDays = [-7, -2, 0, 1, 3];

function isChannelEnabled(user: User, channel: NotificationChannel): boolean {
  const configured = user.notificationPreferences?.channels?.[channel];
  return configured === false ? false : true;
}

async function channelsForUser(
  repository: AppRepository,
  user: User,
  allowedChannels?: NotificationChannel[]
): Promise<NotificationChannel[]> {
  const grants = await repository.listGrantsForUser(user.userId);
  const allowSlack = canUseSlack(user, grants);
  const channels: NotificationChannel[] = [];
  if (
    (!allowedChannels || allowedChannels.includes("slack")) &&
    allowSlack &&
    user.slackUserId &&
    user.slackVerifiedAt &&
    isChannelEnabled(user, "slack")
  ) {
    channels.push("slack");
  }
  if (
    (!allowedChannels || allowedChannels.includes("email")) &&
    user.email &&
    isChannelEnabled(user, "email")
  ) {
    channels.push("email");
  }
  if (
    (!allowedChannels || allowedChannels.includes("sms")) &&
    user.phone &&
    user.phoneConfirmedAt &&
    isChannelEnabled(user, "sms")
  ) {
    channels.push("sms");
  }

  if (channels.length > 0) {
    return channels;
  }

  if (!allowedChannels || allowedChannels.includes("email")) {
    return ["email"];
  }

  return [];
}

function nextReminderAfter(
  dueDate: string | undefined,
  currentStepIndex: number | undefined
): string | undefined {
  if (!dueDate) {
    return undefined;
  }

  const nextIndex = (currentStepIndex ?? 0) + 1;
  const offset = reminderOffsetsInDays[nextIndex];
  if (offset == null) {
    return undefined;
  }

  return addDays(dueDate, offset);
}

async function queueNotifications(input: {
  repository: AppRepository;
  users: User[];
  notificationType: string;
  task: TaskRecord;
  message: string;
  allowedChannels?: NotificationChannel[];
  dedupeKey?: string;
}) {
  for (const user of input.users) {
    for (const channel of await channelsForUser(input.repository, user, input.allowedChannels)) {
      if (input.dedupeKey) {
        const existing = await input.repository.listNotificationsForUser(user.userId);
        if (
          existing.some(
            (notification) =>
              notification.channel === channel && notification.dedupeKey === input.dedupeKey
          )
        ) {
          continue;
        }
      }

      const now = nowIso();
      const notification: NotificationDelivery = {
        notificationId: makeId("notification"),
        userId: user.userId,
        channel,
        notificationType: input.notificationType,
        dedupeKey: input.dedupeKey,
        state: "queued",
        taskId: input.task.taskId,
        eventId: input.task.eventId,
        message: input.message,
        attemptCount: 0,
        createdAt: now,
        updatedAt: now
      };

      await input.repository.saveNotification(notification);
    }
  }
}

function includesRoleForEvent(grant: Grant, eventId: string, roles: Role[]): boolean {
  if (grant.kind === "org") {
    return roles.includes("organizer") && (grant.role === "organizer" || grant.role === "admin");
  }

  if (grant.kind === "event" && grant.eventId === eventId) {
    return roles.includes(grant.role);
  }

  if (grant.kind === "standing" && grant.role === "volunteer") {
    return roles.includes("volunteer");
  }

  return false;
}

async function recipientsForEligibleRoles(input: {
  repository: AppRepository;
  eventId: string;
  eligibleRoles: Role[];
}): Promise<User[]> {
  const users = await input.repository.listUsers();
  const grants = await input.repository.listAllGrants();

  const recipientIds = new Set(
    grants
      .filter((grant) => includesRoleForEvent(grant, input.eventId, input.eligibleRoles))
      .map((grant) => grant.userId)
  );

  return users.filter((user) => user.status === "active" && recipientIds.has(user.userId));
}

function isoDay(value: string): string {
  return value.slice(0, 10);
}

function activePresenters(presenters: PresenterOnEvent[]): PresenterOnEvent[] {
  return presenters.filter(
    (presenter) =>
      presenter.pipelineStatus === "invited" || presenter.pipelineStatus === "confirmed"
  );
}

export interface RehearsalSessionSummary {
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

export function summarizeRehearsalSession(input: {
  event: EventRecord;
  session: SessionRecord;
  presenters: PresenterOnEvent[];
  displayNames?: Record<string, string>;
}): RehearsalSessionSummary {
  let yes = 0;
  let maybe = 0;
  let no = 0;
  let pending = 0;
  const dietary: string[] = [];

  const nameFor = (userId: string) => input.displayNames?.[userId] ?? userId;

  for (const presenter of activePresenters(input.presenters)) {
    const value = presenter.rsvpBySession?.[input.session.sessionId];
    if (value === "yes") {
      yes += 1;
      if (presenter.dietaryRestrictions) {
        dietary.push(`${nameFor(presenter.userId)}: ${presenter.dietaryRestrictions}`);
      }
      continue;
    }

    if (value === "maybe") {
      maybe += 1;
      if (presenter.dietaryRestrictions) {
        dietary.push(`${nameFor(presenter.userId)}: ${presenter.dietaryRestrictions}`);
      }
      continue;
    }

    if (value === "no") {
      no += 1;
      continue;
    }

    pending += 1;
  }

  const message = [
    `Rehearsal summary: ${input.event.name} / ${input.session.kind}`,
    `When: ${input.session.date}`,
    `RSVP: yes ${yes}, maybe ${maybe}, no ${no}, pending ${pending}`,
    `Dietary: ${dietary.length > 0 ? dietary.join("; ") : "none reported"}`
  ].join("\n");

  return {
    sessionId: input.session.sessionId,
    eventId: input.event.eventId,
    kind: input.session.kind,
    date: input.session.date,
    counts: { yes, maybe, no, pending },
    dietary,
    message
  };
}

function buildRehearsalSummaryMessage(input: {
  event: EventRecord;
  session: SessionRecord;
  presenters: PresenterOnEvent[];
  displayNames?: Record<string, string>;
}): string {
  return summarizeRehearsalSession(input).message;
}

async function queueRehearsalSummary(input: {
  repository: AppRepository;
  event: EventRecord;
  session: SessionRecord;
  presenters: PresenterOnEvent[];
  trigger: "daily" | "rsvp_update";
  context?: AppRequestContext;
}): Promise<number> {
  const recipients = await recipientsForEligibleRoles({
    repository: input.repository,
    eventId: input.event.eventId,
    eligibleRoles: ["organizer"]
  });

  const task: TaskRecord = {
    taskId: `rehearsal-summary:${input.session.sessionId}:${input.trigger}`,
    eventId: input.event.eventId,
    title: `Rehearsal summary for ${input.session.kind}`,
    assigneeIds: [],
    eligibleRoles: ["organizer"],
    assignmentMode: "assigned",
    reminderPolicy: "default",
    status: "open",
    visibility: "eligible_and_organizers",
    verificationKind: "self_attest",
    createdAt: nowIso(),
    createdBy: input.context?.actor.userId ?? "system",
    updatedAt: nowIso()
  };

  const beforeCounts = await Promise.all(
    recipients.map((user) =>
      input.repository.listNotificationsForUser(user.userId).then((items) => items.length)
    )
  );

  const allUsers = await input.repository.listUsers();
  const displayNames = Object.fromEntries(allUsers.map((user) => [user.userId, user.displayName]));

  await queueNotifications({
    repository: input.repository,
    users: recipients,
    notificationType: "rehearsal_summary",
    task,
    message: buildRehearsalSummaryMessage({ ...input, displayNames }),
    allowedChannels: ["slack"],
    dedupeKey:
      input.trigger === "daily"
        ? `rehearsal-summary:${input.session.sessionId}:${isoDay(input.session.date)}`
        : undefined
  });

  const afterCounts = await Promise.all(
    recipients.map((user) =>
      input.repository.listNotificationsForUser(user.userId).then((items) => items.length)
    )
  );

  return afterCounts.reduce((sum, count, index) => sum + (count - (beforeCounts[index] ?? 0)), 0);
}

export interface NotificationService {
  queueAssignmentNotifications(context: AppRequestContext, task: TaskRecord): Promise<void>;
  queuePresenterSubmissionNotifications(
    context: AppRequestContext,
    taskEventId: string,
    message: string
  ): Promise<void>;
  queuePresenterTemplateNotification(
    context: AppRequestContext,
    event: EventRecord,
    presenter: PresenterOnEvent,
    user: User
  ): Promise<{ queuedNotificationCount: number }>;
  queueRehearsalSummaryNotifications(
    context: AppRequestContext,
    eventId: string,
    input?: { sessionIds?: string[]; includeAllDates?: boolean }
  ): Promise<{ processedSessionCount: number; queuedNotificationCount: number }>;
  previewRehearsalSummaries(eventId: string): Promise<RehearsalSessionSummary[]>;
  dispatchDueReminders(
    now?: string
  ): Promise<{ processedTaskCount: number; queuedNotificationCount: number }>;
  dispatchUpcomingRehearsalSummaries(
    now?: string
  ): Promise<{ processedSessionCount: number; queuedNotificationCount: number }>;
}

export function createNotificationService(repository: AppRepository): NotificationService {
  return {
    async queueAssignmentNotifications(_context, task) {
      if (task.assigneeIds.length === 0) {
        return;
      }

      const users = await Promise.all(
        task.assigneeIds.map((userId) => repository.findUserById(userId))
      );
      const recipients = users.filter((user): user is User =>
        Boolean(user && user.status === "active")
      );

      await queueNotifications({
        repository,
        users: recipients,
        notificationType: "task_assigned",
        task,
        message: `Task assigned: ${task.title}`
      });
    },

    async queuePresenterSubmissionNotifications(context, taskEventId, message) {
      const users = await recipientsForEligibleRoles({
        repository,
        eventId: taskEventId,
        eligibleRoles: ["organizer"]
      });

      const task: TaskRecord = {
        taskId: makeId("task-notify"),
        eventId: taskEventId,
        title: message,
        assigneeIds: [],
        eligibleRoles: ["organizer"],
        assignmentMode: "assigned",
        reminderPolicy: "default",
        status: "open",
        visibility: "eligible_and_organizers",
        verificationKind: "self_attest",
        createdAt: nowIso(),
        createdBy: context.actor.userId,
        updatedAt: nowIso()
      };

      await queueNotifications({
        repository,
        users,
        notificationType: "presenter_submission_complete",
        task,
        message
      });
    },

    async queuePresenterTemplateNotification(context, event, presenter, user) {
      if (user.status !== "active" || !presenter.oneDriveTemplateUrl) {
        return { queuedNotificationCount: 0 };
      }

      const task: TaskRecord = {
        taskId: `onedrive-template:${event.eventId}:${user.userId}`,
        eventId: event.eventId,
        title: "Presentation template ready",
        assigneeIds: [user.userId],
        eligibleRoles: ["presenter"],
        assignmentMode: "assigned",
        reminderPolicy: "default",
        status: "open",
        visibility: "subject_and_organizers",
        verificationKind: "self_attest",
        subjectUserId: user.userId,
        createdAt: nowIso(),
        createdBy: context.actor.userId,
        updatedAt: nowIso()
      };

      const message = [
        `Your PechaKucha presentation template for ${event.name} is ready.`,
        presenter.oneDriveTemplateFileName
          ? `File: ${presenter.oneDriveTemplateFileName}`
          : undefined,
        `Collaborate here (anyone with the link can edit): ${presenter.oneDriveTemplateUrl}`,
        "Build your 20 slides right in this shared document and it will be picked up for show night."
      ]
        .filter(Boolean)
        .join("\n");

      const before = (await repository.listNotificationsForUser(user.userId)).length;
      await queueNotifications({
        repository,
        users: [user],
        notificationType: "presentation_template_ready",
        task,
        message,
        dedupeKey: `onedrive-template:${event.eventId}:${user.userId}`
      });
      const after = (await repository.listNotificationsForUser(user.userId)).length;

      return { queuedNotificationCount: after - before };
    },

    async queueRehearsalSummaryNotifications(context, eventId, input = {}) {
      const event = await repository.findEventById(eventId);
      if (!event) {
        return { processedSessionCount: 0, queuedNotificationCount: 0 };
      }

      const sessions = (await repository.listSessionsForEvent(eventId)).filter(
        (session) =>
          session.kind.startsWith("rehearsal") &&
          (input.includeAllDates === true || isoDay(session.date) === isoDay(nowIso())) &&
          (input.sessionIds == null || input.sessionIds.includes(session.sessionId))
      );
      const presenters = await repository.listPresentersForEvent(eventId);
      let queuedNotificationCount = 0;

      for (const session of sessions) {
        queuedNotificationCount += await queueRehearsalSummary({
          repository,
          event,
          session,
          presenters,
          trigger: "rsvp_update",
          context
        });
      }

      return {
        processedSessionCount: sessions.length,
        queuedNotificationCount
      };
    },

    async previewRehearsalSummaries(eventId) {
      const event = await repository.findEventById(eventId);
      if (!event) {
        return [];
      }

      const sessions = (await repository.listSessionsForEvent(eventId)).filter((session) =>
        session.kind.startsWith("rehearsal")
      );
      if (sessions.length === 0) {
        return [];
      }

      const presenters = await repository.listPresentersForEvent(eventId);
      const users = await repository.listUsers();
      const displayNames = Object.fromEntries(users.map((user) => [user.userId, user.displayName]));

      return sessions
        .map((session) => summarizeRehearsalSession({ event, session, presenters, displayNames }))
        .sort((left, right) => left.date.localeCompare(right.date));
    },

    async dispatchDueReminders(now = nowIso()) {
      const dueTasks = await repository.listTasksNeedingReminder(now);
      let queuedNotificationCount = 0;

      for (const task of dueTasks) {
        if (task.expiresAt && task.expiresAt <= now) {
          continue;
        }

        let recipients: User[] = [];
        if (task.assigneeIds.length > 0) {
          const users = await Promise.all(
            task.assigneeIds.map((userId) => repository.findUserById(userId))
          );
          recipients = users.filter((user): user is User =>
            Boolean(user && user.status === "active")
          );
        } else {
          recipients = await recipientsForEligibleRoles({
            repository,
            eventId: task.eventId,
            eligibleRoles: task.eligibleRoles
          });
        }

        const overdue = task.dueDate ? task.dueDate < now : false;
        const notificationType = overdue ? "task_overdue" : "task_reminder";
        const beforeCounts = await Promise.all(
          recipients.map((user) =>
            repository.listNotificationsForUser(user.userId).then((items) => items.length)
          )
        );

        await queueNotifications({
          repository,
          users: recipients,
          notificationType,
          task,
          message: `${overdue ? "Overdue" : "Reminder"}: ${task.title}`
        });

        const afterCounts = await Promise.all(
          recipients.map((user) =>
            repository.listNotificationsForUser(user.userId).then((items) => items.length)
          )
        );
        queuedNotificationCount += afterCounts.reduce(
          (sum, count, index) => sum + (count - (beforeCounts[index] ?? 0)),
          0
        );

        await repository.saveTask({
          ...task,
          reminderStepIndex: (task.reminderStepIndex ?? 0) + 1,
          nextReminderAt: nextReminderAfter(task.dueDate, task.reminderStepIndex),
          updatedAt: nowIso()
        });
      }

      return {
        processedTaskCount: dueTasks.length,
        queuedNotificationCount
      };
    },

    async dispatchUpcomingRehearsalSummaries(now = nowIso()) {
      const events = await repository.listEvents();
      let processedSessionCount = 0;
      let queuedNotificationCount = 0;

      for (const event of events) {
        const sessions = (await repository.listSessionsForEvent(event.eventId)).filter(
          (session) => session.kind.startsWith("rehearsal") && isoDay(session.date) === isoDay(now)
        );
        if (sessions.length === 0) {
          continue;
        }

        const presenters = await repository.listPresentersForEvent(event.eventId);
        for (const session of sessions) {
          processedSessionCount += 1;
          queuedNotificationCount += await queueRehearsalSummary({
            repository,
            event,
            session,
            presenters,
            trigger: "daily"
          });
        }
      }

      return { processedSessionCount, queuedNotificationCount };
    }
  };
}
