import type { AppRepository } from "../data/repository";
import { computeReminderSchedule, computeTaskExpiry } from "../domain/task-templates";
import type { TaskRecord } from "../domain/types";
import { addDays, nowIso } from "../../shared/time";

export const mailingListTemplateId = "presenter-mailing-lists";

/** How long after a night its presenters are still asked, so that old events stay quiet. */
const ASK_FOR_DAYS = 30;

/** Run on a schedule: once a night is over, asks its presenters about lists they aren't on. */
export async function requestMailingListChoices(
  repository: AppRepository,
  now = nowIso()
): Promise<void> {
  const earliest = addDays(now, -ASK_FOR_DAYS);

  for (const event of await repository.listEvents()) {
    const over = computeTaskExpiry(event);
    if (event.status === "cancelled" || event.archivedAt || over > now || over < earliest) {
      continue;
    }

    const tasks = await repository.listTasksForEvent(event.eventId);
    for (const presenter of await repository.listPresentersForEvent(event.eventId)) {
      const { userId } = presenter;
      if (presenter.pipelineStatus !== "confirmed") {
        continue;
      }
      // Asked once: a finished or dismissed task counts.
      if (
        tasks.some(
          (task) => task.templateId === mailingListTemplateId && task.subjectUserId === userId
        )
      ) {
        continue;
      }

      const user = await repository.findUserById(userId);
      const chosen = user?.mailingListPreferences;
      if (user?.status !== "active" || (chosen?.general && chosen.presenterAlumni)) {
        continue;
      }

      const dueDate = addDays(now, 14);
      const task: TaskRecord = {
        // Predictable, so that simultaneous runs cannot create two.
        taskId: `task_mailing_${event.eventId}_${userId}`,
        eventId: event.eventId,
        title: "Choose your mailing lists",
        description: "Thanks for presenting! Tell us which emails you'd like, then save.",
        templateId: mailingListTemplateId,
        generatorId: `generator:${mailingListTemplateId}`,
        assigneeIds: [userId],
        eligibleRoles: ["presenter"],
        assignmentMode: "assigned",
        reminderPolicy: "default",
        status: "open",
        subjectUserId: userId,
        visibility: "subject_and_organizers",
        verificationKind: "self_attest",
        targetAnchor: "mailing-lists",
        dueDate,
        ...computeReminderSchedule(dueDate, now),
        createdAt: now,
        createdBy: "system",
        updatedAt: now
      };
      await repository.saveTask(task);
    }
  }
}
