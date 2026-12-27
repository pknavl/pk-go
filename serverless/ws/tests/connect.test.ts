import { beforeEach, describe, expect, it, vi } from "vitest";
import { connectHandler } from "../src/handlers/connect";

const mocks = vi.hoisted(() => ({
  findUserByAuthSubject: vi.fn(),
  saveConnection: vi.fn(),
  deleteConnection: vi.fn()
}));

vi.mock("../src/components/auth", () => ({
  verifyWebSocketIdentity: async () => ({
    username: "a@example.org",
    subject: "sub-1",
    authTime: Date.parse("2026-06-01T00:00:00Z") / 1000
  })
}));
vi.mock("../src/components/user-repository", () => mocks);
vi.mock("../src/components/ws-repository", () => mocks);

const user = { userId: "user-1", status: "active" };
const revoked = { ...user, sessionsRevokedAt: "2026-06-02T00:00:00.000Z" };
const connect = () => connectHandler({ requestContext: { connectionId: "c-1" } } as never);

describe("WebSocket connect", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.findUserByAuthSubject.mockResolvedValue(user);
  });

  it("lists the connection under its user", async () => {
    await expect(connect()).resolves.toMatchObject({ statusCode: 200 });
    expect(mocks.saveConnection).toHaveBeenCalledWith(
      expect.objectContaining({ connectionId: "c-1", userId: "user-1" })
    );
  });

  it.each([
    ["unknown", undefined],
    ["inactive", { ...user, status: "archived" }],
    ["revoked", revoked]
  ])("refuses an %s user", async (_name, found) => {
    mocks.findUserByAuthSubject.mockResolvedValue(found);

    await expect(connect()).resolves.toMatchObject({ statusCode: 401 });
    expect(mocks.saveConnection).not.toHaveBeenCalled();
  });

  it("drops a connection whose session is revoked while connecting", async () => {
    mocks.findUserByAuthSubject.mockResolvedValueOnce(user).mockResolvedValueOnce(revoked);

    await expect(connect()).resolves.toMatchObject({ statusCode: 401 });
    expect(mocks.deleteConnection).toHaveBeenCalledWith("c-1");
  });
});
