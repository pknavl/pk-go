import {
  ApiGatewayManagementApiClient,
  DeleteConnectionCommand,
  GoneException,
  PostToConnectionCommand
} from "@aws-sdk/client-apigatewaymanagementapi";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DeleteCommand, DynamoDBDocumentClient, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { userPk } from "../domain/keys";
import type { Connections } from "./signals";

export type CloseUserConnections = (userId: string) => Promise<void>;

export interface OpenConnection {
  connectionId: string;
  connectedAt?: string;
}

/** The connections people have open. Undefined where WebSockets aren't deployed. */
function connectionStore(
  tableName = process.env.WS_CONNECTIONS_TABLE_NAME,
  endpoint = process.env.WS_MANAGEMENT_ENDPOINT,
  appTableName = process.env.APP_TABLE_NAME
) {
  if (!tableName || !endpoint || !appTableName) {
    return undefined;
  }

  const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
  const api = new ApiGatewayManagementApiClient({ endpoint });

  /** By the rows filed under the person, so that nothing is scanned. */
  async function list(userId: string): Promise<OpenConnection[]> {
    const found: OpenConnection[] = [];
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
      for (const item of page.Items ?? []) {
        found.push({
          connectionId: String(item.connectionId),
          connectedAt: item.connectedAt as string | undefined
        });
      }
      startKey = page.LastEvaluatedKey;
    } while (startKey);
    return found;
  }

  async function unlist(userId: string, connectionId: string) {
    await ddb.send(new DeleteCommand({ TableName: tableName, Key: { connectionId } }));
    await ddb.send(
      new DeleteCommand({
        TableName: appTableName,
        Key: { PK: userPk(userId), SK: `CONNECTION#${connectionId}` }
      })
    );
  }

  return { api, list, unlist };
}

/** For sending signals. Does nothing where WebSockets aren't deployed. */
export function createConnections(
  ...settings: Parameters<typeof connectionStore>
): Connections | undefined {
  const store = connectionStore(...settings);
  if (!store) {
    return undefined;
  }

  return {
    list: store.list,
    async send(userId, connectionId, message) {
      try {
        await store.api.send(
          new PostToConnectionCommand({
            ConnectionId: connectionId,
            Data: Buffer.from(JSON.stringify(message))
          })
        );
        return true;
      } catch (error) {
        if (!(error instanceof GoneException)) {
          throw error;
        }
        await store.unlist(userId, connectionId);
        return false;
      }
    }
  };
}

/** Closes every WebSocket a user has open. Does nothing where WebSockets aren't deployed. */
export function createConnectionCloser(
  ...settings: Parameters<typeof connectionStore>
): CloseUserConnections {
  const store = connectionStore(...settings);
  if (!store) {
    return async () => {
      console.warn("WebSocket settings are missing; no connections were closed");
    };
  }

  async function close(userId: string, connectionId: string) {
    // Unlisted first, so that nothing more is sent to it even if closing fails.
    await store!.unlist(userId, connectionId);
    try {
      await store!.api.send(new DeleteConnectionCommand({ ConnectionId: connectionId }));
    } catch (error) {
      if (!(error instanceof GoneException)) {
        throw error;
      }
    }
  }

  return async (userId) => {
    // The change that revoked the sessions is already saved, so failures are only logged.
    try {
      const results = await Promise.allSettled(
        (await store.list(userId)).map(({ connectionId }) => close(userId, connectionId))
      );
      for (const result of results) {
        if (result.status === "rejected") {
          console.error("Could not close a WebSocket connection", result.reason);
        }
      }
    } catch (error) {
      console.error("Could not close a user's WebSocket connections", error);
    }
  };
}
