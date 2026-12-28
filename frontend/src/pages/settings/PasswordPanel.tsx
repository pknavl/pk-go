import { useState } from "react";
import { useSignedIn } from "../../auth/AuthContext";
import { Button } from "../../components/catalyst/button";
import { Description, Field, FieldGroup, Label } from "../../components/catalyst/fieldset";
import { Input } from "../../components/catalyst/input";
import { FormDialog, Loading, Panel } from "../../components/ui";
import { useAction } from "../../hooks/useAction";
import { useResource } from "../../hooks/useResource";
import {
  addPassword,
  changePassword,
  confirmPasswordReset,
  hasPassword,
  requestPasswordReset
} from "../../lib/auth";

export function PasswordPanel() {
  const { me } = useSignedIn();
  const { busy, run } = useAction();
  const [passwords, setPasswords] = useState({ current: "", next: "" });
  const [reset, setReset] = useState<{ code: string; password: string } | null>(null);
  const email = me.user.email ?? "";
  const existing = useResource(hasPassword);
  // If Cognito can't be asked, offer the usual change form.
  const adding = existing.data === false;

  return (
    <>
      <Panel
        title={adding ? "Add a password" : "Password"}
        description={
          adding
            ? "You currently sign in with an email code. Add a password to be able to use either."
            : undefined
        }
      >
        {existing.loading ? (
          <Loading />
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void run(async () => {
                if (adding) {
                  await addPassword({ newPassword: passwords.next });
                } else {
                  await changePassword({
                    oldPassword: passwords.current,
                    newPassword: passwords.next
                  });
                }
                setPasswords({ current: "", next: "" });
                await existing.reload();
                return adding ? "Password added" : "Password changed";
              });
            }}
          >
            <FieldGroup>
              {adding ? null : (
                <Field>
                  <Label>Current password</Label>
                  <Input
                    type="password"
                    autoComplete="current-password"
                    value={passwords.current}
                    onChange={(e) => setPasswords({ ...passwords, current: e.target.value })}
                  />
                </Field>
              )}
              <Field>
                <Label>New password</Label>
                <Input
                  type="password"
                  autoComplete="new-password"
                  value={passwords.next}
                  onChange={(e) => setPasswords({ ...passwords, next: e.target.value })}
                />
                <Description>
                  At least 8 characters, with upper and lower case and a number.
                </Description>
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="submit"
                  disabled={busy || (!adding && !passwords.current) || !passwords.next}
                >
                  {adding ? "Add Password" : "Update Password"}
                </Button>
                {adding ? null : (
                  <Button
                    outline
                    disabled={busy || !email}
                    onClick={() =>
                      void run(async () => {
                        await requestPasswordReset({ username: email });
                        setReset({ code: "", password: "" });
                        return `Password reset code sent to ${email}`;
                      })
                    }
                  >
                    Forgot Password?
                  </Button>
                )}
              </div>
            </FieldGroup>
          </form>
        )}
      </Panel>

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
