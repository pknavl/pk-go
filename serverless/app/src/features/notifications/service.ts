import { participants, rsvpSessions, sessionStart } from "../app/rsvp";
import { computeReminderSchedule } from "../domain/task-templates";
import { makeId } from "../../shared/ids";
import { nowIso } from "../../shared/time";
import { canUseSlack, isLiveGrant } from "../auth/access";
import type { AppRepository } from "../data/repository";
import {
  GENERAL_EVENT_ID,
  type AppRequestContext,
  EventRecord,
  Grant,
  NotificationChannel,
  NotificationDelivery,
  Role,
  SessionRecord,
  PresentationTemplate,
  TaskRecord,
  User
} from "../domain/types";

/** As people read it. The show's own session goes by the show's name. */
function sessionName(kind: SessionRecord["kind"]): string {
  const text = kind === "event" ? "PechaKucha Night" : kind.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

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

  // Nothing is sent on a channel that is turned off, even when that leaves none.
  return channels;
}

async function queueNotifications(input: {
  repository: AppRepository;
  users: User[];
  notificationType: string;
  /** What the notification is about. An event reminder has no task. */
  task: { taskId?: string; eventId: string };
  message: string;
  allowedChannels?: NotificationChannel[];
  dedupeKey?: string;
}) {
  // Delivery would skip them anyway, so nothing is queued in the first place.
  for (const user of input.users.filter((entry) => entry.status !== "deactivated")) {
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
      .filter(
        (grant) =>
          isLiveGrant(grant) && includesRoleForEvent(grant, input.eventId, input.eligibleRoles)
      )
      .map((grant) => grant.userId)
  );

  return users.filter((user) => user.status === "active" && recipientIds.has(user.userId));
}

function isoDay(value: string): string {
  return value.slice(0, 10);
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

type Attendees = Awaited<ReturnType<typeof participants>>;

export function summarizeRehearsalSession(input: {
  event: EventRecord;
  session: SessionRecord;
  attendees: Attendees;
  displayNames?: Record<string, string>;
  timeFormat?: "12h" | "24h";
}): RehearsalSessionSummary {
  let yes = 0;
  let maybe = 0;
  let no = 0;
  let pending = 0;
  const dietary: string[] = [];

  const nameFor = (userId: string) => input.displayNames?.[userId] ?? userId;

  for (const [userId, { rsvps, dietaryRestrictions }] of input.attendees) {
    const value = (rsvps as Record<string, string>)[input.session.sessionId];
    if (value === "no") {
      no += 1;
      continue;
    }
    if (value === "yes") {
      yes += 1;
    } else if (value === "maybe") {
      maybe += 1;
    } else {
      pending += 1;
      continue;
    }
    if (dietaryRestrictions) {
      dietary.push(`${nameFor(userId)}: ${dietaryRestrictions}`);
    }
  }

  const message = [
    `${input.session.kind.startsWith("rehearsal") ? "Rehearsal" : "RSVP"} summary: ${input.event.name} / ${sessionName(input.session.kind)}`,
    `When: ${formatWhen(input.session.date, input.timeFormat)}`,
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
  attendees: Attendees;
  displayNames?: Record<string, string>;
  timeFormat?: "12h" | "24h";
}): string {
  return summarizeRehearsalSession(input).message;
}

async function queueRehearsalSummary(input: {
  repository: AppRepository;
  event: EventRecord;
  session: SessionRecord;
  attendees: Attendees;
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
    title: `Rehearsal summary for ${sessionName(input.session.kind)}`,
    assigneeIds: [],
    eligibleRoles: ["organizer"],
    assignmentMode: "assigned",
    reminderPolicy: "default",
    status: "open",
    visibility: "eligible_and_organizers",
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

  // One at a time, because each person reads the time in their own format.
  for (const user of recipients) {
    await queueNotifications({
      repository: input.repository,
      users: [user],
      notificationType: "rehearsal_summary",
      task,
      message: buildRehearsalSummaryMessage({
        ...input,
        displayNames,
        timeFormat: user.appearance?.timeFormat
      }),
      allowedChannels: ["slack"],
      dedupeKey:
        input.trigger === "daily"
          ? `rehearsal-summary:${input.session.sessionId}:${isoDay(input.session.date)}`
          : undefined
    });
  }

  const afterCounts = await Promise.all(
    recipients.map((user) =>
      input.repository.listNotificationsForUser(user.userId).then((items) => items.length)
    )
  );

  return afterCounts.reduce((sum, count, index) => sum + (count - (beforeCounts[index] ?? 0)), 0);
}

/** The organization is in Asheville. A bare date is stored as midnight or noon UTC and read back so. */
function formatWhen(value: string, timeFormat: "12h" | "24h" | undefined): string {
  const dateOnly = /^\d{4}-\d{2}-\d{2}(T(00|12):00:00(\.000)?Z)?$/.test(value);
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "full",
    ...(dateOnly
      ? { timeZone: "UTC" }
      : {
          timeStyle: "short",
          hourCycle: timeFormat === "24h" ? "h23" : "h12",
          timeZone: "America/New_York"
        })
  }).format(new Date(value));
}

export interface NotificationService {
  /** Reminds people the day before each gathering, unless they have said they aren't going. */
  dispatchEventReminders(now?: string): Promise<{ queuedNotificationCount: number }>;
  queueAssignmentNotifications(
    context: AppRequestContext | undefined,
    task: TaskRecord
  ): Promise<void>;
  queuePresenterSubmissionNotifications(
    context: AppRequestContext,
    taskEventId: string,
    message: string
  ): Promise<void>;
  /** Tells everyone who could claim a task that it is there. */
  queueNewTaskNotifications(task: TaskRecord, message: string): Promise<void>;
  /** Tells every organizer that the website's proposal form has closed itself. */
  queueProposalsClosedNotifications(message: string): Promise<void>;
  queuePresenterTemplateNotification(
    context: AppRequestContext,
    event: EventRecord,
    template: PresentationTemplate,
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

    async queueNewTaskNotifications(task, message) {
      await queueNotifications({
        repository,
        users: await recipientsForEligibleRoles({
          repository,
          eventId: task.eventId,
          eligibleRoles: task.eligibleRoles
        }),
        notificationType: "task_created",
        task,
        message
      });
    },

    async queueProposalsClosedNotifications(message) {
      await queueNotifications({
        repository,
        users: await recipientsForEligibleRoles({
          repository,
          eventId: GENERAL_EVENT_ID,
          eligibleRoles: ["organizer"]
        }),
        notificationType: "proposals_closed",
        task: { eventId: GENERAL_EVENT_ID },
        message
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

    async queuePresenterTemplateNotification(context, event, template, user) {
      if (user.status !== "active") {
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
        subjectUserId: user.userId,
        createdAt: nowIso(),
        createdBy: context.actor.userId,
        updatedAt: nowIso()
      };

      const message = [
        `Your PechaKucha presentation template for ${event.name} is ready.`,
        `File: ${template.fileName}`,
        `Collaborate here (anyone with the link can edit): ${template.url}`,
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

      const sessions = rsvpSessions(await repository.listSessionsForEvent(eventId)).filter(
        (session) =>
          (input.includeAllDates === true || isoDay(session.date) === isoDay(nowIso())) &&
          (input.sessionIds == null || input.sessionIds.includes(session.sessionId))
      );
      const attendees = await participants(repository, eventId);
      let queuedNotificationCount = 0;

      for (const session of sessions) {
        queuedNotificationCount += await queueRehearsalSummary({
          repository,
          event,
          session,
          attendees,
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

      const sessions = rsvpSessions(await repository.listSessionsForEvent(eventId));
      if (sessions.length === 0) {
        return [];
      }

      const attendees = await participants(repository, eventId);
      const users = await repository.listUsers();
      const displayNames = Object.fromEntries(users.map((user) => [user.userId, user.displayName]));

      return sessions
        .map((session) => summarizeRehearsalSession({ event, session, attendees, displayNames }))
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
          message: `${overdue ? "Overdue" : "Reminder"}: ${task.title}`,
          // One per scheduled time, so that a repeated or overlapping run does not send it again.
          dedupeKey: `task-reminder:${task.taskId}:${task.nextReminderAt}`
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
          // Worked out from the clock, so a time that has already passed is never scheduled.
          ...computeReminderSchedule(task.dueDate, now),
          updatedAt: nowIso()
        });
      }

      return {
        processedTaskCount: dueTasks.length,
        queuedNotificationCount
      };
    },

    async dispatchEventReminders(now = nowIso()) {
      const dayAhead = new Date(Date.parse(now) + 24 * 60 * 60 * 1000).toISOString();
      let queuedNotificationCount = 0;

      for (const event of await repository.listEvents()) {
        if (event.archivedAt || event.status === "cancelled") {
          continue;
        }

        const soon = rsvpSessions(await repository.listSessionsForEvent(event.eventId)).filter(
          (session) => sessionStart(session) > now && sessionStart(session) <= dayAhead
        );
        if (soon.length === 0) {
          continue;
        }

        const people = await participants(repository, event.eventId);
        const users = (await repository.listUsers()).filter((user) => user.status === "active");

        for (const session of soon) {
          const recipients = users.filter((user) => {
            const person = people.get(user.userId);
            const answer = (person?.rsvps as Record<string, string> | undefined)?.[
              session.sessionId
            ];
            return person !== undefined && answer !== "no";
          });
          const name =
            session.kind === "event"
              ? event.name
              : `${session.kind.replace(/_/g, " ")} for ${event.name}`;

          for (const user of recipients) {
            const before = (await repository.listNotificationsForUser(user.userId)).length;
            await queueNotifications({
              repository,
              users: [user],
              notificationType: "event_reminder",
              task: { eventId: event.eventId },
              message: `Reminder: ${name}, ${formatWhen(session.date, user.appearance?.timeFormat)}`,
              // The date is part of the key, so a rescheduled gathering is announced again.
              dedupeKey: `event-reminder:${session.sessionId}:${session.date}`
            });
            queuedNotificationCount +=
              (await repository.listNotificationsForUser(user.userId)).length - before;
          }
        }
      }

      return { queuedNotificationCount };
    },

    async dispatchUpcomingRehearsalSummaries(now = nowIso()) {
      const events = await repository.listEvents();
      let processedSessionCount = 0;
      let queuedNotificationCount = 0;

      for (const event of events) {
        const sessions = rsvpSessions(await repository.listSessionsForEvent(event.eventId)).filter(
          (session) => isoDay(session.date) === isoDay(now)
        );
        if (sessions.length === 0) {
          continue;
        }

        const attendees = await participants(repository, event.eventId);
        for (const session of sessions) {
          processedSessionCount += 1;
          queuedNotificationCount += await queueRehearsalSummary({
            repository,
            event,
            session,
            attendees,
            trigger: "daily"
          });
        }
      }

      return { processedSessionCount, queuedNotificationCount };
    }
  };
}
