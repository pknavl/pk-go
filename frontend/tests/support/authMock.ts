import { vi } from "vitest";

// The stand-in for src/lib/auth in component tests.
const authMock = {
  loginWithPassword: vi.fn(async () => ({ nextStep: { kind: "done" } })),
  loginWithEmailOtp: vi.fn(async () => ({ nextStep: { kind: "email_code_required" } })),
  confirmEmailOtp: vi.fn(async () => ({ nextStep: { kind: "done" } })),
  requestPasswordReset: vi.fn(async () => ({})),
  confirmPasswordReset: vi.fn(async () => undefined),
  changePassword: vi.fn(async () => undefined),
  completeNewPassword: vi.fn(async () => ({ nextStep: { kind: "done" } })),
  startEmailChange: vi.fn(async () => true),
  confirmEmailChange: vi.fn(async () => undefined),
  refreshSession: vi.fn(async () => undefined),
  hasPassword: vi.fn(async () => true),
  addPassword: vi.fn(async () => undefined),
  logout: vi.fn(async () => undefined),
  getSessionIdentity: vi.fn(async () => ({
    username: "organizer@example.org",
    roles: ["organizer"],
    token: "token-123"
  }))
};

export default authMock;
