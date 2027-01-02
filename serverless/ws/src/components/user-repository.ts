import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand } from "@aws-sdk/lib-dynamodb";
import type { SessionUser } from "./session";

const APP_TABLE_NAME = process.env.APP_TABLE_NAME;

if (!APP_TABLE_NAME) {
  throw new Error("APP_TABLE_NAME is required");
}

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

async function get(PK: string, SK: string) {
  // A revocation saved a moment ago has to be seen.
  const result = await ddb.send(
    new GetCommand({ TableName: APP_TABLE_NAME, Key: { PK, SK }, ConsistentRead: true })
  );
  return result.Item;
}

/** By the sign-in lookup record that the app keeps. */
export async function findUserByAuthSubject(subject: string): Promise<SessionUser | undefined> {
  const userId = (await get(`SUB#${subject}`, "LOOKUP"))?.ownerId;
  const user = userId ? (await get(`USER#${userId}`, "PROFILE"))?.data : undefined;
  return user?.authSubject === subject ? (user as SessionUser) : undefined;
}
