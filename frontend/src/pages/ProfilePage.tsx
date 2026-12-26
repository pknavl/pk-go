import { faEnvelope } from "@fortawesome/free-solid-svg-icons";
import { faHashtag } from "@fortawesome/free-solid-svg-icons";
import { useState } from "react";
import { useAuth, useSignedIn } from "../auth/AuthContext";
import { Badge } from "../components/catalyst/badge";
import { Button } from "../components/catalyst/button";
import { Checkbox, CheckboxField, CheckboxGroup } from "../components/catalyst/checkbox";
import { Description, Field, FieldGroup, Label } from "../components/catalyst/fieldset";
import { Input } from "../components/catalyst/input";
import { FormDialog, Icon, PageHeader, Panel } from "../components/ui";
import { UserAvatar } from "../components/UserAvatar";
import { useAction } from "../hooks/useAction";
import { linkSlack, linkSlackByEmail, patchMe, unlinkSlack } from "../lib/api";
import { changePassword, confirmPasswordReset, requestPasswordReset } from "../lib/auth";
import { label } from "../lib/format";

export default function ProfilePage() {
  const { me, access, api } = useSignedIn();
  const { refreshMe } = useAuth();
  const { busy, run } = useAction();
  const channels = me.user.notificationPreferences?.channels;

  const [displayName, setDisplayName] = useState(me.user.displayName);
  const [phone, setPhone] = useState(me.user.phone ?? "");
  const [slackUserId, setSlackUserId] = useState(me.user.slackUserId ?? "");
  const [prefs, setPrefs] = useState({
    email: channels?.email !== false,
    sms: channels?.sms !== false,
    slack: channels?.slack !== false
  });
  const [passwords, setPasswords] = useState({ current: "", next: "" });
  const [reset, setReset] = useState<{ code: string; password: string } | null>(null);
  const email = me.user.email ?? "";

  const save = (change: () => Promise<string>) =>
    void run(async () => {
      const message = await change();
      await refreshMe();
      return message;
    });

  return (
    <>
      <PageHeader title="My Profile" description={email}>
        {me.grants.map((grant) => (
          <Badge key={grant.grantId}>
            {label(grant.role)}
            {grant.kind === "org" ? "" : ` (${grant.kind})`}
          </Badge>
        ))}
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Details">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              save(async () => {
                await patchMe({ ...api, body: { displayName, phone } });
                return "Profile saved";
              });
            }}
          >
            <div className="mb-6 flex items-center gap-4">
              <UserAvatar src={me.user.photoUrl} className="size-16 text-2xl" />
              <p className="text-sm text-zinc-500">Profile photo</p>
            </div>
            <FieldGroup>
              <Field>
                <Label>Display Name</Label>
                <Input
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </Field>
              <Field>
                <Label>Phone</Label>
                <Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </Field>
              <Button type="submit" disabled={busy || !displayName.trim()}>
                Save Profile
              </Button>
            </FieldGroup>
          </form>
        </Panel>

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

        <Panel title="Password">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void run(async () => {
                await changePassword({
                  oldPassword: passwords.current,
                  newPassword: passwords.next
                });
                setPasswords({ current: "", next: "" });
                return "Password changed";
              });
            }}
          >
            <FieldGroup>
              <Field>
                <Label>Current password</Label>
                <Input
                  type="password"
                  autoComplete="current-password"
                  value={passwords.current}
                  onChange={(e) => setPasswords({ ...passwords, current: e.target.value })}
                />
              </Field>
              <Field>
                <Label>New password</Label>
                <Input
                  type="password"
                  autoComplete="new-password"
                  value={passwords.next}
                  onChange={(e) => setPasswords({ ...passwords, next: e.target.value })}
                />
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={busy || !passwords.current || !passwords.next}>
                  Update Password
                </Button>
                <Button
                  plain
                  disabled={busy || !email}
                  onClick={() =>
                    void run(async () => {
                      await requestPasswordReset({ username: email });
                      setReset({ code: "", password: "" });
                      return `Password setup code sent to ${email}`;
                    })
                  }
                >
                  Email Me a Password Code
                </Button>
              </div>
            </FieldGroup>
          </form>
        </Panel>
      </div>

      <FormDialog
        open={reset !== null}
        onClose={() => setReset(null)}
        title="Reset password"
        submitLabel="Save Password"
        busy={busy}
        onSubmit={() =>
          void run(async () => {
            await confirmPasswordReset({
              username: email,
              code: reset!.code,
              password: reset!.password
            });
            setReset(null);
            return "Password saved";
          })
        }
      >
        <Field>
          <Label>Email code</Label>
          <Input
            required
            value={reset?.code ?? ""}
            onChange={(e) => setReset({ ...reset!, code: e.target.value })}
          />
        </Field>
        <Field>
          <Label>New password</Label>
          <Input
            type="password"
            required
            value={reset?.password ?? ""}
            onChange={(e) => setReset({ ...reset!, password: e.target.value })}
          />
        </Field>
      </FormDialog>
    </>
  );
}
