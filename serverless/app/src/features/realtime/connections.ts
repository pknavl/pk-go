import {
  ApiGatewayManagementApiClient,
  DeleteConnectionCommand,
  GoneException
} from "@aws-sdk/client-apigatewaymanagementapi";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DeleteCommand, DynamoDBDocumentClient, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { userPk } from "../domain/keys";

export type CloseUserConnections = (userId: string) => Promise<void>;

/** Closes every WebSocket a user has open. Does nothing where WebSockets aren't deployed. */
export function createConnectionCloser(
  tableName = process.env.WS_CONNECTIONS_TABLE_NAME,
  endpoint = process.env.WS_MANAGEMENT_ENDPOINT,
  appTableName = process.env.APP_TABLE_NAME
): CloseUserConnections {
  if (!tableName || !endpoint || !appTableName) {
    return async () => {
      console.warn("WebSocket settings are missing; no connections were closed");
    };
  }

  const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
  const api = new ApiGatewayManagementApiClient({ endpoint });

  async function close(userId: string, connectionId: string) {
    // Unlisted first, so that nothing more is sent to it even if closing fails.
    await ddb.send(new DeleteCommand({ TableName: tableName, Key: { connectionId } }));
    await ddb.send(
      new DeleteCommand({
        TableName: appTableName,
        Key: { PK: userPk(userId), SK: `CONNECTION#${connectionId}` }
      })
    );
    try {
      await api.send(new DeleteConnectionCommand({ ConnectionId: connectionId }));
    } catch (error) {
      if (!(error instanceof GoneException)) {
        throw error;
      }
    }
  }

  return async (userId) => {
    // The change that revoked the sessions is already saved, so failures are only logged.
    try {
      let startKey: Record<string, unknown> | undefined;
      do {
        const page = await ddb.send(
          new QueryCommand({
            TableName: appTableName,
            ConsistentRead: true,
            KeyConditionExpression: "PK = :pk AND begins_with(SK, :sk)",
            ExpressionAttributeValues: { ":pk": userPk(userId), ":sk": "CONNECTION#" },
            ExclusiveStartKey: startKey
          })
        );
        const results = await Promise.allSettled(
          (page.Items ?? []).map((item) => close(userId, String(item.connectionId)))
        );
        for (const result of results) {
          if (result.status === "rejected") {
            console.error("Could not close a WebSocket connection", result.reason);
          }
        }
        startKey = page.LastEvaluatedKey;
      } while (startKey);
    } catch (error) {
      console.error("Could not close a user's WebSocket connections", error);
    }
  };
}
