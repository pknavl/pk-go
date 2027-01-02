import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand
} from "@aws-sdk/lib-dynamodb";

const CONNECTIONS_TABLE_NAME = process.env.WS_CONNECTIONS_TABLE_NAME;
const APP_TABLE_NAME = process.env.APP_TABLE_NAME;

if (!CONNECTIONS_TABLE_NAME || !APP_TABLE_NAME) {
  throw new Error("WS_CONNECTIONS_TABLE_NAME and APP_TABLE_NAME are required");
}

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

/** Filed under the user in the app table, so that the app can find and close their connections. */
const userRow = (userId: string, connectionId: string) => ({
  PK: `USER#${userId}`,
  SK: `CONNECTION#${connectionId}`
});

export async function saveConnection(input: {
  connectionId: string;
  userId: string;
  username: string;
  connectedAt: string;
  ttl: number;
}) {
  const { connectionId, userId, username, connectedAt, ttl } = input;
  await ddb.send(
    new PutCommand({
      TableName: CONNECTIONS_TABLE_NAME,
      Item: { connectionId, userId, username, connectedAt, ttl }
    })
  );
  await ddb.send(
    new PutCommand({
      TableName: APP_TABLE_NAME,
      Item: {
        ...userRow(userId, connectionId),
        entityType: "Connection",
        connectionId,
        // So that nothing is signalled to a connection older than a revocation.
        connectedAt,
        ttl
      }
    })
  );
}

export async function deleteConnection(connectionId: string) {
  const { Item } = await ddb.send(
    new GetCommand({
      TableName: CONNECTIONS_TABLE_NAME,
      Key: { connectionId },
      ConsistentRead: true
    })
  );
  if (Item?.userId) {
    await ddb.send(
      new DeleteCommand({
        TableName: APP_TABLE_NAME,
        Key: userRow(String(Item.userId), connectionId)
      })
    );
  }
  await ddb.send(new DeleteCommand({ TableName: CONNECTIONS_TABLE_NAME, Key: { connectionId } }));
}
