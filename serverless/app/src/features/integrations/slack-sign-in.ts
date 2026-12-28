import { createHmac, timingSafeEqual } from "node:crypto";

export interface SlackIdentity {
  slackUserId: string;
  teamId: string;
}

/** "Sign in with Slack" (OpenID Connect), used when the email lookup finds nobody. */
export interface SlackSignIn {
  isConfigured(): boolean;
  authorizeUrl(input: { userId: string; redirectUri: string }): string;
  /** Whether Slack handed back the state issued to this user, recently. */
  isValidState(state: string, userId: string): boolean;
  identify(input: { code: string; redirectUri: string }): Promise<SlackIdentity>;
}

const STATE_LIFETIME_MS = 10 * 60 * 1000;

export function createSlackSignIn(options: {
  clientId?: string;
  clientSecret?: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
} = {}): SlackSignIn {
  const clientId = (options.clientId ?? process.env.SLACK_CLIENT_ID ?? "").trim();
  const clientSecret = (options.clientSecret ?? process.env.SLACK_CLIENT_SECRET ?? "").trim();
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now;

  const sign = (value: string) => createHmac("sha256", clientSecret).update(value).digest("hex");

  async function callSlack(method: string, init: RequestInit): Promise<Record<string, unknown>> {
    const response = await fetchImpl(`https://slack.com/api/${method}`, {
      method: "POST",
      ...init
    });
    const payload = response.ok ? ((await response.json()) as Record<string, unknown>) : undefined;
    if (!payload?.ok) {
      throw new Error(
        `slack api '${method}' failed: ${String(payload?.error ?? `status ${response.status}`)}`
      );
    }
    return payload;
  }

  return {
    isConfigured() {
      return clientId.length > 0 && clientSecret.length > 0;
    },

    authorizeUrl({ userId, redirectUri }) {
      const expires = String(now() + STATE_LIFETIME_MS);
      const params = new URLSearchParams({
        response_type: "code",
        scope: "openid",
        client_id: clientId,
        redirect_uri: redirectUri,
        state: `${expires}.${sign(`${userId}.${expires}`)}`
      });
      return `https://slack.com/openid/connect/authorize?${params.toString()}`;
    },

    isValidState(state, userId) {
      const [expires = "", signature = ""] = state.split(".");
      const expected = Buffer.from(sign(`${userId}.${expires}`));
      const actual = Buffer.from(signature);
      return (
        actual.length === expected.length &&
        timingSafeEqual(actual, expected) &&
        Number(expires) > now()
      );
    },

    async identify({ code, redirectUri }) {
      const token = await callSlack("openid.connect.token", {
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          redirect_uri: redirectUri
        }).toString()
      });
      const info = await callSlack("openid.connect.userInfo", {
        headers: { authorization: `Bearer ${String(token.access_token)}` }
      });
      return {
        slackUserId: String(info["https://slack.com/user_id"] ?? ""),
        teamId: String(info["https://slack.com/team_id"] ?? "")
      };
    }
  };
}
