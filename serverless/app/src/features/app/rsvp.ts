import { groupBy } from "../../shared/group-by";
import { isLiveGrant } from "../auth/access";
import type { AppRepository } from "../data/repository";
import { ensureMainSession, findMainSession } from "./main-session";
import { taskActions } from "../domain/task-actions";
import { computeReminderSchedule } from "../domain/task-templates";
import type {
  EventRecord,
  PresenterOnEvent,
  SessionRecord,
  TaskRecord,
  TaskStatus
} from "../domain/types";
import { makeId } from "../../shared/ids";
import { addDays, nowIso } from "../../shared/time";

export const rsvpTemplateId = "presenter-rsvp-rehearsals";

const openStatuses: TaskStatus[] = ["open", "claimed", "in_progress"];

/** A session stored as a bare date, or at midnight or noon UTC, lasts until the end of that day. */
export function sessionStart(session: SessionRecord): string {
  return /^\d{4}-\d{2}-\d{2}(T(00|12):00:00(\.000)?Z)?$/.test(session.date)
    ? addDays(`${session.date.slice(0, 10)}T00:00:00.000Z`, 1)
    : new Date(session.date).toISOString();
}

/** The gatherings that ask for RSVPs, soonest first. */
export function rsvpSessions(sessions: SessionRecord[]): SessionRecord[] {
  return sessions
    .filter((session) => session.rsvpEnabled !== false)
    .sort((left, right) => sessionStart(left).localeCompare(sessionStart(right)));
}

/** Every gathering that asks for RSVPs, marking those it is too late to answer. */
export async function datedRsvpSessions(repository: AppRepository, eventId: string) {
  const now = nowIso();
  return rsvpSessions(await repository.listSessionsForEvent(eventId)).map((session) => ({
    ...session,
    passed: sessionStart(session) <= now
  }));
}

export async function upcomingRsvpSessions(repository: AppRepository, eventId: string) {
  return (await datedRsvpSessions(repository, eventId)).filter((session) => !session.passed);
}

/**
 * Confirmed presenters and active organizers, with what each has answered. A presenter is
 * taken to be coming to the event night.
 */
export async function participants(repository: AppRepository, eventId: string) {
  const [presenters, grants, responses, night] = await Promise.all([
    repository.listPresentersForEvent(eventId),
    repository.listAllGrants(),
    repository.listEventRsvps(eventId),
    findMainSession(repository, eventId)
  ]);
  // Each read by its key: a list of everyone can lag behind, and someone missing from it would
  // have their RSVP task deleted.
  const userIds = new Set([
    ...presenters.map((presenter) => presenter.userId),
    ...grants.filter((grant) => grant.kind === "org").map((grant) => grant.userId)
  ]);
  const users = (
    await Promise.all([...userIds].map((userId) => repository.findUserById(userId)))
  ).flatMap((user) => user ?? []);
  const answers = new Map<
    string,
    {
      role: "presenter" | "organizer";
      /** Contacts have no account to sign in with, so there is nothing to ask of them yet. */
      hasAccount: boolean;
      rsvps: object;
      dietaryRestrictions?: string;
    }
  >();
  const profile = new Map(users.map((user) => [user.userId, user.dietaryRestrictions]));

  const active = new Set(users.filter((u) => u.status === "active").map((u) => u.userId));
  const deactivated = new Set(users.filter((u) => u.status === "deactivated").map((u) => u.userId));
  for (const grant of grants) {
    const organizer = grant.role === "organizer" || grant.role === "admin";
    if (grant.kind === "org" && organizer && isLiveGrant(grant) && active.has(grant.userId)) {
      const response = responses.find((entry) => entry.userId === grant.userId);
      answers.set(grant.userId, {
        role: "organizer",
        hasAccount: true,
        rsvps: response?.rsvpBySession ?? {},
        dietaryRestrictions: profile.get(grant.userId) ?? response?.dietaryRestrictions
      });
    }
  }

  // An organizer who is also presenting answers once, as a presenter.
  for (const presenter of presenters) {
    if (isTakingPart(presenter) && !deactivated.has(presenter.userId)) {
      answers.set(presenter.userId, {
        role: "presenter",
        hasAccount: active.has(presenter.userId),
        rsvps: {
          ...presenter.rsvpBySession,
          ...(night ? { [night.sessionId]: "yes" } : {})
        },
        dietaryRestrictions: profile.get(presenter.userId) ?? presenter.dietaryRestrictions
      });
    }
  }

  return answers;
}

export function isTakingPart(presenter: PresenterOnEvent): boolean {
  return presenter.pipelineStatus === "confirmed";
}

async function save(
  repository: AppRepository,
  actorUserId: string,
  task: TaskRecord,
  before?: TaskRecord
) {
  await repository.saveTask(task);
  await repository.saveAudit({
    auditId: makeId("audit"),
    actorUserId,
    entityType: "Task",
    entityId: task.taskId,
    action: before ? "update" : "create",
    before,
    after: task,
    timestamp: nowIso(),
    requestContext: { source: "app" }
  });
}

/**
 * Keeps one RSVP task per person covering the sessions they have yet to answer. A session
 * added after they have answered gets a new task. Safe to call repeatedly.
 */
export async function syncRsvpTasks(
  repository: AppRepository,
  actorUserId: string,
  event: EventRecord
): Promise<void> {
  if (event.archivedAt || event.status === "cancelled") {
    return;
  }

  await ensureMainSession(repository, actorUserId, event);
  const sessions = rsvpSessions(await repository.listSessionsForEvent(event.eventId));
  const upcoming = await upcomingRsvpSessions(repository, event.eventId);
  const tasks = (await repository.listTasksForEvent(event.eventId)).filter(
    (task) => task.templateId === rsvpTemplateId
  );

  const people = new Map(
    [...(await participants(repository, event.eventId))].filter(([, person]) => person.hasAccount)
  );
  // Someone no longer taking part, a presenter who declined for instance, has nothing to answer.
  for (const task of tasks) {
    if (openStatuses.includes(task.status) && !people.has(task.subjectUserId ?? "")) {
      await repository.deleteTask(task.taskId, event.eventId);
    }
  }

  for (const [userId, { role, rsvps }] of people) {
    const answered = (sessionId: string) => Boolean((rsvps as Record<string, string>)[sessionId]);
    const mine = tasks.filter((task) => task.subjectUserId === userId);
    const open = mine.find((task) => openStatuses.includes(task.status));
    const dismissed = new Set(
      mine.filter((task) => task.status === "dismissed").flatMap((task) => task.sessionIds ?? [])
    );
    const unanswered = upcoming
      .map((session) => session.sessionId)
      .filter((sessionId) => !answered(sessionId) && !dismissed.has(sessionId));
    // A completed task comes back if one of its answers has since been cleared.
    const reopened = open
      ? undefined
      : mine.find(
          (task) =>
            task.status === "completed" && task.sessionIds?.some((id) => unanswered.includes(id))
        );
    const current = open ?? reopened;

    if (!current && unanswered.length === 0) {
      continue;
    }

    const covered = new Set([...(current?.sessionIds ?? []), ...unanswered]);
    // In date order, and without any session that has since been removed.
    const sessionIds = sessions.map((session) => session.sessionId).filter((id) => covered.has(id));
    const pending = upcoming.filter((session) => unanswered.includes(session.sessionId));
    let status: TaskStatus = current && !reopened ? current.status : "open";

    const answeredAny = sessionIds.some(answered);
    if (
      taskActions.rsvp.isComplete({ rsvp: { awaiting: pending.length, answered: answeredAny } })
    ) {
      status = "completed";
    } else if (pending.length === 0) {
      if (sessionIds.length === 0 && current) {
        // There is no session left for it to be about.
        await repository.deleteTask(current.taskId, event.eventId);
      }
      // Otherwise its sessions have passed, so it has expired.
      continue;
    }

    const deadline = pending
      .map((session) => session.presenterRsvpDeadline ?? sessionStart(session))
      .sort()[0];
    const overridden = current?.calculatedDueDate === deadline && deadline !== undefined;
    const dueDate = overridden ? current?.dueDate : (deadline ?? current?.dueDate);
    const last = pending.at(-1);
    const expiresAt = last ? sessionStart(last) : current?.expiresAt;
    const completed = status === "completed";

    const next: TaskRecord = {
      ...(current ?? {
        // Predictable, so that simultaneous runs cannot create two.
        taskId: `task_rsvp_${event.eventId}_${userId}_${sessionIds[0]}`,
        eventId: event.eventId,
        title: "RSVP",
        description: "Say which of this event's sessions you will attend.",
        templateId: rsvpTemplateId,
        actionType: "rsvp",
        generatorId: `generator:${rsvpTemplateId}`,
        assigneeIds: [userId],
        eligibleRoles: [role],
        assignmentMode: "assigned",
        reminderPolicy: "default",
        subjectUserId: userId,
        visibility: "subject_and_organizers",
        createdAt: nowIso(),
        createdBy: actorUserId
      }),
      status,
      sessionIds,
      dueDate,
      calculatedDueDate: overridden ? deadline : undefined,
      expiresAt,
      completedAt: completed ? (current?.completedAt ?? nowIso()) : undefined,
      completedBy: completed ? (current?.completedBy ?? userId) : undefined,
      updatedAt: current?.updatedAt ?? nowIso()
    };

    const needsSchedule =
      status === "open" &&
      (next.dueDate !== current?.dueDate ||
        (!next.nextReminderAt && Boolean(computeReminderSchedule(dueDate).nextReminderAt)));
    if (needsSchedule) {
      Object.assign(next, computeReminderSchedule(dueDate));
    }

    if (current && JSON.stringify(current) === JSON.stringify(next)) {
      continue;
    }

    await save(repository, actorUserId, { ...next, updatedAt: nowIso() }, current);
  }
}

/** Run on a schedule: sessions pass, and organizers join, without anyone editing the event. */
export async function refreshRsvpTasks(repository: AppRepository): Promise<void> {
  const sessions = groupBy(await repository.listSessions(), (session) => session.eventId);
  const now = nowIso();

  for (const event of await repository.listEvents()) {
    let own = sessions.get(event.eventId) ?? [];
    if (!event.archivedAt && !own.some((session) => session.kind === "event")) {
      await ensureMainSession(repository, "system", event);
      own = await repository.listSessionsForEvent(event.eventId);
    }
    if (rsvpSessions(own).some((session) => sessionStart(session) > now)) {
      await syncRsvpTasks(repository, "system", event);
    }
  }
}
