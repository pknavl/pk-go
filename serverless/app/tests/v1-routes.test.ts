import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { v1Handler } from "../src/handlers/v1";

const createPresenterAssetUpload = vi.hoisted(() => vi.fn());

vi.mock("../src/features/data/repository", () => ({ appRepository: {} }));
vi.mock("../src/features/auth/identity", () => ({ createIdentityService: () => ({}) }));

vi.mock("../src/features/auth/context", () => ({
  resolveRequestContext: async () => ({
    actor: { userId: "user_1" },
    grants: [{ kind: "org", role: "organizer" }]
  })
}));

vi.mock("../src/features/uploads/service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/features/uploads/service")>()),
  createUploadService: () => ({ createPresenterAssetUpload })
}));

function post(rawPath: string, body: unknown) {
  return v1Handler({
    rawPath,
    body: JSON.stringify(body),
    requestContext: { http: { method: "POST" } }
  } as APIGatewayProxyEventV2);
}

describe("v1 routes", () => {
  beforeEach(() => {
    createPresenterAssetUpload.mockReset().mockResolvedValue({ uploadUrl: "https://example.org" });
  });

  it("routes event asset uploads", async () => {
    const file = { assetKind: "poster", fileName: "poster.png", contentType: "image/png" };

    const response = await post("/v1/events/event_1/uploads", file);

    expect(response.statusCode).toBe(200);
    expect(createPresenterAssetUpload).toHaveBeenCalledWith({
      eventId: "event_1",
      userId: "user_1",
      ...file
    });
  });
});
