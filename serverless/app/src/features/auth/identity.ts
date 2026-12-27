import {
  AdminAddUserToGroupCommand,
  AdminCreateUserCommand,
  AdminDisableUserCommand,
  AdminEnableUserCommand,
  AdminGetUserCommand,
  AdminListGroupsForUserCommand,
  AdminRemoveUserFromGroupCommand,
  AdminResetUserPasswordCommand,
  AdminUpdateUserAttributesCommand,
  AdminUserGlobalSignOutCommand,
  AliasExistsException,
  CognitoIdentityProviderClient,
  UserNotFoundException
} from "@aws-sdk/client-cognito-identity-provider";
import { randomInt } from "node:crypto";
import { conflict } from "../../shared/app-error";
import type { Grant, User } from "../domain/types";

const COGNITO_USER_POOL_ID = process.env.COGNITO_USER_POOL_ID;

const managedGroupNames = ["admin", "organizer", "presenter", "emcee", "volunteer"] as const;

export interface IdentitySyncResult {
  groups: string[];
  accountExists: boolean;
}

export interface IdentityAccountResult extends IdentitySyncResult {
  enabled?: boolean;
  userStatus?: string;
}

export interface IdentityInviteResult extends IdentitySyncResult {
  invitationSent: boolean;
}

export interface IdentityPasswordResetResult extends IdentityAccountResult {
  passwordResetSent: boolean;
}

export interface IdentityAccountToggleResult extends IdentityAccountResult {
  accountUpdated: boolean;
}

export interface IdentityService {
  /** Moves the user's account to a new sign-in address. False when they have no account. */
  changeEmail(user: User, email: string): Promise<boolean>;
  syncUser(user: User, grants: Grant[]): Promise<IdentitySyncResult>;
  inviteUser(user: User, grants: Grant[]): Promise<IdentityInviteResult>;
  getAccount(user: User, grants: Grant[]): Promise<IdentityAccountResult>;
  resetPassword(user: User, grants: Grant[]): Promise<IdentityPasswordResetResult>;
  disableAccount(user: User, grants: Grant[]): Promise<IdentityAccountToggleResult>;
  enableAccount(user: User, grants: Grant[]): Promise<IdentityAccountToggleResult>;
}

function isPasswordlessEligible(grants: Grant[]): boolean {
  const now = new Date().toISOString();
  const activeGrants = grants.filter((grant) => activeGrant(grant, now));

  return (
    activeGrants.length > 0 &&
    activeGrants.every(
      (grant) =>
        grant.kind === "event" &&
        (grant.role === "presenter" || grant.role === "emcee" || grant.role === "volunteer")
    )
  );
}

function activeGrant(grant: Grant, now: string): boolean {
  return !grant.expiresAt || grant.expiresAt >= now;
}

function desiredGroupsFor(grants: Grant[]): string[] {
  const now = new Date().toISOString();
  const groups = new Set<string>();

  for (const grant of grants) {
    if (!activeGrant(grant, now)) {
      continue;
    }

    if (grant.kind === "org" && (grant.role === "admin" || grant.role === "organizer")) {
      groups.add(grant.role);
      continue;
    }

    if (grant.kind === "event" && managedGroupNames.includes(grant.role)) {
      groups.add(grant.role);
      continue;
    }

    if (grant.kind === "standing" && grant.role === "volunteer") {
      groups.add("volunteer");
    }
  }

  return Array.from(groups).sort();
}

function userAttributes(user: User) {
  const attributes = [
    { Name: "email", Value: user.email ?? "" },
    { Name: "email_verified", Value: "true" }
  ];

  if (user.displayName.trim()) {
    attributes.push({ Name: "name", Value: user.displayName.trim() });
  }

  return attributes;
}

function generateTemporaryPassword(): string {
  const lower = "abcdefghjkmnpqrstuvwxyz";
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const digits = "23456789";
  const all = `${lower}${upper}${digits}`;
  const password = [
    lower[randomInt(lower.length)],
    upper[randomInt(upper.length)],
    digits[randomInt(digits.length)]
  ];

  while (password.length < 16) {
    password.push(all[randomInt(all.length)]);
  }

  for (let index = password.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    [password[index], password[swapIndex]] = [password[swapIndex]!, password[index]!];
  }

  return password.join("");
}

export function createIdentityService(): IdentityService {
  if (!COGNITO_USER_POOL_ID) {
    throw new Error("COGNITO_USER_POOL_ID is required");
  }

  const client = new CognitoIdentityProviderClient({});

  async function lookupUser(email: string) {
    try {
      return await client.send(
        new AdminGetUserCommand({
          UserPoolId: COGNITO_USER_POOL_ID,
          Username: email
        })
      );
    } catch (error) {
      if (error instanceof UserNotFoundException) {
        return undefined;
      }

      throw error;
    }
  }

  // Best effort: the change that calls for it has already been made, and the API
  // refuses the old tokens by itself.
  async function endSessions(email: string): Promise<void> {
    try {
      await client.send(
        new AdminUserGlobalSignOutCommand({
          UserPoolId: COGNITO_USER_POOL_ID,
          Username: email
        })
      );
    } catch (error) {
      console.error("Could not revoke Cognito sessions", error);
    }
  }

  async function syncGroups(email: string, desiredGroups: string[]): Promise<IdentitySyncResult> {
    const cognitoUser = await lookupUser(email);
    if (!cognitoUser) {
      return {
        groups: desiredGroups,
        accountExists: false
      };
    }

    const currentGroupsResponse = await client.send(
      new AdminListGroupsForUserCommand({
        UserPoolId: COGNITO_USER_POOL_ID,
        Username: email
      })
    );
    const currentGroups = new Set(
      (currentGroupsResponse.Groups ?? []).map((group) => group.GroupName)
    );

    for (const groupName of desiredGroups) {
      if (currentGroups.has(groupName)) {
        continue;
      }

      await client.send(
        new AdminAddUserToGroupCommand({
          UserPoolId: COGNITO_USER_POOL_ID,
          Username: email,
          GroupName: groupName
        })
      );
    }

    for (const groupName of managedGroupNames) {
      if (!currentGroups.has(groupName) || desiredGroups.includes(groupName)) {
        continue;
      }

      await client.send(
        new AdminRemoveUserFromGroupCommand({
          UserPoolId: COGNITO_USER_POOL_ID,
          Username: email,
          GroupName: groupName
        })
      );
    }

    return {
      groups: desiredGroups,
      accountExists: true
    };
  }

  async function accountFor(
    email: string,
    fallbackGroups: string[]
  ): Promise<IdentityAccountResult> {
    const cognitoUser = await lookupUser(email);
    if (!cognitoUser) {
      return {
        groups: fallbackGroups,
        accountExists: false
      };
    }

    const currentGroupsResponse = await client.send(
      new AdminListGroupsForUserCommand({
        UserPoolId: COGNITO_USER_POOL_ID,
        Username: email
      })
    );

    return {
      groups: (currentGroupsResponse.Groups ?? [])
        .flatMap((group) => (group.GroupName ? [group.GroupName] : []))
        .sort(),
      accountExists: true,
      enabled: cognitoUser.Enabled,
      userStatus: cognitoUser.UserStatus
    };
  }

  return {
    async changeEmail(user, email) {
      const current = user.email?.trim().toLowerCase();
      if (!current || !(await lookupUser(current))) {
        return false;
      }

      try {
        // Marked verified: an administrator vouches for it, and the old mailbox may be lost.
        await client.send(
          new AdminUpdateUserAttributesCommand({
            UserPoolId: COGNITO_USER_POOL_ID,
            Username: current,
            UserAttributes: [
              { Name: "email", Value: email },
              { Name: "email_verified", Value: "true" }
            ]
          })
        );
      } catch (error) {
        if (error instanceof AliasExistsException) {
          throw conflict("EMAIL_TAKEN", "That email address belongs to another account");
        }

        throw error;
      }

      await endSessions(email);

      return true;
    },

    async syncUser(user, grants) {
      if (!user.email) {
        return { groups: [], accountExists: false };
      }

      return syncGroups(user.email.trim().toLowerCase(), desiredGroupsFor(grants));
    },

    async getAccount(user, grants) {
      if (!user.email) {
        return { groups: desiredGroupsFor(grants), accountExists: false };
      }

      const email = user.email.trim().toLowerCase();
      return accountFor(email, desiredGroupsFor(grants));
    },

    async inviteUser(user, grants) {
      if (!user.email) {
        throw new Error("User email is required to invite a Cognito account");
      }

      const email = user.email.trim().toLowerCase();
      const existing = await lookupUser(email);
      let invitationSent = false;
      const passwordlessEligible = isPasswordlessEligible(grants);

      if (!existing) {
        await client.send(
          new AdminCreateUserCommand({
            UserPoolId: COGNITO_USER_POOL_ID,
            Username: email,
            DesiredDeliveryMediums: ["EMAIL"],
            UserAttributes: userAttributes({ ...user, email }),
            ...(passwordlessEligible ? {} : { TemporaryPassword: generateTemporaryPassword() })
          })
        );
        invitationSent = true;
      } else if (existing.UserStatus === "FORCE_CHANGE_PASSWORD") {
        await client.send(
          new AdminCreateUserCommand({
            UserPoolId: COGNITO_USER_POOL_ID,
            Username: email,
            DesiredDeliveryMediums: ["EMAIL"],
            UserAttributes: userAttributes({ ...user, email }),
            MessageAction: "RESEND"
          })
        );
        invitationSent = true;
      }

      const synced = await syncGroups(email, desiredGroupsFor(grants));
      return {
        ...synced,
        invitationSent
      };
    },

    async resetPassword(user, grants) {
      if (!user.email) {
        throw new Error("User email is required to reset a Cognito password");
      }

      const email = user.email.trim().toLowerCase();
      const account = await accountFor(email, desiredGroupsFor(grants));
      if (!account.accountExists) {
        return {
          ...account,
          passwordResetSent: false
        };
      }

      await client.send(
        new AdminResetUserPasswordCommand({
          UserPoolId: COGNITO_USER_POOL_ID,
          Username: email
        })
      );

      return {
        ...account,
        passwordResetSent: true
      };
    },

    async disableAccount(user, grants) {
      if (!user.email) {
        throw new Error("User email is required to disable a Cognito account");
      }

      const email = user.email.trim().toLowerCase();
      const account = await accountFor(email, desiredGroupsFor(grants));
      if (!account.accountExists) {
        return {
          ...account,
          accountUpdated: false
        };
      }

      await client.send(
        new AdminDisableUserCommand({
          UserPoolId: COGNITO_USER_POOL_ID,
          Username: email
        })
      );
      // Otherwise enabling the account again would revive the old sessions.
      await endSessions(email);

      return {
        ...account,
        enabled: false,
        accountUpdated: true
      };
    },

    async enableAccount(user, grants) {
      if (!user.email) {
        throw new Error("User email is required to enable a Cognito account");
      }

      const email = user.email.trim().toLowerCase();
      const account = await accountFor(email, desiredGroupsFor(grants));
      if (!account.accountExists) {
        return {
          ...account,
          accountUpdated: false
        };
      }

      await client.send(
        new AdminEnableUserCommand({
          UserPoolId: COGNITO_USER_POOL_ID,
          Username: email
        })
      );

      return {
        ...account,
        enabled: true,
        accountUpdated: true
      };
    }
  };
}
