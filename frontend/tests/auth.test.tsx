import { describe, expect, it, vi } from "vitest";
import { loginWithEmailOtp, loginWithPassword } from "../src/lib/auth";

const amplify = vi.hoisted(() => ({
  signIn: vi.fn(async () => ({ isSignedIn: true })),
  signOut: vi.fn(async () => undefined)
}));

vi.mock("aws-amplify/auth", () => amplify);

describe("sign in", () => {
  it.each([
    ["password", () => loginWithPassword({ username: "a@example.org", password: "secret" })],
    ["email code", () => loginWithEmailOtp({ username: "a@example.org" })]
  ])("replaces any existing session (%s)", async (_label, login) => {
    vi.clearAllMocks();

    await login();

    expect(amplify.signOut.mock.invocationCallOrder[0]).toBeLessThan(
      amplify.signIn.mock.invocationCallOrder[0]!
    );
  });
});
