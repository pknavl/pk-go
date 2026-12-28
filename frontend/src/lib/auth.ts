import {
  confirmResetPassword,
  confirmSignIn,
  confirmUserAttribute,
  fetchAuthSession,
  resetPassword,
  signIn,
  signOut,
  updatePassword,
  updateUserAttribute
} from "aws-amplify/auth";
import { getConfig } from "./config";

export interface SessionIdentity {
  username: string;
  roles: string[];
  token: string;
}

export interface LoginResult {
  nextStep:
    | {
        kind: "done";
      }
    | {
        kind: "new_password_required";
      }
    | {
        kind: "email_code_required";
      };
}

// Amplify refuses to sign in over an existing session, so end it first.
export async function loginWithPassword(input: { username: string; password: string }) {
  await signOut();
  const result = await signIn({
    username: input.username,
    password: input.password,
    options: {
      authFlowType: "USER_AUTH",
      preferredChallenge: "PASSWORD"
    }
  });

  if (result.isSignedIn) {
    return { nextStep: { kind: "done" } } satisfies LoginResult;
  }

  if (result.nextStep.signInStep === "CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED") {
    return { nextStep: { kind: "new_password_required" } } satisfies LoginResult;
  }

  if (result.nextStep.signInStep === "CONFIRM_SIGN_IN_WITH_EMAIL_CODE") {
    return { nextStep: { kind: "email_code_required" } } satisfies LoginResult;
  }

  throw new Error(`Unsupported sign-in step: ${result.nextStep.signInStep}`);
}

export async function loginWithEmailOtp(input: { username: string }) {
  await signOut();
  const result = await signIn({
    username: input.username,
    options: {
      authFlowType: "USER_AUTH",
      preferredChallenge: "EMAIL_OTP"
    }
  });

  if (result.isSignedIn) {
    return { nextStep: { kind: "done" } } satisfies LoginResult;
  }

  if (result.nextStep.signInStep === "CONFIRM_SIGN_IN_WITH_EMAIL_CODE") {
    return { nextStep: { kind: "email_code_required" } } satisfies LoginResult;
  }

  throw new Error(`Unsupported sign-in step: ${result.nextStep.signInStep}`);
}

export async function completeNewPassword(input: { password: string }) {
  const result = await confirmSignIn({
    challengeResponse: input.password
  });

  if (!result.isSignedIn) {
    throw new Error(
      `Unsupported sign-in step after password update: ${result.nextStep.signInStep}`
    );
  }

  return { nextStep: { kind: "done" } } satisfies LoginResult;
}

export async function confirmEmailOtp(input: { code: string }) {
  const result = await confirmSignIn({
    challengeResponse: input.code
  });

  if (!result.isSignedIn) {
    throw new Error(`Unsupported sign-in step after email code: ${result.nextStep.signInStep}`);
  }

  return { nextStep: { kind: "done" } } satisfies LoginResult;
}

export async function requestPasswordReset(input: { username: string }) {
  return resetPassword({ username: input.username });
}

export async function confirmPasswordReset(input: {
  username: string;
  code: string;
  password: string;
}) {
  await confirmResetPassword({
    username: input.username,
    confirmationCode: input.code,
    newPassword: input.password
  });
}

export async function changePassword(input: { oldPassword: string; newPassword: string }) {
  await updatePassword({
    oldPassword: input.oldPassword,
    newPassword: input.newPassword
  });
}

/** Returns whether Cognito emailed a code that must be confirmed. */
export async function startEmailChange(input: { email: string }): Promise<boolean> {
  const { nextStep } = await updateUserAttribute({
    userAttribute: { attributeKey: "email", value: input.email }
  });
  return nextStep.updateAttributeStep === "CONFIRM_ATTRIBUTE_WITH_CODE";
}

export async function confirmEmailChange(input: { code: string }) {
  await confirmUserAttribute({ userAttributeKey: "email", confirmationCode: input.code });
}

/** Fetches new tokens so that they carry changed attributes. */
export async function refreshSession() {
  await fetchAuthSession({ forceRefresh: true });
}

// Amplify has no calls for users without a password, so these go to Cognito directly.
async function cognito<T>(operation: string, input: Record<string, string>): Promise<T> {
  const accessToken = (await fetchAuthSession()).tokens?.accessToken?.toString();
  if (!accessToken) {
    throw new Error("No active Cognito session");
  }

  const region = getConfig().userPoolId.split("_")[0];
  const response = await fetch(`https://cognito-idp.${region}.amazonaws.com/`, {
    method: "POST",
    headers: {
      "content-type": "application/x-amz-json-1.1",
      "x-amz-target": `AWSCognitoIdentityProviderService.${operation}`
    },
    body: JSON.stringify({ ...input, AccessToken: accessToken })
  });
  const payload = (await response.json()) as T & { message?: string };
  if (!response.ok) {
    throw new Error(payload.message ?? `Cognito ${operation} failed (${response.status})`);
  }
  return payload;
}

/** False for someone who only signs in with email codes. */
export async function hasPassword(): Promise<boolean> {
  const factors = await cognito<{ ConfiguredUserAuthFactors?: string[] }>("GetUserAuthFactors", {});
  return factors.ConfiguredUserAuthFactors?.includes("PASSWORD") ?? false;
}

export async function addPassword(input: { newPassword: string }) {
  await cognito("ChangePassword", { ProposedPassword: input.newPassword });
}

export async function logout() {
  await signOut();
}

// Amplify renews an expired ID token here using the refresh token.
export async function getIdToken(): Promise<string | undefined> {
  const session = await fetchAuthSession();
  return session.tokens?.idToken?.toString();
}

export async function getSessionIdentity(): Promise<SessionIdentity> {
  const session = await fetchAuthSession();
  const idToken = session.tokens?.idToken?.toString();

  if (!idToken) {
    throw new Error("No active Cognito ID token found");
  }

  const payload = session.tokens?.idToken?.payload;
  const username = String(payload?.email ?? payload?.username ?? payload?.sub ?? "unknown");

  const groupsRaw = payload?.["cognito:groups"];
  const roles = Array.isArray(groupsRaw)
    ? groupsRaw.map((value) => String(value))
    : typeof groupsRaw === "string"
      ? [groupsRaw]
      : [];

  return {
    username,
    roles,
    token: idToken
  };
}
