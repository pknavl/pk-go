import { useState } from "react";
import { useAuth, useSignedIn } from "../auth/AuthContext";
import { Badge } from "../components/catalyst/badge";
import { Button } from "../components/catalyst/button";
import { Field, FieldGroup, Label } from "../components/catalyst/fieldset";
import { Input } from "../components/catalyst/input";
import { PageHeader, Panel } from "../components/ui";
import { UserAvatar } from "../components/UserAvatar";
import { useAction } from "../hooks/useAction";
import { patchMe } from "../lib/api";
import { label } from "../lib/format";

export default function ProfilePage() {
  const { me, api } = useSignedIn();
  const { refreshMe } = useAuth();
  const { busy, run } = useAction();

  const [displayName, setDisplayName] = useState(me.user.displayName);
  const [phone, setPhone] = useState(me.user.phone ?? "");

  const save = (change: () => Promise<string>) =>
    void run(async () => {
      const message = await change();
      await refreshMe();
      return message;
    });

  return (
    <>
      <PageHeader title="My Profile">
        {me.grants.map((grant) => (
          <Badge key={grant.grantId}>
            {label(grant.role)}
            {grant.kind === "org" ? "" : ` (${grant.kind})`}
          </Badge>
        ))}
      </PageHeader>

      <div className="max-w-xl">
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
      </div>
    </>
  );
}
