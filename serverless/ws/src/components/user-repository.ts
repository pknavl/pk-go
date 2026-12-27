import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, ScanCommand } from "@aws-sdk/lib-dynamodb";
import type { SessionUser } from "./session";

const APP_TABLE_NAME = process.env.APP_TABLE_NAME;

if (!APP_TABLE_NAME) {
  throw new Error("APP_TABLE_NAME is required");
}

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export async function findUserByAuthSubject(subject: string): Promise<SessionUser | undefined> {
  let startKey: Record<string, unknown> | undefined;

  do {
    const page = await ddb.send(
      new ScanCommand({
        TableName: APP_TABLE_NAME,
        // A revocation saved a moment ago has to be seen.
        ConsistentRead: true,
        FilterExpression: "entityType = :type AND SK = :sk AND #data.authSubject = :subject",
        ExpressionAttributeNames: { "#data": "data" },
        ExpressionAttributeValues: { ":type": "User", ":sk": "PROFILE", ":subject": subject },
        ExclusiveStartKey: startKey
      })
    );

    const item = page.Items?.[0];
    if (item) {
      return item.data as SessionUser;
    }

    startKey = page.LastEvaluatedKey;
  } while (startKey);

  return undefined;
}
