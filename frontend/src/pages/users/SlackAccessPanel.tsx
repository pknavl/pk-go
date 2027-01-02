import { useSignedIn } from "../../auth/AuthContext";
import { Button } from "../../components/catalyst/button";
import { Checkbox, CheckboxField } from "../../components/catalyst/checkbox";
import { Description, Field, Label } from "../../components/catalyst/fieldset";
import { Input } from "../../components/catalyst/input";
import { Text } from "../../components/catalyst/text";
import { Panel, RowButton } from "../../components/ui";
import {
  GrantRecord,
  linkUserSlack,
  setSlackAccess,
  unlinkUserSlack,
  UserRecord
} from "../../lib/api";
import { getAccess } from "../../lib/access";
import { DraftNotice } from "../../components/DraftNotice";
import { useDraft } from "../../hooks/useDraft";

/** Who may connect Slack, and the admin's way of connecting it for them. */
export function SlackAccessPanel({
  user,
  grants,
  busy,
  onChange
}: {
  user: UserRecord;
  grants: GrantRecord[];
  busy: boolean;
  onChange: (action: () => Promise<string>) => Promise<boolean>;
}) {
  const { api, access } = useSignedIn();
  const draft = useDraft(`user/${user.userId}/slack`, { memberId: user.slackUserId ?? "" });
  const { memberId } = draft.values;
  const theirs = getAccess({ ok: true, user, grants });
  const { userId } = user;

  return (
    <Panel title="Slack">
      <CheckboxField disabled={busy || theirs.isOrganizer}>
        <Checkbox
          checked={theirs.canUseSlack}
          onChange={(enabled) =>
            void onChange(async () => {
              await setSlackAccess({ ...api, userId, enabled });
              return `Slack ${enabled ? "enabled" : "disabled"} for ${user.displayName}`;
            })
          }
        />
        <Label>Allow Slack linking</Label>
        <Description>
          {theirs.isOrganizer
            ? "Organizers and admins always have it."
            : "Shows the Slack section in their settings."}
        </Description>
      </CheckboxField>

      {theirs.canUseSlack ? (
        <Text className="mt-4">
          {user.slackUserId
            ? user.slackVerifiedAt
              ? `Connected: ${user.slackUserId}`
              : `${user.slackUserId} is saved but not confirmed by Slack`
            : "Not connected"}
        </Text>
      ) : null}

      {access.isAdmin && theirs.canUseSlack ? (
        <form
          className="mt-4"
          onSubmit={(event) => {
            event.preventDefault();
            void onChange(async () => {
              const result = await linkUserSlack({ ...api, userId, slackUserId: memberId });
              draft.discard();
              return result.verified
                ? "Slack member ID saved"
                : "Saved, but not confirmed by Slack";
            });
          }}
        >
          <Field>
            <Label>Slack member ID</Label>
            <Input value={memberId} onChange={(e) => draft.set({ memberId: e.target.value })} />
            <Description>In Slack: open their profile, then ⋮ and Copy member ID.</Description>
          </Field>
          <DraftNotice draft={draft} labels={{ memberId: "Slack member ID" }} discard />
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="submit" disabled={busy || !memberId.trim()}>
              Save Member ID
            </Button>
            {user.slackUserId ? (
              <RowButton
                disabled={busy}
                onClick={() =>
                  void onChange(async () => {
                    await unlinkUserSlack({ ...api, userId });
                    draft.discard();
                    return "Slack disconnected";
                  })
                }
              >
                Disconnect
              </RowButton>
            ) : null}
          </div>
        </form>
      ) : null}
    </Panel>
  );
}
