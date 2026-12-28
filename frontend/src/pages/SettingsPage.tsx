import { useState } from "react";
import { useLocation } from "react-router";
import { useAuth, useSignedIn } from "../auth/AuthContext";
import { Button } from "../components/catalyst/button";
import { Checkbox, CheckboxField, CheckboxGroup } from "../components/catalyst/checkbox";
import {
  Dialog,
  DialogActions,
  DialogDescription,
  DialogTitle
} from "../components/catalyst/dialog";
import { Description, Label } from "../components/catalyst/fieldset";
import { PageHeader, Panel } from "../components/ui";
import { useAction } from "../hooks/useAction";
import { useResource } from "../hooks/useResource";
import { getSlackStatus, patchMe } from "../lib/api";
import { AppearancePanel } from "./settings/AppearancePanel";
import { MailingListPanel } from "./settings/MailingListPanel";
import { PasswordPanel } from "./settings/PasswordPanel";
import { SlackPanel } from "./settings/SlackPanel";

export default function SettingsPage() {
  const { me, access, api } = useSignedIn();
  const { refreshMe } = useAuth();
  const { busy, run } = useAction();
  const channels = me.user.notificationPreferences?.channels;

  const saved = {
    email: channels?.email !== false,
    sms: channels?.sms !== false,
    slack: channels?.slack !== false
  };
  /** A change on its way to being saved. */
  const [pending, setPending] = useState<typeof saved | null>(null);
  /** A change that would turn off every reminder, awaiting a yes. */
  const [silencing, setSilencing] = useState<typeof saved | null>(null);
  const prefs = pending ?? saved;
  const welcome = Boolean(useLocation().state?.welcome);
  const slack = useResource(async () => (access.canUseSlack ? getSlackStatus(api) : undefined));
  // Where the workspace has no Slack, only an admin, who can set it up, hears of it.
  const offersSlack = access.canUseSlack && Boolean(slack.data?.workspaceConfigured || slack.error);
  const needsSetup = access.isAdmin && slack.data?.workspaceConfigured === false;
  const slackConnected = Boolean(
    slack.data?.workspaceConfigured && me.user.slackUserId && me.user.slackVerifiedAt
  );
  const phone = Boolean(me.user.phoneConfirmedAt);
  const reaches = (next: typeof saved) =>
    next.email || (phone && next.sms) || (slackConnected && next.slack);

  const save = (next: typeof saved) => {
    setSilencing(null);
    setPending(next);
    void run(async () => {
      await patchMe({
        ...api,
        body: {
          notificationPreferences: {
            channels: {
              email: next.email,
              sms: next.sms,
              ...(access.canUseSlack ? { slack: next.slack } : {})
            }
          }
        }
      });
      await refreshMe();
      return "Notification preferences saved";
    }).finally(() => setPending(null));
  };

  const change = (channel: keyof typeof saved, value: boolean) => {
    // One change at a time, so that an earlier one cannot arrive last.
    if (busy) {
      return;
    }
    const next = { ...prefs, [channel]: value };
    if (reaches(prefs) && !reaches(next)) {
      setSilencing(next);
    } else {
      save(next);
    }
  };

  return (
    <>
      <PageHeader
        title="Settings"
        description={
          welcome ? "Nothing here is required, and you can change any of it later." : undefined
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Notification preferences">
          <CheckboxGroup>
            <CheckboxField>
              <Checkbox checked={prefs.email} onChange={(value) => change("email", value)} />
              <Label>Email reminders</Label>
            </CheckboxField>
            <CheckboxField disabled={!phone}>
              <Checkbox checked={phone && prefs.sms} onChange={(value) => change("sms", value)} />
              <Label>SMS reminders</Label>
              {phone ? null : <Description>Needs a confirmed phone number.</Description>}
            </CheckboxField>
            {offersSlack ? (
              <CheckboxField disabled={!slackConnected}>
                <Checkbox
                  checked={slackConnected && prefs.slack}
                  onChange={(value) => change("slack", value)}
                />
                <Label>Slack reminders</Label>
                {slackConnected ? null : (
                  <Description>Needs a connected Slack account.</Description>
                )}
              </CheckboxField>
            ) : null}
          </CheckboxGroup>
        </Panel>

        {offersSlack || needsSetup ? <SlackPanel status={slack} /> : null}
        <PasswordPanel />
        <AppearancePanel />
        <div id="mailing-lists">
          <MailingListPanel />
        </div>
      </div>

      <Dialog open={silencing !== null} onClose={() => setSilencing(null)}>
        <DialogTitle>Turn off all reminders?</DialogTitle>
        <DialogDescription>
          You won't be reminded about your tasks or events. You can turn reminders back on here at
          any time.
        </DialogDescription>
        <DialogActions>
          <Button outline onClick={() => setSilencing(null)}>
            Keep Reminders
          </Button>
          <Button onClick={() => save(silencing!)}>Turn Off Reminders</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
