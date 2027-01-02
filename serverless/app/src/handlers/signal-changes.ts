import type { AttributeValue } from "@aws-sdk/client-dynamodb";
import { unmarshall } from "@aws-sdk/util-dynamodb";
import type { DynamoDBStreamEvent } from "aws-lambda";
import { appRepository } from "../features/data/repository";
import { createConnections } from "../features/realtime/connections";
import { signalChanges, type ChangedItem } from "../features/realtime/signals";

const connections = createConnections();

type Image = Record<string, AttributeValue> | undefined;

const item = (image: unknown) =>
  image ? (unmarshall(image as NonNullable<Image>) as ChangedItem) : undefined;

/** Best effort: an open page that misses a signal catches up on its next fetch. */
export async function signalChangesHandler(event: DynamoDBStreamEvent): Promise<void> {
  if (!connections) {
    return;
  }

  try {
    await signalChanges(
      appRepository,
      connections,
      event.Records.map((record) => ({
        before: item(record.dynamodb?.OldImage),
        after: item(record.dynamodb?.NewImage)
      }))
    );
  } catch (error) {
    console.error("Could not signal changes", error);
  }
}
