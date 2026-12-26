import { describe, expect, it, vi } from "vitest";

const requests = vi.hoisted(() => [] as string[]);

vi.mock("@aws-sdk/client-dynamodb", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@aws-sdk/client-dynamodb")>();

  return {
    ...actual,
    DynamoDBClient: class extends actual.DynamoDBClient {
      constructor() {
        super({
          region: "us-east-2",
          credentials: { accessKeyId: "test", secretAccessKey: "test" },
          requestHandler: {
            handle: async (request: { body: string }) => {
              requests.push(request.body);
              return { response: { statusCode: 200, headers: {}, body: new Uint8Array() } };
            }
          }
        });
      }
    }
  };
});

describe("app repository writes", () => {
  it("omits undefined optional fields instead of failing", async () => {
    vi.stubEnv("APP_TABLE_NAME", "test-table");
    const { appRepository } = await import("../src/features/data/repository");

    await appRepository.saveAudit({
      auditId: "audit-1",
      actorUserId: "user-1",
      entityType: "Event",
      entityId: "event-1",
      action: "create",
      before: undefined,
      after: { name: "Night", foodTruckInfo: undefined },
      timestamp: "2026-01-01T00:00:00.000Z",
      requestContext: { source: "app", ip: undefined }
    });

    expect(requests).toHaveLength(1);
    expect(requests[0]).toContain("Night");
    expect(requests[0]).not.toContain("foodTruckInfo");
  });
});
