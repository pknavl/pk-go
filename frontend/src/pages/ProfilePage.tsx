import { useState } from "react";
import { useAuth, useSignedIn } from "../auth/AuthContext";
import { Button } from "../components/catalyst/button";
import { ErrorMessage, Field, FieldGroup, Label } from "../components/catalyst/fieldset";
import { Input } from "../components/catalyst/input";
import { isAcceptablePhone, PhoneField } from "../components/PhoneField";
import { FormDialog, PageHeader, Panel } from "../components/ui";
import { UserAvatar } from "../components/UserAvatar";
import { useAction } from "../hooks/useAction";
import { checkMyEmail, patchMe, syncMyEmail } from "../lib/api";
import { confirmEmailChange, refreshSession, startEmailChange } from "../lib/auth";
import { formatPhone, isEmail } from "../lib/contact";

export default function ProfilePage() {
  const { me, api } = useSignedIn();
  const { refreshMe } = useAuth();
  const { busy, run } = useAction();

  const [form, setForm] = useState({
    firstName: me.user.firstName ?? "",
    lastName: me.user.lastName ?? "",
    displayName: me.user.displayName,
    email: me.user.email ?? "",
    phone: formatPhone(me.user.phone ?? "")
  });
  /** Set while a new address awaits its code; "confirmed" once Cognito has accepted it. */
  const [pending, setPending] = useState<{ code: string; confirmed: boolean } | null>(null);

  const email = form.email.trim().toLowerCase();
  const emailChanged = email !== (me.user.email ?? "").toLowerCase();
  const emailError = emailChanged && !isEmail(email) ? "Enter a valid email address." : "";
  const phoneError = !isAcceptablePhone(form.phone, me.user.phone);

  const bind = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (event: { target: { value: string } }) =>
      setForm((current) => ({ ...current, [key]: event.target.value }))
  });

  async function finishEmailChange() {
    await refreshSession();
    await syncMyEmail(api);
    await refreshMe();
    setPending(null);
  }

  // The new address was never saved, so the field goes back to the one that is.
  function cancelEmailChange() {
    setPending(null);
    setForm((current) => ({ ...current, email: me.user.email ?? "" }));
  }

  const save = () =>
    void run(async () => {
      if (emailChanged) {
        await checkMyEmail({ ...api, email });
      }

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

      if (!emailChanged) {
        return "Profile saved";
      }

      if (await startEmailChange({ email })) {
        setPending({ code: "", confirmed: false });
        return `Profile saved. Enter the code sent to ${email}`;
      }

      // Cognito already has this address, so only our record was behind.
      await finishEmailChange();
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
              <Field>
                <Label>Email</Label>
                <Input
                  type="email"
                  autoComplete="email"
                  invalid={Boolean(emailError)}
                  {...bind("email")}
                />
                {emailError ? <ErrorMessage>{emailError}</ErrorMessage> : null}
              </Field>
              <PhoneField
                value={form.phone}
                saved={me.user.phone}
                onChange={(phone) => setForm((current) => ({ ...current, phone }))}
              />
              <Button
                type="submit"
                disabled={busy || !form.displayName.trim() || Boolean(emailError) || phoneError}
              >
                Save Profile
              </Button>
            </FieldGroup>
          </form>
        </Panel>
      </div>

      <FormDialog
        open={pending !== null}
        onClose={cancelEmailChange}
        title="Verify your new email"
        submitLabel="Verify Email"
        busy={busy}
        onSubmit={() =>
          void run(async () => {
            // A code works once, so a retry after a later failure must not resend it.
            if (!pending!.confirmed) {
              await confirmEmailChange({ code: pending!.code.trim() });
              setPending({ ...pending!, confirmed: true });
            }
            await finishEmailChange();
            return "Email address changed";
          })
        }
      >
        <Field>
          <Label>Email code</Label>
          <Input
            required
            autoComplete="one-time-code"
            value={pending?.code ?? ""}
            onChange={(e) => setPending({ confirmed: false, code: e.target.value })}
          />
        </Field>
      </FormDialog>
    </>
  );
}
