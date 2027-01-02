import { releaseExpiredOrganizers } from "../features/app/handover";
import { requestMailingListChoices } from "../features/app/mailing-lists";
import { requestVideoDetails } from "../features/app/presentations";
import { refreshRsvpTasks } from "../features/app/rsvp";
import { createNotificationService } from "../features/notifications/service";
import { createNotificationDeliveryService } from "../features/notifications/delivery";
import { appRepository } from "../features/data/repository";
import { fireTaskTriggers } from "../features/task-triggers/firing";

const notificationService = createNotificationService(appRepository);
const deliveryService = createNotificationDeliveryService({ repository: appRepository });

export async function processRemindersHandler() {
  // First, so that reminders go out for up-to-date tasks. A failure here is retried next run, and
  // must not hold back the rest.
  await releaseExpiredOrganizers(appRepository).catch((error) => {
    console.error("Could not release lapsed organizers' tasks", error);
  });
  await refreshRsvpTasks(appRepository);
  await requestMailingListChoices(appRepository);
  await requestVideoDetails(appRepository);
  // A failure here is retried next run, and must not hold back reminders and delivery.
  const triggered = await fireTaskTriggers(appRepository, notificationService).catch((error) => {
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
