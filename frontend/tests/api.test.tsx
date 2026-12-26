import { describe, expect, it, vi } from "vitest";
import { getMe } from "../src/lib/api";

const getIdToken = vi.hoisted(() => vi.fn());

vi.mock("../src/lib/auth", () => ({ getIdToken }));

describe("api authorization", () => {
  it("sends the current token rather than the one from sign-in", async () => {
    getIdToken.mockResolvedValue("renewed-token");
    const fetchMock = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);

    await getMe({ baseUrl: "https://api.example.org", token: "stale-token" });

    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.example.org/v1/me",
      expect.objectContaining({
        headers: { authorization: "Bearer renewed-token" }
      })
    );
    vi.unstubAllGlobals();
  });

  it("shows only the server's message when a display name is taken", async () => {
    getIdToken.mockResolvedValue("token");
    const error = { code: "DISPLAY_NAME_TAKEN", message: "That display name is taken" };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: false, error }), { status: 409 }))
    );

    await expect(getMe({ baseUrl: "https://api.example.org", token: "token" })).rejects.toThrow(
      /^That display name is taken$/
    );
    vi.unstubAllGlobals();
  });
});
