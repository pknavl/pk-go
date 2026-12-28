import { beforeEach, describe, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => [] as { name: string; input: Record<string, unknown> }[]);
const account = vi.hoisted(() => ({ status: undefined as string | undefined }));

vi.mock("@aws-sdk/client-cognito-identity-provider", async (original) => {
  vi.stubEnv("COGNITO_USER_POOL_ID", "pool");
  const actual = await original<typeof import("@aws-sdk/client-cognito-identity-provider")>();
  return {
    ...actual,
    CognitoIdentityProviderClient: class {
      async send(command: { constructor: { name: string }; input: Record<string, unknown> }) {
        const name = command.constructor.name;
        sent.push({ name, input: command.input });
        if (name === "AdminGetUserCommand" && account.status) {
          return { UserStatus: account.status };
        }
        if (name === "AdminGetUserCommand") {
          throw new actual.UserNotFoundException({ message: "none", $metadata: {} });
        }
        return {};
      }
    }
  };
});

import { createIdentityService } from "../src/features/auth/identity";
import type { User } from "../src/features/domain/types";

const user = { userId: "user-1", displayName: "Jill", email: "jill@example.org" } as User;
const writes = () => sent.filter(({ name }) => name === "AdminCreateUserCommand");

describe("invitations", () => {
  beforeEach(() => {
    sent.length = 0;
    account.status = undefined;
  });

  it("creates the account without a password, whatever their role", async () => {
    await createIdentityService().inviteUser(user, [
      { grantId: "org:organizer", userId: "user-1", kind: "org", role: "organizer" } as never
    ]);

    expect(writes()).toHaveLength(1);
    expect(writes()[0]!.input).not.toHaveProperty("TemporaryPassword");
  });

  it("makes the account again to resend to someone who has not signed in", async () => {
    account.status = "CONFIRMED";

    const result = await createIdentityService().inviteUser(user, []);

    expect(result.invitationSent).toBe(true);
    expect(sent.map(({ name }) => name)).toEqual(
      expect.arrayContaining(["AdminDeleteUserCommand", "AdminCreateUserCommand"])
    );
  });

  it("leaves the account of someone who has signed in alone", async () => {
    account.status = "CONFIRMED";

    const result = await createIdentityService().inviteUser({ ...user, authSubject: "sub" }, []);

    expect(result.invitationSent).toBe(false);
    expect(sent.map(({ name }) => name)).not.toContain("AdminDeleteUserCommand");
  });
});
