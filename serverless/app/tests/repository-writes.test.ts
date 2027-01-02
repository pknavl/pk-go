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
    vi.stubEnv("AUDIT_TABLE_NAME", "test-audit");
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

describe("proposal records", () => {
  it("share one partition, and rate limit places are only taken if free", async () => {
    vi.stubEnv("APP_TABLE_NAME", "test-table");
    vi.stubEnv("AUDIT_TABLE_NAME", "test-audit");
    const { appRepository } = await import("../src/features/data/repository");
    requests.length = 0;

    await appRepository.listProposals();
    expect(JSON.parse(requests[0]!)).toMatchObject({
      ExpressionAttributeValues: { ":pk": { S: "PROPOSAL" } }
    });

    expect(await appRepository.claimSlot("proposal#hour#1", 2, 100)).toBe(true);
    expect(JSON.parse(requests[2]!)).toMatchObject({
      ConditionExpression: "attribute_not_exists(PK)",
      Item: { PK: { S: "RATE#proposal#hour#1" }, SK: { S: "SLOT#0" }, ttl: { N: "100" } }
    });
  });
});

describe("closing the proposal form", () => {
  it("is conditional on it being open still, in the same epoch", async () => {
    vi.stubEnv("APP_TABLE_NAME", "test-table");
    vi.stubEnv("AUDIT_TABLE_NAME", "test-audit");
    const { appRepository } = await import("../src/features/data/repository");
    requests.length = 0;

    await appRepository.closeProposalIntake({
      open: false,
      epoch: 2,
      reason: "hourly_limit",
      changedAt: "2026-01-01T00:00:00.000Z"
    });

    expect(JSON.parse(requests[0]!)).toMatchObject({
      ConditionExpression:
        "attribute_not_exists(PK) OR (#data.#open = :open AND #data.#epoch = :epoch)",
      ExpressionAttributeValues: { ":open": { BOOL: true }, ":epoch": { N: "2" } }
    });
  });
});

describe("triggered task records", () => {
  it("saves a task together with the marker that stops it being made again", async () => {
    vi.stubEnv("APP_TABLE_NAME", "test-table");
    vi.stubEnv("AUDIT_TABLE_NAME", "test-audit");
    const { appRepository } = await import("../src/features/data/repository");
    requests.length = 0;

    const created = await appRepository.createTriggeredTask(
      {
        taskId: "task-1",
        eventId: "event-1",
        title: "Finalize slides",
        trigger: { triggerId: "trigger-1", firedAt: "2026-01-01T00:00:00.000Z" },
        assigneeIds: [],
        eligibleRoles: ["organizer"],
        assignmentMode: "claimable",
        reminderPolicy: "default",
        status: "open",
        visibility: "eligible_and_organizers",
        createdAt: "2026-01-01T00:00:00.000Z",
        createdBy: "system",
        updatedAt: "2026-01-01T00:00:00.000Z"
      },
      "event:event-1",
      "user-2"
    );

    expect(created).toBe(true);
    expect(requests).toHaveLength(1);
    const items = JSON.parse(requests[0]!).TransactItems;
    expect(items).toHaveLength(3);
    expect(items[0].Put).toMatchObject({
      ConditionExpression: "attribute_not_exists(PK)",
      Item: {
        PK: { S: "TASK_TRIGGER#trigger-1" },
        SK: { S: "TASK#event:event-1#user-2" }
      }
    });
    expect(items[1].Put.Item.PK).toEqual({ S: "EVENT#event-1" });
    expect(items[2].Put.Item.PK).toEqual({ S: "LOOKUP#TASK#task-1" });
  });
});

describe("marking a lapsed grant", () => {
  it("only touches the grant as it was read", async () => {
    vi.stubEnv("APP_TABLE_NAME", "test-table");
    vi.stubEnv("AUDIT_TABLE_NAME", "test-audit");
    const { appRepository } = await import("../src/features/data/repository");
    requests.length = 0;

    await appRepository.markGrantReleased(
      {
        grantId: "org:organizer",
        userId: "user-1",
        kind: "org",
        role: "organizer",
        grantedAt: "2026-01-01T00:00:00.000Z",
        grantedBy: "user-2"
      },
      "2026-06-01T00:00:00.000Z"
    );

    expect(JSON.parse(requests[0]!)).toMatchObject({
      ConditionExpression: "#data.#granted = :granted",
      ExpressionAttributeValues: { ":granted": { S: "2026-01-01T00:00:00.000Z" } }
    });
  });
});
