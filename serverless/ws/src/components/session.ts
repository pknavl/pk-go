export interface SessionUser {
  userId: string;
  status: string;
  sessionsRevokedAt?: string;
}

// The same rules the app API applies to every request.
export function assertSessionAllowed(
  user: SessionUser | undefined,
  authTime: number | undefined
): asserts user is SessionUser {
  if (!user || user.status !== "active") {
    throw new Error("No active account for this sign-in");
  }

  if (
    user.sessionsRevokedAt &&
    (!authTime || authTime * 1000 <= Date.parse(user.sessionsRevokedAt))
  ) {
    throw new Error("You have been signed out; sign in again");
  }
}
