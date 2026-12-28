// Sign-in must not reveal which addresses have accounts, so anything Cognito says about
// the account itself is replaced. Network and rate-limit failures are left to show.

const ACCOUNT_ERRORS = [
  "NotAuthorizedException",
  "UserNotFoundException",
  "UserNotConfirmedException",
  "PasswordResetRequiredException",
  "InvalidParameterException"
];

const CODE_ERRORS = [
  ...ACCOUNT_ERRORS,
  "CodeMismatchException",
  "ExpiredCodeException",
  // Confirming when no code was ever requested.
  "SignInException"
];

const name = (error: unknown) => (error instanceof Error ? error.name : "");

export function isAccountError(error: unknown): boolean {
  return (
    ACCOUNT_ERRORS.includes(name(error)) ||
    // An unknown address can be offered a different kind of challenge.
    (error instanceof Error && error.message.startsWith("Unsupported sign-in step"))
  );
}

export function passwordSignInError(error: unknown): unknown {
  return isAccountError(error) ? new Error("Incorrect email or password.") : error;
}

export function codeError(error: unknown): unknown {
  return CODE_ERRORS.includes(name(error))
    ? new Error("That code is invalid or has expired.")
    : error;
}
