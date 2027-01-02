import { syncInvitationTask } from "../app/invitation-tasks";
import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { splitDisplayName } from "../domain/person-names";
import { CognitoJwtVerifier } from "aws-jwt-verify";
import { forbidden, unauthorized } from "../../shared/app-error";
import { makeId } from "../../shared/ids";
import { nowIso } from "../../shared/time";
import type { AppRepository } from "../data/repository";
import type { AppRequestContext, User } from "../domain/types";
import { availableDisplayName } from "../domain/user-names";

const COGNITO_USER_POOL_ID = process.env.COGNITO_USER_POOL_ID;
const COGNITO_APP_CLIENT_ID = process.env.COGNITO_APP_CLIENT_ID;

let verifier: ReturnType<typeof CognitoJwtVerifier.create> | undefined;

interface VerifiedJwt {
  email?: string;
  email_verified?: boolean | string;
  name?: string;
  username?: string;
  sub?: string;
  /** When the sign-in happened, in seconds. Refreshed tokens keep it. */
  auth_time?: number;
  "cognito:groups"?: string | string[];
}

function getVerifier() {
  if (!COGNITO_USER_POOL_ID || !COGNITO_APP_CLIENT_ID) {
    throw new Error("COGNITO_USER_POOL_ID and COGNITO_APP_CLIENT_ID are required");
  }

  if (!verifier) {
    verifier = CognitoJwtVerifier.create({
      userPoolId: COGNITO_USER_POOL_ID,
      tokenUse: "id",
      clientId: COGNITO_APP_CLIENT_ID
    });
  }

  return verifier;
}

function parseBearerToken(event: APIGatewayProxyEventV2): string {
  const authHeader = event.headers.authorization ?? event.headers.Authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    throw unauthorized("UNAUTHORIZED", "Missing Bearer token");
  }

  return authHeader.slice("Bearer ".length);
}

function extractGroups(payload: VerifiedJwt): string[] {
  const claim = payload["cognito:groups"];
  if (Array.isArray(claim)) {
    return claim.map(String);
  }

  if (typeof claim === "string") {
    return [claim];
  }

  return [];
}

export async function ensureUser(input: {
  repository: AppRepository;
  email?: string;
  name?: string;
  sub?: string;
}): Promise<User> {
  const now = nowIso();
  const normalizedEmail = input.email?.trim().toLowerCase();

  if (!input.sub) {
    throw unauthorized("UNAUTHORIZED", "Token is missing a subject claim");
  }

  // The immutable Cognito subject is the primary account binding; email is
  // only used to claim pre-provisioned accounts that have never signed in.
  const bySubject = await input.repository.findUserByAuthSubject(input.sub);
  if (bySubject) {
    return bySubject;
  }

  const existingUser = normalizedEmail
    ? await input.repository.findUserByEmail(normalizedEmail)
    : undefined;

  if (!existingUser) {
    const user: User = {
      userId: makeId("user"),
      displayName: await availableDisplayName(
        input.repository,
        input.name?.trim() || normalizedEmail?.split("@")[0] || input.sub
      ),
      ...splitDisplayName(input.name ?? ""),
      email: normalizedEmail,
      status: "active",
      createdAt: now,
      createdBy: "system:auth",
      updatedAt: now,
      claimedAt: now,
      authSubject: input.sub
    };

    try {
      await input.repository.saveUser(user);
    } catch (error) {
      // A first sign-in makes several requests at once, and another may have got there.
      const made = await input.repository.findUserByAuthSubject(input.sub);
      if (made) {
        return made;
      }
      throw error;
    }
    await input.repository.saveAudit({
      auditId: makeId("audit"),
      actorUserId: "system:auth",
      entityType: "User",
      entityId: user.userId,
      action: "create",
      after: user,
      timestamp: now,
      requestContext: {
        source: "auth"
      }
    });

    return user;
  }

  // The account was found by email but is already bound to a different
  // login subject: refuse rather than silently merging identities.
  if (existingUser.authSubject && existingUser.authSubject !== input.sub) {
    throw forbidden(
      "AUTH_SUBJECT_MISMATCH",
      "This account is bound to a different sign-in identity; contact an organizer"
    );
  }

  const updated: User = {
    ...existingUser,
    // Signing in makes a contact a user.
    status: existingUser.status === "contact" ? "active" : existingUser.status,
    archivedAt: existingUser.status === "contact" ? undefined : existingUser.archivedAt,
    authSubject: input.sub,
    claimedAt: existingUser.claimedAt ?? now,
    displayName:
      input.name && existingUser.displayName === existingUser.email
        ? await availableDisplayName(input.repository, input.name, existingUser.userId)
        : existingUser.displayName,
    updatedAt: now
  };

  await input.repository.saveUser(updated);
  await input.repository.saveAudit({
    auditId: makeId("audit"),
    actorUserId: "system:auth",
    entityType: "User",
    entityId: updated.userId,
    action: "claim",
    before: existingUser,
    after: updated,
    timestamp: now,
    requestContext: {
      source: "auth"
    }
  });

  // Signing up settles any task to invite them. The scheduled run does if this fails.
  await syncInvitationTask({
    repository: input.repository,
    actorUserId: updated.userId,
    userId: updated.userId
  }).catch((error) => console.warn("Invitation task not closed", error));

  return updated;
}

// Cognito can stop a session renewing, but its ID token still verifies until it expires.
export function assertSessionCurrent(user: User, authTime: number | undefined): void {
  if (!user.sessionsRevokedAt) {
    return;
  }

  if (!authTime || authTime * 1000 <= Date.parse(user.sessionsRevokedAt)) {
    throw unauthorized("SESSION_REVOKED", "You have been signed out; sign in again");
  }
}

export async function resolveRequestContext(
  event: APIGatewayProxyEventV2,
  repository: AppRepository
): Promise<AppRequestContext> {
  const token = parseBearerToken(event);
  const jwt = (await getVerifier().verify(token)) as VerifiedJwt;
  const groups = extractGroups(jwt);

  const actor = await ensureUser({
    repository,
    email: jwt.email,
    name: jwt.name ?? jwt.username,
    sub: jwt.sub
  });

  assertSessionCurrent(actor, jwt.auth_time);

  if (actor.status !== "active") {
    throw forbidden("USER_INACTIVE", `User '${actor.userId}' is not active`);
  }

  const grants = await repository.listGrantsForUser(actor.userId);

  return {
    actor,
    verifiedEmail:
      String(jwt.email_verified) === "true" ? jwt.email?.trim().toLowerCase() : undefined,
    grants,
    cognitoGroups: groups,
    requestId: event.requestContext.requestId,
    sourceIp: event.requestContext.http.sourceIp
  };
}
