import { DeleteCommand } from "@aws-sdk/lib-dynamodb";
import { spawn } from "node:child_process";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AppRepository } from "../../src/features/data/repository";
import { createTables, type Tables } from "./dynamo-setup";

// Needs a local DynamoDB: see docs/dynamodb.md. Skipped otherwise.
const local = Boolean(process.env.AWS_ENDPOINT_URL_DYNAMODB);

const account = "123456789012";
const project = `admin${process.pid}`;
const script = fileURLToPath(new URL("../../scripts/provision-initial-admin.mjs", import.meta.url));

// Stands in for the two things the script asks the AWS command line.
const awsCli = `#!/bin/sh
case "$1 $2" in
  "sts get-caller-identity") echo '{"Account":"${account}","Arn":"arn:aws:iam::${account}:user/test"}' ;;
  "ssm get-parameter") echo "pool-1" ;;
  *) exit 1 ;;
esac
`;

describe.skipIf(!local)("provisioning the first admin in a freshly reset stage", () => {
  let tables: Tables;
  let repository: AppRepository;
  let cognito: Server;
  let bin: string;
  const invited: string[] = [];

  beforeAll(async () => {
    tables = await createTables(project);
    vi.stubEnv("APP_TABLE_NAME", tables.names.table);
    vi.stubEnv("AUDIT_TABLE_NAME", tables.names.audit);
    repository = (await import("../../src/features/data/repository")).appRepository;

    bin = await mkdtemp(join(tmpdir(), "aws-cli-"));
    await writeFile(join(bin, "aws"), awsCli);
    await chmod(join(bin, "aws"), 0o755);

    cognito = createServer((request, response) => {
      const action = String(request.headers["x-amz-target"]).split(".")[1];
      const missing = action === "AdminGetUser" && invited.length === 0;
      if (action === "AdminCreateUser") invited.push(action);
      response.writeHead(missing ? 400 : 200, { "content-type": "application/x-amz-json-1.1" });
      const found = { UserAttributes: [{ Name: "sub", Value: "sub-ada" }] };
      response.end(
        JSON.stringify(
          missing ? { __type: "UserNotFoundException" } : action === "AdminGetUser" ? found : {}
        )
      );
    });
    await new Promise<void>((resolve) => cognito.listen(0, "127.0.0.1", resolve));
  });

  afterAll(async () => {
    cognito?.close();
    if (bin) await rm(bin, { recursive: true });
  });

  function provision(...more: string[]) {
    const { port } = cognito.address() as AddressInfo;
    const child = spawn(
      process.execPath,
      [script, "--stage", "dev", "--project", project, "--email", "Ada@example.org"]
        .concat("--expected-account-id", account)
        .concat(more),
      {
        env: {
          ...process.env,
          PATH: `${bin}:${process.env.PATH}`,
          // Anything but the database goes to the stand-in, never to AWS.
          AWS_ENDPOINT_URL: `http://127.0.0.1:${port}`
        }
      }
    );
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    return new Promise<{ code: number | null; output: string }>((resolve) =>
      child.on("close", (code) => resolve({ code, output }))
    );
  }

  const apply = () => provision("--apply", "--confirm-email", "ada@example.org");

  it("creates a user and grant the app can find, and audits them", async () => {
    const result = await apply();
    expect(result, result.output).toMatchObject({ code: 0 });

    const user = await repository.findUserByEmail("ada@example.org");
    expect(user).toMatchObject({ displayName: "ada", status: "active" });
    expect(await repository.findUserByDisplayName("Ada")).toMatchObject(user!);
    await vi.waitFor(async () =>
      expect(await repository.listAllGrants()).toMatchObject([
        { userId: user!.userId, role: "admin" }
      ])
    );
    expect(await repository.listAudit("User", user!.userId)).toHaveLength(1);
    expect(await repository.listAudit("Grant", "org:admin")).toHaveLength(1);
    // The app goes on to save the record, whose lookups it already owns.
    await repository.saveUser({ ...user!, authSubject: "sub-ada" });
    expect(await repository.findUserByAuthSubject("sub-ada")).toMatchObject({
      userId: user!.userId
    });
  }, 20_000);

  it("changes nothing when run again", async () => {
    const before = await tables.all();
    const result = await apply();

    expect(result, result.output).toMatchObject({ code: 0 });
    expect(await tables.all()).toHaveLength(before.length);
    expect(await tables.all(tables.names.audit)).toHaveLength(2);
  }, 20_000);

  // Cognito accounts outlive a reset, so the admin may well sign in first, which makes them a
  // user with no grant.
  it("makes an admin of someone who has already signed in", async () => {
    await tables.ddb.send(
      new DeleteCommand({
        TableName: tables.names.table,
        Key: { PK: "SYSTEM#BOOTSTRAP", SK: "INITIAL_ADMIN" }
      })
    );
    const user = (await repository.findUserByEmail("ada@example.org"))!;
    for (const grant of await repository.listGrantsForUser(user.userId)) {
      await repository.deleteGrant(user.userId, grant.grantId);
    }

    const result = await apply();

    expect(result, result.output).toMatchObject({ code: 0 });
    expect(await repository.listGrantsForUser(user.userId)).toMatchObject([{ role: "admin" }]);
  }, 20_000);
});
