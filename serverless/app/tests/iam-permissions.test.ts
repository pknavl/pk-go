import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

// The other tests stub the database, so nothing else notices a call the role is not allowed.
describe("the app's database permissions", () => {
  const repository = read("../src/features/data/repository.ts");
  const config = read("../serverless.yml");
  const needs = {
    PutCommand: "PutItem",
    GetCommand: "GetItem",
    UpdateCommand: "UpdateItem",
    DeleteCommand: "DeleteItem",
    QueryCommand: "Query",
    BatchGetCommand: "BatchGetItem",
    ConditionCheck: "ConditionCheckItem"
  };

  it("covers every kind of call the repository makes", () => {
    for (const [command, action] of Object.entries(needs)) {
      if (repository.includes(command)) {
        expect(config).toContain(`- dynamodb:${action}`);
      }
    }
  });

  // A scan reads the whole table. Only the scripts, which an operator runs, may.
  it("never scans the table, and may not", () => {
    expect(repository).not.toContain("ScanCommand");
    expect(config).not.toContain("dynamodb:Scan");
  });
});
