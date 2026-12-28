import { createHash } from "node:crypto";
import { nowIso } from "../../shared/time";

export interface MailchimpSyncResult {
  syncedAt?: string;
  error?: string;
  skippedReason?: string;
}

export interface MailchimpService {
  isConfigured(): boolean;
  /** A list left out is not touched. */
  syncPreferences(input: {
    email?: string;
    general?: boolean;
    presenterAlumni?: boolean;
  }): Promise<MailchimpSyncResult>;
}

function subscriberHash(email: string): string {
  return createHash("md5").update(email.trim().toLowerCase()).digest("hex");
}

function apiBaseUrl(serverPrefix: string): string {
  return `https://${serverPrefix}.api.mailchimp.com/3.0`;
}

async function upsertAudienceMember(input: {
  baseUrl: string;
  apiKey: string;
  audienceId: string;
  email: string;
  subscribed: boolean;
}): Promise<void> {
  const email = input.email.trim().toLowerCase();
  if (!email) {
    return;
  }

  const response = await fetch(
    `${input.baseUrl}/lists/${input.audienceId}/members/${subscriberHash(email)}`,
    {
      method: "PUT",
      headers: {
        authorization: `Basic ${Buffer.from(`pkgo:${input.apiKey}`).toString("base64")}`,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        email_address: email,
        status_if_new: input.subscribed ? "subscribed" : "unsubscribed",
        status: input.subscribed ? "subscribed" : "unsubscribed"
      })
    }
  );

  if (!response.ok) {
    const text = await response.text();
    throw new Error(
      `Mailchimp sync failed for audience '${input.audienceId}' (${response.status})${text ? `: ${text}` : ""}`
    );
  }
}

export function createMailchimpService(): MailchimpService {
  const apiKey = process.env.MAILCHIMP_API_KEY?.trim();
  const serverPrefix = process.env.MAILCHIMP_SERVER_PREFIX?.trim();
  const generalAudienceId = process.env.MAILCHIMP_GENERAL_AUDIENCE_ID?.trim();
  const presenterAlumniAudienceId = process.env.MAILCHIMP_PRESENTER_ALUMNI_AUDIENCE_ID?.trim();

  const configured = Boolean(
    apiKey && serverPrefix && (generalAudienceId || presenterAlumniAudienceId)
  );

  return {
    isConfigured() {
      return configured;
    },

    async syncPreferences({ email, general, presenterAlumni }) {
      if (!configured || !apiKey || !serverPrefix) {
        return { skippedReason: "mailchimp is not configured for this deployment" };
      }
      if (!email) {
        return { skippedReason: "they have no email address" };
      }

      try {
        for (const [audienceId, subscribed] of [
          [generalAudienceId, general],
          [presenterAlumniAudienceId, presenterAlumni]
        ] as const) {
          if (audienceId && subscribed !== undefined) {
            await upsertAudienceMember({
              baseUrl: apiBaseUrl(serverPrefix),
              apiKey,
              audienceId,
              email,
              subscribed
            });
          }
        }

        return { syncedAt: nowIso() };
      } catch (error) {
        return {
          error: error instanceof Error ? error.message : String(error)
        };
      }
    }
  };
}
