import { faHashtag } from "@fortawesome/free-solid-svg-icons";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { useAuth, useSignedIn } from "../../auth/AuthContext";
import { Badge } from "../../components/catalyst/badge";
import { Button } from "../../components/catalyst/button";
import { Text } from "../../components/catalyst/text";
import { Icon, Loaded, Panel } from "../../components/ui";
import { useAction } from "../../hooks/useAction";
import type { Resource } from "../../hooks/useResource";
import {
  completeSlackSignIn,
  getSlackStatus,
  linkSlackByEmail,
  startSlackSignIn,
  unlinkSlack
} from "../../lib/api";

type SlackStatus = Awaited<ReturnType<typeof getSlackStatus>>;

/** Where Slack sends people back to; it must be registered with the Slack app. */
const redirectUri = () => `${window.location.origin}/settings`;

const setupGuide = "https://github.com/pknavl/pk-go/blob/main/docs/deployment.md#slack";

/** Setting Slack up takes a deploy, so this only says how. Shown to admins. */
function SetupSteps() {
  return (
    <div className="space-y-4">
      <ol className="list-decimal space-y-1 pl-5 text-sm/6 text-zinc-500 dark:text-zinc-400">
        <li>Create a Slack app in your workspace.</li>
        <li>
          Give its bot the scopes chat:write, users:read, users:read.email and im:write, and users
          the scope openid.
        </li>
        <li className="break-words">Add the redirect URL {redirectUri()}.</li>
        <li>Install it, then save its keys as the SLACK_* secrets in GitHub.</li>
        <li>Deploy.</li>
      </ol>
      <Button outline href={setupGuide} target="_blank" rel="noreferrer">
        Setup Instructions
      </Button>
    </div>
  );
}

export function SlackPanel({ status }: { status: Resource<SlackStatus | undefined> }) {
  const { me, api } = useSignedIn();
  const { refreshMe } = useAuth();
  const { busy, run } = useAction();
  const [emailFailed, setEmailFailed] = useState(false);
  const [params, setParams] = useSearchParams();
  const returned = useRef(false);
  const { slackUserId, slackVerifiedAt } = me.user;

  const save = (change: () => Promise<string>) =>
    run(async () => {
      const message = await change();
      await refreshMe();
      return message;
    });

  // Finishes Sign in with Slack when Slack sends the browser back here.
  useEffect(() => {
    const code = params.get("code");
    const state = params.get("state");
    const refused = params.get("error");
    if (returned.current || (!refused && !(code && state))) {
      return;
    }
    returned.current = true;
    setParams({}, { replace: true });
    void save(async () => {
      if (!code || !state) {
        throw new Error("Slack sign-in was cancelled");
      }
      await completeSlackSignIn({ ...api, code, state, redirectUri: redirectUri() });
      return "Slack connected";
    });
  });

  const connect = async () => {
    const connected = await save(async () => {
      const result = await linkSlackByEmail(api);
      const name = result.slackProfile?.displayName;
      return `Slack connected${name ? ` as ${name}` : ""}`;
    });
    setEmailFailed(!connected);
  };

  return (
    <Panel
      title="Slack"
      description={
        status.data?.workspaceConfigured === false
          ? "Not set up yet, so nobody can get reminders there."
          : "Connect your account to receive reminders."
      }
    >
      <Loaded resource={status}>
        {(slack) => {
          if (!slack?.workspaceConfigured) {
            return <SetupSteps />;
          }

          if (slackUserId && slackVerifiedAt) {
            return (
              <div className="flex flex-wrap items-center gap-3">
                <Badge color="green">Connected</Badge>
                <Text>Member ID {slackUserId}</Text>
                <Button
                  plain
                  disabled={busy}
                  onClick={() =>
                    void save(async () => {
                      await unlinkSlack(api);
                      setEmailFailed(false);
                      return "Slack disconnected";
                    })
                  }
                >
                  Disconnect
                </Button>
              </div>
            );
          }

          return (
            <div className="space-y-4">
              <Text>We look for a Slack member with your email address, {me.user.email}.</Text>
              {emailFailed ? (
                <Text>
                  That didn't work.{" "}
                  {slack.signInConfigured
                    ? "Sign in with Slack instead."
                    : "Ask an admin to add your Slack member ID."}
                </Text>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <Button disabled={busy} onClick={() => void connect()}>
                  <Icon icon={faHashtag} />
                  Connect Slack
                </Button>
                {emailFailed && slack.signInConfigured ? (
                  <Button
                    outline
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        const { url } = await startSlackSignIn({
                          ...api,
                          redirectUri: redirectUri()
                        });
                        window.location.assign(url);
                      })
                    }
                  >
                    Sign in with Slack
                  </Button>
                ) : null}
              </div>
            </div>
          );
        }}
      </Loaded>
    </Panel>
  );
}
