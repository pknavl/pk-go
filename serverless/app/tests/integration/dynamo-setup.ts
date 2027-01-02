import { CreateTableCommand, DynamoDBClient, waitUntilTableExists } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

/** The tables as `infra/serverless.yml` defines them, made afresh in a local DynamoDB. */
export async function createTables(project = `t${randomUUID().slice(0, 8)}`) {
  // Not a dependency of the app; it comes with the linter.
  const yaml = (await import("js-yaml" as string)).default as { load(text: string): any };
  const infra = yaml.load(
    readFileSync(new URL("../../../infra/serverless.yml", import.meta.url), "utf8")
      // CloudFormation's short forms, such as !GetAtt, which only the deploy needs.
      .replace(/([:-] )![A-Z]\w+ /g, "$1")
  );
  const client = new DynamoDBClient({});
  // Named as a dev stage's are, which the scripts work out for themselves.
  const names = {
    table: `${project}-dev`,
    audit: `${project}-audit-dev`,
    ws: `${project}-ws-connections-dev`
  };

  for (const [resource, TableName] of [
    ["AppDataTable", names.table],
    ["AuditTable", names.audit],
    ["WsConnectionsTable", names.ws]
  ] as const) {
    const { AttributeDefinitions, KeySchema, GlobalSecondaryIndexes } =
      infra.resources.Resources[resource].Properties;
    await client.send(
      new CreateTableCommand({
        TableName,
        AttributeDefinitions,
        KeySchema,
        GlobalSecondaryIndexes,
        BillingMode: "PAY_PER_REQUEST"
      })
    );
    await waitUntilTableExists({ client, maxWaitTime: 30 }, { TableName });
  }

  const ddb = DynamoDBDocumentClient.from(client, {
    marshallOptions: { removeUndefinedValues: true }
  });
  return {
    ddb,
    names,
    put: (item: Record<string, unknown>, TableName = names.table) =>
      ddb.send(new PutCommand({ TableName, Item: item })),
    get: async (PK: string, SK: string, TableName = names.table) =>
      (await ddb.send(new GetCommand({ TableName, Key: { PK, SK }, ConsistentRead: true }))).Item,
    all: async (TableName = names.table) =>
      (await ddb.send(new ScanCommand({ TableName, ConsistentRead: true }))).Items ?? []
  };
}

export type Tables = Awaited<ReturnType<typeof createTables>>;
