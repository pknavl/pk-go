import { faEnvelope } from "@fortawesome/free-solid-svg-icons";
import { faHashtag } from "@fortawesome/free-solid-svg-icons";
import { useState } from "react";
import { useAuth, useSignedIn } from "../auth/AuthContext";
import { Button } from "../components/catalyst/button";
import { Checkbox, CheckboxField, CheckboxGroup } from "../components/catalyst/checkbox";
import { Description, Field, FieldGroup, Label } from "../components/catalyst/fieldset";
import { Input } from "../components/catalyst/input";
import { Icon, PageHeader, Panel } from "../components/ui";
import { useAction } from "../hooks/useAction";
import { linkSlack, linkSlackByEmail, patchMe, unlinkSlack } from "../lib/api";
import { AppearancePanel } from "./settings/AppearancePanel";
import { PasswordPanel } from "./settings/PasswordPanel";

export default function SettingsPage() {
  const { me, access, api } = useSignedIn();
  const { refreshMe } = useAuth();
  const { busy, run } = useAction();
  const channels = me.user.notificationPreferences?.channels;

  const [slackUserId, setSlackUserId] = useState(me.user.slackUserId ?? "");
  const [prefs, setPrefs] = useState({
    email: channels?.email !== false,
    sms: channels?.sms !== false,
    slack: channels?.slack !== false
  });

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
            {access.isOrganizer ? (
              <CheckboxField>
                <Checkbox
                  checked={prefs.slack}
                  onChange={(value) => setPrefs({ ...prefs, slack: value })}
                />
                <Label>Slack reminders</Label>
              </CheckboxField>
            ) : null}
          </CheckboxGroup>
          <Button
            className="mt-6"
            disabled={busy}
            onClick={() =>
              save(async () => {
                const next: Record<string, boolean> = { email: prefs.email, sms: prefs.sms };
                if (access.isOrganizer) {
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

        {access.isOrganizer ? (
          <Panel title="Slack" description="Link your account to receive reminders.">
            <FieldGroup>
              <Field>
                <Label>Slack Member ID or Mention</Label>
                <Input
                  value={slackUserId}
                  onChange={(e) => setSlackUserId(e.target.value)}
                  placeholder="U123ABC or <@U123ABC>"
                />
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={busy || !slackUserId}
                  onClick={() =>
                    save(async () => {
                      const result = await linkSlack({ ...api, slackUserId });
                      const name = result.slackProfile?.displayName;
                      return result.verified
                        ? `Slack account linked and verified${name ? ` as ${name}` : ""}`
                        : "Slack account linked (workspace verification unavailable)";
                    })
                  }
                >
                  <Icon icon={faHashtag} />
                  Link Slack
                </Button>
                <Button
                  outline
                  disabled={busy}
                  onClick={() =>
                    save(async () => {
                      const result = await linkSlackByEmail(api);
                      setSlackUserId(result.user.slackUserId ?? "");
                      const name = result.slackProfile?.displayName;
                      return `Slack account linked via workspace email lookup${name ? ` as ${name}` : ""}`;
                    })
                  }
                >
                  <Icon icon={faEnvelope} />
                  Find My Slack by Email
                </Button>
                <Button
                  plain
                  disabled={busy}
                  onClick={() =>
                    save(async () => {
                      await unlinkSlack(api);
                      setSlackUserId("");
                      return "Slack account unlinked";
                    })
                  }
                >
                  Unlink Slack
                </Button>
              </div>
            </FieldGroup>
          </Panel>
        ) : null}

        <PasswordPanel />
        <AppearancePanel />
      </div>
    </>
  );
}
