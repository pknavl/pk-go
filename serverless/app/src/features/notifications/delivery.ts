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

  async function attemptDelivery(notification: NotificationDelivery): Promise<AttemptOutcome> {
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
        subject: subjectForNotification(notification),
        bodyText: notification.message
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
        text: notification.message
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

      for (const notification of queued) {
        result.processedCount += 1;
        const outcome = await attemptDelivery(notification);

        if (outcome.status === "deferred") {
          // Leave the row queued without burning an attempt; delivery will
          // resume automatically once the channel sender is configured.
          result.deferredCount += 1;
          continue;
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
          continue;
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
          continue;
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
      }

      return result;
    }
  };
}
