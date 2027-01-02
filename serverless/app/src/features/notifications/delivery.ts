import { nowIso } from "../../shared/time";
import type { AppRepository } from "../data/repository";
import type { NotificationDelivery } from "../domain/types";
import {
  createSesEmailSender,
  createSlackWebSender,
  emailAddressForUser,
  subjectForNotification,
  type EmailSender,
  type SlackSender
} from "./senders";

const MAX_DELIVERY_ATTEMPTS = 3;

export interface DeliveryResult {
  processedCount: number;
  sentCount: number;
  failedCount: number;
  skippedCount: number;
  deferredCount: number;
}

export interface NotificationDeliveryService {
  deliverQueuedNotifications(now?: string): Promise<DeliveryResult>;
}

/** Several of these waiting for one person on one channel are sent as a single message. */
const NEW_TASK_TYPES = ["task_assigned", "task_created"];

/** What actually goes out: one notification, or a summary standing for several. */
interface Message {
  notification: NotificationDelivery;
  subject: string;
  text: string;
}

const alone = (notification: NotificationDelivery): Message => ({
  notification,
  subject: subjectForNotification(notification),
  text: notification.message
});

const tasks = (count: number) => (count === 1 ? "1 new task" : `${count} new tasks`);

/** One message for a person's new tasks, which keeps theirs apart from those up for claiming. */
function newTaskMessage(group: NotificationDelivery[]): Message {
  // A task counts once, and as theirs if they were both told of it and given it.
  const byTask = new Map<string, NotificationDelivery>();
  for (const entry of group) {
    const key = entry.taskId ?? entry.notificationId;
    if (byTask.get(key)?.notificationType !== "task_assigned") {
      byTask.set(key, entry);
    }
  }

  const each = [...byTask.values()];
  if (each.length === 1) {
    return alone(each[0]!);
  }

  const theirs = each.filter((entry) => entry.notificationType === "task_assigned").length;
  const open = each.length - theirs;
  const [subject, text] =
    open === 0
      ? [tasks(theirs), `You have ${tasks(theirs)}.`]
      : theirs === 0
        ? [`${tasks(open)} to claim`, `There are ${tasks(open)} to claim.`]
        : [
            tasks(each.length),
            `You have ${tasks(theirs)}, and there ${open === 1 ? "is" : "are"} ${open} more to claim.`
          ];

  return { notification: each[0]!, subject: `PechaKucha Night: ${subject}`, text };
}

/** The queue as the messages to send, each with the records it answers for. */
function batches(queued: NotificationDelivery[]) {
  const groups = new Map<string, NotificationDelivery[]>();
  for (const entry of queued) {
    const key = NEW_TASK_TYPES.includes(entry.notificationType)
      ? `${entry.userId}#${entry.channel}`
      : entry.notificationId;
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }

  return [...groups.values()].map((records) => ({
    records,
    message: records.length === 1 ? alone(records[0]!) : newTaskMessage(records)
  }));
}

interface AttemptOutcome {
  status: "sent" | "failed" | "skipped" | "deferred";
  detail?: string;
}

export function createNotificationDeliveryService(input: {
  repository: AppRepository;
  emailSender?: EmailSender;
  slackSender?: SlackSender;
}): NotificationDeliveryService {
  const repository = input.repository;
  const emailSender = input.emailSender ?? createSesEmailSender();
  const slackSender = input.slackSender ?? createSlackWebSender();

  async function attemptDelivery({
    notification,
    subject,
    text
  }: Message): Promise<AttemptOutcome> {
    if (notification.channel === "sms") {
      return { status: "skipped", detail: "sms delivery is not supported yet" };
    }

    if (notification.channel === "email") {
      if (!emailSender.isConfigured()) {
        return { status: "deferred", detail: "email sender is not configured" };
      }

      const user = await repository.findUserById(notification.userId);
      const toAddress = user ? emailAddressForUser(user) : undefined;
      if (!user || user.status !== "active") {
        return { status: "skipped", detail: "recipient is not an active user" };
      }
      if (!toAddress) {
        return { status: "failed", detail: "recipient has no email address" };
      }

      const outcome = await emailSender.send({
        toAddress,
        subject,
        bodyText: text
      });
      return outcome.ok ? { status: "sent" } : { status: "failed", detail: outcome.detail };
    }

    if (notification.channel === "slack") {
      if (!slackSender.isConfigured()) {
        return { status: "deferred", detail: "slack sender is not configured" };
      }

      const user = await repository.findUserById(notification.userId);
      if (!user || user.status !== "active") {
        return { status: "skipped", detail: "recipient is not an active user" };
      }
      if (!user.slackUserId) {
        return { status: "failed", detail: "recipient has no linked slack user" };
      }

      const outcome = await slackSender.send({
        slackUserId: user.slackUserId,
        text
      });
      return outcome.ok ? { status: "sent" } : { status: "failed", detail: outcome.detail };
    }

    return { status: "skipped", detail: `unsupported channel '${notification.channel}'` };
  }

  return {
    async deliverQueuedNotifications(now = nowIso()) {
      const queued = await repository.listQueuedNotifications();
      const result: DeliveryResult = {
        processedCount: 0,
        sentCount: 0,
        failedCount: 0,
        skippedCount: 0,
        deferredCount: 0
      };

      /** Each record keeps its own state and count of attempts. */
      const record = async (notification: NotificationDelivery, outcome: AttemptOutcome) => {
        result.processedCount += 1;
        if (outcome.status === "deferred") {
          // Leave the row queued without burning an attempt; delivery will
          // resume automatically once the channel sender is configured.
          result.deferredCount += 1;
          await repository.releaseNotification(notification);
          return;
        }

        if (outcome.status === "sent") {
          result.sentCount += 1;
          await repository.saveNotification({
            ...notification,
            state: "sent",
            attemptCount: notification.attemptCount + 1,
            lastAttemptAt: now,
            failureReason: undefined,
            updatedAt: now
          });
          return;
        }

        if (outcome.status === "skipped") {
          result.skippedCount += 1;
          await repository.saveNotification({
            ...notification,
            state: "skipped",
            lastAttemptAt: now,
            failureReason: outcome.detail,
            updatedAt: now
          });
          return;
        }

        const attemptCount = notification.attemptCount + 1;
        const exhausted = attemptCount >= MAX_DELIVERY_ATTEMPTS;
        if (exhausted) {
          result.failedCount += 1;
        } else {
          result.deferredCount += 1;
        }
        await repository.saveNotification({
          ...notification,
          state: exhausted ? "failed" : "queued",
          attemptCount,
          lastAttemptAt: now,
          failureReason: outcome.detail,
          updatedAt: now
        });
      };

      for (const { records } of batches(queued)) {
        // Claimed before sending, so that two runs never both send it.
        const claimed = (
          await Promise.all(records.map((entry) => repository.claimNotification(entry)))
        ).flatMap((entry) => entry ?? []);
        for (const { records: held, message } of batches(claimed)) {
          const outcome = await attemptDelivery(message);
          for (const notification of held) {
            await record(notification, outcome);
          }
        }
      }

      return result;
    }
  };
}
