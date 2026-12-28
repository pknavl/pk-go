export interface SlackProfile {
  slackUserId: string;
  displayName?: string;
  email?: string;
  deleted?: boolean;
  isBot?: boolean;
}

export interface SlackClient {
  isConfigured(): boolean;
  getUserById(slackUserId: string): Promise<SlackProfile | undefined>;
  findUserByEmail(email: string): Promise<SlackProfile | undefined>;
  /** The workspace the bot token belongs to. */
  getTeamId(): Promise<string>;
}

interface SlackUserPayload {
  id?: string;
  deleted?: boolean;
  is_bot?: boolean;
  real_name?: string;
  profile?: {
    display_name?: string;
    real_name?: string;
    email?: string;
  };
}

function toProfile(user: SlackUserPayload | undefined): SlackProfile | undefined {
  if (!user?.id) {
    return undefined;
  }

  return {
    slackUserId: user.id,
    displayName: user.profile?.display_name || user.profile?.real_name || user.real_name,
    email: user.profile?.email,
    deleted: user.deleted,
    isBot: user.is_bot
  };
}

const notFoundErrors = new Set(["user_not_found", "users_not_found"]);

export function createSlackClient(options: {
  botToken?: string;
  fetchImpl?: typeof fetch;
} = {}): SlackClient {
  const botToken = (options.botToken ?? process.env.SLACK_BOT_TOKEN ?? "").trim();
  const fetchImpl = options.fetchImpl ?? fetch;

  async function callSlack(
    method: string,
    params: Record<string, string>
  ): Promise<{ ok: boolean; error?: string; user?: SlackUserPayload; team_id?: string }> {
    const response = await fetchImpl(`https://slack.com/api/${method}`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${botToken}`,
        "content-type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams(params).toString()
    });

    if (!response.ok) {
      throw new Error(`slack api '${method}' returned status ${response.status}`);
    }

    return (await response.json()) as Awaited<ReturnType<typeof callSlack>>;
  }

  async function lookup(
    method: string,
    params: Record<string, string>
  ): Promise<SlackProfile | undefined> {
    const payload = await callSlack(method, params);
    if (!payload.ok) {
      if (payload.error && notFoundErrors.has(payload.error)) {
        return undefined;
      }
      throw new Error(`slack api '${method}' failed: ${payload.error ?? "unknown error"}`);
    }

    return toProfile(payload.user);
  }

  return {
    isConfigured() {
      return botToken.length > 0;
    },

    async getUserById(slackUserId) {
      return lookup("users.info", { user: slackUserId });
    },

    async findUserByEmail(email) {
      return lookup("users.lookupByEmail", { email });
    },

    async getTeamId() {
      const payload = await callSlack("auth.test", {});
      if (!payload.ok || !payload.team_id) {
        throw new Error(`slack api 'auth.test' failed: ${payload.error ?? "unknown error"}`);
      }
      return payload.team_id;
    }
  };
}
