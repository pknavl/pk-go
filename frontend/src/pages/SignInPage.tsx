import { FormEvent, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { AuthLayout } from "../components/catalyst/auth-layout";
import { Button } from "../components/catalyst/button";
import { Field, FieldGroup, Label } from "../components/catalyst/fieldset";
import { Heading } from "../components/catalyst/heading";
import { Input } from "../components/catalyst/input";
import { Text } from "../components/catalyst/text";
import { Logo } from "../components/Logo";
import {
  completeNewPassword,
  confirmEmailOtp,
  confirmPasswordReset,
  loginWithEmailOtp,
  loginWithPassword,
  requestPasswordReset
} from "../lib/auth";
import { errorMessage } from "../lib/format";
import { codeError, isAccountError, passwordSignInError } from "../lib/signInErrors";

type Step = "sign_in" | "new_password" | "email_code" | "password_reset";

export default function SignInPage() {
  const { completeSignIn, signedOutReason } = useAuth();
  const [step, setStep] = useState<Step>("sign_in");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [code, setCode] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function attempt(progress: string, failure: string, action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setStatus(progress);
    try {
      await action();
    } catch (value) {
      setError(errorMessage(value));
      setStatus(failure);
    } finally {
      setBusy(false);
    }
  }

  function goTo(next: Step, message = "") {
    setStep(next);
    setCode("");
    setNewPassword("");
    setError("");
    setStatus(message);
  }

  // Said whether or not the address has an account.
  const codeSent = () => `If an account exists for ${username}, a code is on its way`;

  const signIn = () =>
    attempt("Signing in…", "Sign in failed", async () => {
      const { nextStep } = await loginWithPassword({ username, password }).catch((failure) => {
        throw passwordSignInError(failure);
      });
      if (nextStep.kind === "new_password_required") {
        goTo("new_password", "Set a new password to complete sign in");
      } else if (nextStep.kind === "email_code_required") {
        goTo("email_code", `Enter the code sent to ${username}`);
      } else {
        await completeSignIn();
      }
    });

  const requestCode = () =>
    attempt("Requesting sign-in code…", "Email-code sign in failed", async () => {
      try {
        const { nextStep } = await loginWithEmailOtp({ username });
        if (nextStep.kind !== "email_code_required") {
          await completeSignIn();
          return;
        }
      } catch (failure) {
        if (!isAccountError(failure)) {
          throw failure;
        }
      }
      goTo("email_code", codeSent());
    });

  const requestReset = () =>
    attempt("Sending password setup/reset email…", "Password setup/reset failed", async () => {
      try {
        await requestPasswordReset({ username });
      } catch (failure) {
        if (!isAccountError(failure)) {
          throw failure;
        }
      }
      goTo("password_reset", codeSent());
    });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) {
      return;
    }

    if (step === "email_code") {
      void attempt("Confirming sign-in code…", "Email-code confirmation failed", async () => {
        await confirmEmailOtp({ code }).catch((failure) => {
          throw codeError(failure);
        });
        await completeSignIn();
      });
    } else if (step === "new_password") {
      void attempt("Updating password…", "Password update failed", async () => {
        await completeNewPassword({ password: newPassword });
        await completeSignIn();
      });
    } else if (step === "password_reset") {
      void attempt("Saving new password…", "Password setup/reset failed", async () => {
        await confirmPasswordReset({ username, code, password: newPassword }).catch((failure) => {
          throw codeError(failure);
        });
        setPassword(newPassword);
        goTo("sign_in", "Password saved. You can now sign in with password or email code.");
      });
    } else {
      void signIn();
    }
  }

  return (
    <AuthLayout>
      <form onSubmit={submit} className="w-full max-w-sm">
        <div className="mb-8 flex items-center gap-3">
          <Logo className="size-12" />
          <p className="text-xl/6 font-bold text-accent">PK GO</p>
        </div>
        <Heading>Sign in to your account</Heading>
        <Text className="mt-2" role="status">
          {status || signedOutReason || "For organizers, presenters and volunteers."}
        </Text>

        <FieldGroup className="mt-8">
          <Field>
            <Label>Email</Label>
            <Input
              type="email"
              name="email"
              autoComplete="username"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </Field>

          {step === "sign_in" ? (
            <Field>
              <Label>Password</Label>
              <Input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
          ) : null}

          {step === "email_code" || step === "password_reset" ? (
            <Field>
              <Label>Email code</Label>
              <Input
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </Field>
          ) : null}

          {step === "new_password" || step === "password_reset" ? (
            <Field>
              <Label>New password</Label>
              <Input
                type="password"
                autoComplete="new-password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </Field>
          ) : null}
        </FieldGroup>

        {error ? (
          <p role="alert" className="mt-4 text-sm text-red-600 dark:text-red-400">
            {error}
          </p>
        ) : null}

        <div className="mt-8 flex flex-col gap-3">
          {step === "sign_in" ? (
            <>
              <Button type="submit" disabled={busy}>
                Sign In
              </Button>
              <Button outline disabled={busy || !username} onClick={() => void requestCode()}>
                Email Me a Code
              </Button>
              <Button plain disabled={busy || !username} onClick={() => void requestReset()}>
                Create or Reset Password
              </Button>
            </>
          ) : null}

          {step === "new_password" ? (
            <>
              <Text>This invited account needs a permanent password before continuing.</Text>
              <Button type="submit" disabled={busy}>
                Set New Password
              </Button>
              <Button plain disabled={busy} onClick={() => goTo("sign_in")}>
                Back to Sign In
              </Button>
            </>
          ) : null}

          {step === "email_code" ? (
            <>
              <Button type="submit" disabled={busy}>
                Confirm Code
              </Button>
              <Button outline disabled={busy} onClick={() => void requestCode()}>
                Resend Code
              </Button>
              <Button plain disabled={busy} onClick={() => goTo("sign_in")}>
                Use Password Instead
              </Button>
            </>
          ) : null}

          {step === "password_reset" ? (
            <>
              <Text>
                Use the email code to create or reset your password. Email-code sign-in remains
                available after this.
              </Text>
              <Button type="submit" disabled={busy}>
                Save Password
              </Button>
              <Button outline disabled={busy} onClick={() => void requestReset()}>
                Resend Password Email
              </Button>
              <Button plain disabled={busy} onClick={() => goTo("sign_in")}>
                Back to Sign In
              </Button>
            </>
          ) : null}
        </div>
      </form>
    </AuthLayout>
  );
}
