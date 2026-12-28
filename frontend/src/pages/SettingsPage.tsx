import { useState } from "react";
import { useAuth, useSignedIn } from "../auth/AuthContext";
import { Button } from "../components/catalyst/button";
import { Checkbox, CheckboxField, CheckboxGroup } from "../components/catalyst/checkbox";
import { Description, Label } from "../components/catalyst/fieldset";
import { PageHeader, Panel } from "../components/ui";
import { useAction } from "../hooks/useAction";
import { useResource } from "../hooks/useResource";
import { getSlackStatus, patchMe } from "../lib/api";
import { AppearancePanel } from "./settings/AppearancePanel";
import { PasswordPanel } from "./settings/PasswordPanel";
import { SlackPanel } from "./settings/SlackPanel";

export default function SettingsPage() {
  const { me, access, api } = useSignedIn();
  const { refreshMe } = useAuth();
  const { busy, run } = useAction();
  const channels = me.user.notificationPreferences?.channels;

  const [prefs, setPrefs] = useState({
    email: channels?.email !== false,
    sms: channels?.sms !== false,
    slack: channels?.slack !== false
  });
  const slack = useResource(async () =>
    access.canUseSlack ? getSlackStatus(api) : undefined
  );
  const slackConnected = Boolean(
    slack.data?.workspaceConfigured && me.user.slackUserId && me.user.slackVerifiedAt
  );

  const save = (change: () => Promise<string>) =>
    void run(async () => {
      const message = await change();
      await refreshMe();
      return message;
    });

  return (
    <>
      <PageHeader title="Settings" />

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Notification preferences">
          <CheckboxGroup>
            <CheckboxField>
              <Checkbox
                checked={prefs.email}
                onChange={(value) => setPrefs({ ...prefs, email: value })}
              />
              <Label>Email reminders</Label>
            </CheckboxField>
            <CheckboxField disabled={!me.user.phoneConfirmedAt}>
              <Checkbox
                checked={Boolean(me.user.phoneConfirmedAt) && prefs.sms}
                onChange={(value) => setPrefs({ ...prefs, sms: value })}
              />
              <Label>SMS reminders</Label>
              {me.user.phoneConfirmedAt ? null : (
                <Description>Needs a confirmed phone number.</Description>
              )}
            </CheckboxField>
            {access.canUseSlack ? (
              <CheckboxField disabled={!slackConnected}>
                <Checkbox
                  checked={slackConnected && prefs.slack}
                  onChange={(value) => setPrefs({ ...prefs, slack: value })}
                />
                <Label>Slack reminders</Label>
                {slackConnected ? null : <Description>Needs a connected Slack account.</Description>}
              </CheckboxField>
            ) : null}
          </CheckboxGroup>
          <Button
            className="mt-6"
            disabled={busy}
            onClick={() =>
              save(async () => {
                const next: Record<string, boolean> = { email: prefs.email, sms: prefs.sms };
                if (access.canUseSlack) {
                  next.slack = prefs.slack;
                }
                await patchMe({ ...api, body: { notificationPreferences: { channels: next } } });
                return "Notification preferences saved";
              })
            }
          >
            Save Notification Preferences
          </Button>
        </Panel>

        {access.canUseSlack ? <SlackPanel status={slack} /> : null}
        <PasswordPanel />
        <AppearancePanel />
      </div>
    </>
  );
}
