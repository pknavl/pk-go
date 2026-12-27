import { useState } from "react";
import { useAuth, useSignedIn } from "../auth/AuthContext";
import { Button } from "../components/catalyst/button";
import { Field, FieldGroup, Label } from "../components/catalyst/fieldset";
import { Input } from "../components/catalyst/input";
import { isAcceptablePhone, PhoneField } from "../components/PhoneField";
import { PageHeader, Panel } from "../components/ui";
import { UserAvatar } from "../components/UserAvatar";
import { useAction } from "../hooks/useAction";
import { patchMe } from "../lib/api";
import { formatPhone } from "../lib/contact";

export default function ProfilePage() {
  const { me, api } = useSignedIn();
  const { refreshMe } = useAuth();
  const { busy, run } = useAction();

  const [form, setForm] = useState({
    firstName: me.user.firstName ?? "",
    lastName: me.user.lastName ?? "",
    displayName: me.user.displayName,
    phone: formatPhone(me.user.phone ?? "")
  });
  const phoneError = !isAcceptablePhone(form.phone, me.user.phone);

  const bind = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (event: { target: { value: string } }) =>
      setForm((current) => ({ ...current, [key]: event.target.value }))
  });

  const save = () =>
    void run(async () => {
      const { firstName, lastName, displayName, phone } = form;
      const { user } = await patchMe({
        ...api,
        body: { firstName, lastName, displayName, phone }
      });
      setForm((current) => ({
        ...current,
        phone: user.phone ? formatPhone(user.phone) : current.phone
      }));
      await refreshMe();

      return "Profile saved";
    });

  return (
    <>
      <PageHeader title="Profile" />

      <div className="max-w-xl">
        <Panel title="Details">
          <div className="mb-6 flex items-center gap-4">
            <UserAvatar src={me.user.photoUrl} className="size-16 text-2xl" />
            <p className="text-sm text-zinc-500">Profile photo</p>
          </div>
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            <FieldGroup>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <Label>First Name</Label>
                  <Input autoComplete="given-name" {...bind("firstName")} />
                </Field>
                <Field>
                  <Label>Last Name</Label>
                  <Input autoComplete="family-name" {...bind("lastName")} />
                </Field>
              </div>
              <Field>
                <Label>Display Name</Label>
                <Input required {...bind("displayName")} />
              </Field>
              <PhoneField
                value={form.phone}
                saved={me.user.phone}
                onChange={(phone) => setForm((current) => ({ ...current, phone }))}
              />
              <Button type="submit" disabled={busy || !form.displayName.trim() || phoneError}>
                Save Profile
              </Button>
            </FieldGroup>
          </form>
        </Panel>
      </div>
    </>
  );
}
