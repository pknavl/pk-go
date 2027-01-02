import { releaseExpiredOrganizers } from "../features/app/handover";
import { refreshInvitationTasks } from "../features/app/invitation-tasks";
import { requestMailingListChoices } from "../features/app/mailing-lists";
import { requestVideoDetails } from "../features/app/presentations";
import { clearPotentialPresenters } from "../features/app/service";
import { refreshRsvpTasks } from "../features/app/rsvp";
import { createNotificationService } from "../features/notifications/service";
import { createNotificationDeliveryService } from "../features/notifications/delivery";
import { cachedForRun } from "../features/data/run-cache";
import { appRepository } from "../features/data/repository";
import { fireTaskTriggers } from "../features/task-triggers/firing";

export async function processRemindersHandler() {
  const repository = cachedForRun(appRepository);
  const notificationService = createNotificationService(repository);
  const deliveryService = createNotificationDeliveryService({ repository });

  // First, so that reminders go out for up-to-date tasks. A failure here is retried next run, and
  // must not hold back the rest.
  await releaseExpiredOrganizers(repository).catch((error) => {
    console.error("Could not release lapsed organizers' tasks", error);
  });
  await clearPotentialPresenters(repository).catch((error) => {
    console.error("Could not clear unconfirmed presenters from past nights", error);
  });
  await refreshInvitationTasks(repository, notificationService).catch((error) => {
    console.error("Could not refresh invitation tasks", error);
  });
  await refreshRsvpTasks(repository);
  await requestMailingListChoices(repository);
  await requestVideoDetails(repository);
  // A failure here is retried next run, and must not hold back reminders and delivery.
  const triggered = await fireTaskTriggers(repository, notificationService).catch((error) => {
    console.error("Could not fire triggered tasks", error);
    return { createdTaskCount: 0 };
  });

  const [reminders, rehearsalSummaries, eventReminders] = await Promise.all([
    notificationService.dispatchDueReminders(),
    notificationService.dispatchUpcomingRehearsalSummaries(),
    notificationService.dispatchEventReminders()
  ]);

  const delivery = await deliveryService.deliverQueuedNotifications();

  return {
    statusCode: 200,
    headers: {
      "content-type": "application/json"
    },
    body: JSON.stringify({
      ok: true,
      triggeredTaskCount: triggered.createdTaskCount,
      processedTaskCount: reminders.processedTaskCount,
      queuedReminderNotificationCount: reminders.queuedNotificationCount,
      queuedEventReminderNotificationCount: eventReminders.queuedNotificationCount,
      processedRehearsalSessionCount: rehearsalSummaries.processedSessionCount,
      queuedRehearsalNotificationCount: rehearsalSummaries.queuedNotificationCount,
      deliveryProcessedCount: delivery.processedCount,
      deliverySentCount: delivery.sentCount,
      deliveryFailedCount: delivery.failedCount,
      deliverySkippedCount: delivery.skippedCount,
      deliveryDeferredCount: delivery.deferredCount
    })
  };
}
