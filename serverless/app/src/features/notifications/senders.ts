import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import type { NotificationDelivery, User } from "../domain/types";

export interface SendOutcome {
  ok: boolean;
  detail?: string;
}

export interface EmailSender {
  isConfigured(): boolean;
  send(input: { toAddress: string; subject: string; bodyText: string }): Promise<SendOutcome>;
}

export interface SlackSender {
  isConfigured(): boolean;
  send(input: { slackUserId: string; text: string }): Promise<SendOutcome>;
}

const notificationSubjects: Record<string, string> = {
  task_assigned: "PechaKucha Night: task assigned",
  proposals_closed: "PechaKucha Night: the proposal form has closed",
  task_created: "PechaKucha Night: new task to claim",
  task_reminder: "PechaKucha Night: task reminder",
  task_overdue: "PechaKucha Night: task overdue",
  presenter_submission_complete: "PechaKucha Night: presenter submission",
  event_reminder: "PechaKucha Night: event reminder",
  rehearsal_summary: "PechaKucha Night: rehearsal summary",
  presentation_template_ready: "PechaKucha Night: your presentation template is ready"
};

export function subjectForNotification(notification: NotificationDelivery): string {
  return notificationSubjects[notification.notificationType] ?? "PechaKucha Night update";
}

export function emailAddressForUser(user: User): string | undefined {
  const email = user.email?.trim();
  return email && email.length > 0 ? email : undefined;
}

export function createSesEmailSender(
  options: {
    fromAddress?: string;
    client?: SESv2Client;
  } = {}
): EmailSender {
  const fromAddress = (options.fromAddress ?? process.env.NOTIFICATIONS_EMAIL_FROM ?? "").trim();
  let client: SESv2Client | undefined = options.client;

  return {
    isConfigured() {
      return fromAddress.length > 0;
    },

    async send(input) {
      if (!fromAddress) {
        return { ok: false, detail: "email sender is not configured" };
      }

      try {
        client = client ?? new SESv2Client({});
        await client.send(
          new SendEmailCommand({
            FromEmailAddress: fromAddress,
            Destination: { ToAddresses: [input.toAddress] },
            Content: {
              Simple: {
                Subject: { Data: input.subject, Charset: "UTF-8" },
                Body: { Text: { Data: input.bodyText, Charset: "UTF-8" } }
              }
            }
          })
        );
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          detail: error instanceof Error ? error.message : "email send failed"
        };
      }
    }
  };
}

export function createSlackWebSender(
  options: {
    botToken?: string;
    fetchImpl?: typeof fetch;
  } = {}
): SlackSender {
  const botToken = (options.botToken ?? process.env.SLACK_BOT_TOKEN ?? "").trim();
  const fetchImpl = options.fetchImpl ?? fetch;

  return {
    isConfigured() {
      return botToken.length > 0;
    },

    async send(input) {
      if (!botToken) {
        return { ok: false, detail: "slack sender is not configured" };
      }

      try {
        const response = await fetchImpl("https://slack.com/api/chat.postMessage", {
          method: "POST",
          headers: {
            authorization: `Bearer ${botToken}`,
            "content-type": "application/json; charset=utf-8"
          },
          body: JSON.stringify({
            channel: input.slackUserId,
            text: input.text
          })
        });

        if (!response.ok) {
          return { ok: false, detail: `slack api returned status ${response.status}` };
        }

        const payload = (await response.json()) as { ok?: boolean; error?: string };
        if (!payload.ok) {
          return { ok: false, detail: payload.error ?? "slack api call failed" };
        }

        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          detail: error instanceof Error ? error.message : "slack send failed"
        };
      }
    }
  };
}
