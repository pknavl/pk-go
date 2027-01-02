import { foldName } from "../src/features/domain/records";
import { describe, expect, it } from "vitest";
import { assertSessionCurrent, ensureUser } from "../src/features/auth/context";
import type { AppRepository } from "../src/features/data/repository";
import type { AuditEntry, User } from "../src/features/domain/types";

interface State {
  users: User[];
  audits: AuditEntry[];
}

function makeUser(overrides: Partial<User> = {}): User {
  return {
    userId: "user-1",
    displayName: "Pat Presenter",
    email: "pat@example.org",
    status: "active",
    createdAt: "2026-01-01T00:00:00.000Z",
    createdBy: "system",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides
  };
}

function createRepository(state: State): AppRepository {
  const stub = {
    async findUserById(userId: string) {
      return state.users.find((user) => user.userId === userId);
    },
    async findUserByEmail(email: string) {
      const normalized = email.trim().toLowerCase();
      return state.users.find((user) => user.email?.trim().toLowerCase() === normalized);
    },
    async findUserByDisplayName(name: string) {
      return state.users.find((user) => foldName(user.displayName) === foldName(name));
    },
    async findUserByAuthSubject(authSubject: string) {
      return state.users.find((user) => user.authSubject === authSubject);
    },
    async listUsers() {
      return [...state.users];
    },
    async saveUser(user: User) {
      state.users = [...state.users.filter((entry) => entry.userId !== user.userId), user];
    },
    async saveAudit(entry: AuditEntry) {
      state.audits.push(entry);
    }
  };

  // Only the methods above are exercised by ensureUser.
  return stub as unknown as AppRepository;
}

describe("auth account binding", () => {
  it("rejects tokens without a subject claim", async () => {
    const repository = createRepository({ users: [], audits: [] });

    await expect(
      ensureUser({ repository, email: "pat@example.org" })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("creates a new user bound to the Cognito subject", async () => {
    const state: State = { users: [], audits: [] };
    const repository = createRepository(state);

    const user = await ensureUser({
      repository,
      email: "Pat@Example.org",
      name: "Pat Presenter",
      sub: "sub-123"
    });

    expect(user.authSubject).toBe("sub-123");
    expect(user.email).toBe("pat@example.org");
    expect(user.claimedAt).toBeTruthy();
  });

  it("resolves by subject even when the token email differs", async () => {
    const bound = makeUser({ authSubject: "sub-123", email: "old@example.org" });
    const repository = createRepository({ users: [bound], audits: [] });

    const user = await ensureUser({
      repository,
      email: "new@example.org",
      sub: "sub-123"
    });

    expect(user.userId).toBe(bound.userId);
    expect(user.email).toBe("old@example.org");
  });

  it("claims a pre-provisioned email account and binds the subject", async () => {
    const invited = makeUser({ authSubject: undefined, claimedAt: undefined });
    const state: State = { users: [invited], audits: [] };
    const repository = createRepository(state);

    const user = await ensureUser({
      repository,
      email: "pat@example.org",
      sub: "sub-456"
    });

    expect(user.userId).toBe(invited.userId);
    expect(user.authSubject).toBe("sub-456");
    expect(user.claimedAt).toBeTruthy();
    expect(state.users.find((entry) => entry.userId === invited.userId)?.authSubject).toBe(
      "sub-456"
    );
  });

  it("refuses to attach a different subject to an already-bound account", async () => {
    const bound = makeUser({ authSubject: "sub-original" });
    const repository = createRepository({ users: [bound], audits: [] });

    await expect(
      ensureUser({
        repository,
        email: "pat@example.org",
        sub: "sub-attacker"
      })
    ).rejects.toMatchObject({ code: "AUTH_SUBJECT_MISMATCH" });
  });

  it("matches pre-provisioned accounts case-insensitively by email", async () => {
    const invited = makeUser({ email: "pat@example.org", authSubject: undefined });
    const repository = createRepository({ users: [invited], audits: [] });

    const user = await ensureUser({
      repository,
      email: "PAT@EXAMPLE.ORG",
      sub: "sub-789"
    });

    expect(user.userId).toBe(invited.userId);
  });
});

describe("revoked sessions", () => {
  const user = { sessionsRevokedAt: "2026-06-01T00:00:00.000Z" } as never;
  const seconds = (iso: string) => Date.parse(iso) / 1000;

  it("refuses sign-ins from before the revocation and accepts later ones", () => {
    expect(() => assertSessionCurrent(user, seconds("2026-05-31T23:00:00Z"))).toThrow("signed out");
    expect(() => assertSessionCurrent(user, undefined)).toThrow("signed out");
    expect(() => assertSessionCurrent(user, seconds("2026-06-01T00:01:00Z"))).not.toThrow();
    expect(() => assertSessionCurrent({} as never, undefined)).not.toThrow();
  });
});
