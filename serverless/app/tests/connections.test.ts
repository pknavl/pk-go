import { ApiGatewayManagementApiClient } from "@aws-sdk/client-apigatewaymanagementapi";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createConnectionCloser } from "../src/features/realtime/connections";

describe("closing a user's connections", () => {
  afterEach(() => vi.restoreAllMocks());

  it("unlists and closes each one, across pages", async () => {
    const pages = [
      { Items: [{ connectionId: "c-1" }], LastEvaluatedKey: { connectionId: "c-1" } },
      { Items: [{ connectionId: "c-2" }] }
    ];
    const ddb = vi
      .spyOn(DynamoDBDocumentClient.prototype, "send")
      .mockImplementation(async (command) =>
        "KeyConditionExpression" in command.input ? pages.shift() : {}
      );
    const api = vi
      .spyOn(ApiGatewayManagementApiClient.prototype, "send")
      .mockImplementation(async () => ({}));

    await createConnectionCloser("connections", "https://ws.example.org/dev", "app")("user-1");

    expect(api.mock.calls.map(([command]) => command.input)).toEqual([
      { ConnectionId: "c-1" },
      { ConnectionId: "c-2" }
    ]);
    // Two pages read, and two rows removed for each connection.
    expect(ddb).toHaveBeenCalledTimes(6);
  });
});
