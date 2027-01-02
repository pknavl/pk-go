#!/usr/bin/env node

import { randomUUID } from "node:crypto";
import { AdminAddUserToGroupCommand, AdminCreateUserCommand, AdminGetUserCommand, AdminListGroupsForUserCommand, CognitoIdentityProviderClient, GetGroupCommand, UserNotFoundException } from "@aws-sdk/client-cognito-identity-provider";
import { DescribeTableCommand, DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { BatchGetCommand, DynamoDBDocumentClient, GetCommand, QueryCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";

const options = {
  stage: { type: "string" },
  project: { type: "string", default: "pk-go" },
  region: { type: "string", default: process.env.AWS_REGION ?? "us-east-2" },
  email: { type: "string" },
  "display-name": { type: "string" },
  "expected-account-id": { type: "string" },
  apply: { type: "boolean", default: false },
  "confirm-email": { type: "string" },
  "confirm-production": { type: "string" },
  help: { type: "boolean", short: "h", default: false }
};

function usage() {
  console.log(`Provision the first PechaKucha app administrator in an already-deployed environment.

Usage:
  AWS_PROFILE=<stage-profile> AWS_SDK_LOAD_CONFIG=1 npm run provision:initial-admin -- \\
    --stage dev \\
    --region us-east-2 \\
    --email admin@example.org \\
    --expected-account-id 123456789012

This is a dry run unless --apply is provided. Apply requires --confirm-email matching
--email. Production additionally requires --confirm-production in the form:
  prod:<expected-account-id>:<email>

Options:
  --stage dev|prod             Target environment (required)
  --project pk-go              Project slug (default: pk-go)
  --region us-east-2            AWS region (default: AWS_REGION or us-east-2)
  --email EMAIL                 Initial administrator email (required)
  --display-name NAME           Display name (defaults to email local part)
  --expected-account-id ID      Expected AWS account ID (required)
  --apply                       Perform writes; otherwise only inspect and print plan
  --confirm-email EMAIL         Required with --apply; must match --email
  --confirm-production TEXT     Required for prod apply: prod:ACCOUNT_ID:EMAIL
`);
}

function fail(message) {
  throw new Error(message);
}

function normalizeEmail(value) {
  const email = value.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    fail(`Invalid email address: '${value}'`);
  }
  return email;
}

async function queryAll(ddb, input) {
  const items = [];
  let ExclusiveStartKey;
  do {
    const result = await ddb.send(new QueryCommand({ ...input, ExclusiveStartKey }));
    items.push(...(result.Items ?? []));
    ExclusiveStartKey = result.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return items;
}

async function batchGetAll(ddb, tableName, keys) {
  const items = [];
  for (let offset = 0; offset < keys.length; offset += 100) {
    let requestItems = {
      [tableName]: {
        Keys: keys.slice(offset, offset + 100),
        ConsistentRead: true
      }
    };
    while (requestItems) {
      const result = await ddb.send(new BatchGetCommand({ RequestItems: requestItems }));
      items.push(...(result.Responses?.[tableName] ?? []));
      requestItems = result.UnprocessedKeys && Object.keys(result.UnprocessedKeys).length > 0
        ? result.UnprocessedKeys
        : undefined;
    }
  }
  return items;
}

async function getUserByEmail(ddb, tableName, email) {
  const indexItems = await queryAll(ddb, {
    TableName: tableName,
    IndexName: "GSI2",
    KeyConditionExpression: "GSI2PK = :emailPk AND begins_with(GSI2SK, :userPrefix)",
    ExpressionAttributeValues: {
      ":emailPk": `EXT#EMAIL#${email}`,
      ":userPrefix": "USER#"
    }
  });
  const records = await batchGetAll(ddb, tableName, indexItems.map(({ PK, SK }) => ({ PK, SK })));
  const users = records
    .filter((item) => item.entityType === "User" && item.SK === "PROFILE")
    .map((item) => item.data);
  if (users.length > 1) {
    fail(`Multiple app users match ${email}; resolve the duplicate records manually.`);
  }
  return users[0];
}

const foldName = (name) => name.trim().replace(/\s+/g, " ").toLowerCase();

// Mirrors the app rule in src/features/domain/user-names.ts.
async function getTakenDisplayNames(ddb, tableName) {
  const indexItems = [];
  for (const status of ["active", "deactivated", "archived"]) {
    indexItems.push(...await queryAll(ddb, {
      TableName: tableName,
      IndexName: "GSI3",
      KeyConditionExpression: "GSI3PK = :userPk",
      ExpressionAttributeValues: { ":userPk": `COLLECTION#USER#${status}` }
    }));
  }
  const records = await batchGetAll(ddb, tableName, indexItems.map(({ PK, SK }) => ({ PK, SK })));
  return new Set(records.map((item) => foldName(item.data.displayName)));
}

async function getOrganizationAdminGrants(ddb, tableName) {
  const indexItems = await queryAll(ddb, {
    TableName: tableName,
    IndexName: "GSI3",
    KeyConditionExpression: "GSI3PK = :grantPk",
    ExpressionAttributeValues: { ":grantPk": "COLLECTION#GRANT#org" }
  });
  const records = await batchGetAll(ddb, tableName, indexItems.map(({ PK, SK }) => ({ PK, SK })));
  return records
    .filter((item) => item.entityType === "Grant" && item.data?.kind === "org" && item.data?.role === "admin")
    // An expired one no longer makes anyone an admin.
    .filter((item) => !item.data.expiresAt || item.data.expiresAt >= new Date().toISOString())
    .map((item) => item.data);
}

async function getCognitoUser(cognito, userPoolId, email) {
  try {
    return await cognito.send(new AdminGetUserCommand({ UserPoolId: userPoolId, Username: email }));
  } catch (error) {
    if (error instanceof UserNotFoundException || error?.name === "UserNotFoundException") return undefined;
    throw error;
  }
}

function awsCli(args) {
  try {
    return execFileSync("aws", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  } catch (error) {
    const detail = error.stderr?.toString().trim() || error.message;
    fail(`AWS CLI command failed: aws ${args.join(" ")}\n${detail}`);
  }
}

async function main() {
  const { values, positionals } = parseArgs({ options, strict: true, allowPositionals: true });
  if (values.help) {
    usage();
    return;
  }
  if (positionals.length > 0) fail(`Unexpected positional arguments: ${positionals.join(" ")}`);
  if (!values.stage || !["dev", "prod"].includes(values.stage)) fail("--stage must be dev or prod.");
  if (!values.email) fail("--email is required.");
  if (!values["expected-account-id"] || !/^\d{12}$/.test(values["expected-account-id"])) {
    fail("--expected-account-id must be the 12-digit AWS account ID expected for this environment.");
  }

  const email = normalizeEmail(values.email);
  const project = values.project.trim();
  const stage = values.stage;
  const region = values.region.trim();
  const expectedAccountId = values["expected-account-id"];
  const apply = values.apply;

  if (!project || !region) fail("--project and --region must not be empty.");
  if (apply && normalizeEmail(values["confirm-email"] ?? "") !== email) {
    fail("For writes, pass --confirm-email with the exact --email value.");
  }
  if (apply && stage === "prod" && values["confirm-production"] !== `prod:${expectedAccountId}:${email}`) {
    fail("Production writes also require --confirm-production prod:<account-id>:<email>.");
  }

  const ddbClient = new DynamoDBClient({ region });
  const ddb = DynamoDBDocumentClient.from(ddbClient, { marshallOptions: { removeUndefinedValues: true } });
  const cognito = new CognitoIdentityProviderClient({ region });

  const caller = JSON.parse(awsCli(["sts", "get-caller-identity", "--region", region, "--output", "json"]));
  if (caller.Account !== expectedAccountId) {
    fail(`AWS account mismatch: expected ${expectedAccountId}, caller is ${caller.Account ?? "unknown"}.`);
  }
  if (!caller.Arn) fail("Unable to determine caller ARN.");

  const tableName = `${project}-${stage}`;
  const poolParameter = `/${project}/${stage}/cognito/user-pool-id`;
  const userPoolId = awsCli(["ssm", "get-parameter", "--name", poolParameter, "--region", region, "--query", "Parameter.Value", "--output", "text"]);
  if (!userPoolId || userPoolId === "None") fail(`SSM parameter ${poolParameter} has no value.`);

  const tableDescription = await ddb.send(new DescribeTableCommand({ TableName: tableName }));
  if (tableDescription.Table?.TableStatus !== "ACTIVE") {
    fail(`DynamoDB table ${tableName} is not ACTIVE.`);
  }
  const activeIndexes = new Set(
    (tableDescription.Table?.GlobalSecondaryIndexes ?? [])
      .filter((index) => index.IndexStatus === "ACTIVE")
      .map((index) => index.IndexName)
  );
  for (const requiredIndex of ["GSI2", "GSI3"]) {
    if (!activeIndexes.has(requiredIndex)) {
      fail(`DynamoDB table ${tableName} does not have active ${requiredIndex}; deploy Serverless infra first.`);
    }
  }

  await cognito.send(new GetGroupCommand({ UserPoolId: userPoolId, GroupName: "admin" }));

  let existingUser = await getUserByEmail(ddb, tableName, email);

  const existingLock = await ddb.send(new GetCommand({
    TableName: tableName,
    Key: { PK: "SYSTEM#BOOTSTRAP", SK: "INITIAL_ADMIN" },
    ConsistentRead: true
  }));
  const lock = existingLock.Item?.data;
  if (lock && lock.email !== email) {
    fail(`Initial admin was already provisioned for ${lock.email}; use normal admin grant management for additional admins.`);
  }
  if (lock && !existingUser) {
    const lockedUser = await ddb.send(new GetCommand({
      TableName: tableName,
      Key: { PK: `USER#${lock.userId}`, SK: "PROFILE" },
      ConsistentRead: true
    }));
    existingUser = lockedUser.Item?.data;
  }
  if (lock && (!existingUser || existingUser.userId !== lock.userId || normalizeEmail(existingUser.email ?? "") !== email)) {
    fail("The initial-admin lock exists but its user record is missing or inconsistent; resolve manually.");
  }

  const adminGrants = lock ? [] : await getOrganizationAdminGrants(ddb, tableName);
  const userId = existingUser?.userId ?? (lock?.userId || `user_${randomUUID()}`);
  const conflictingGrant = adminGrants.find((grant) => grant.userId !== userId);
  if (conflictingGrant) {
    fail(`An organization admin grant already exists for another user (${conflictingGrant.userId}); use normal admin grant management.`);
  }

  const cognitoUser = await getCognitoUser(cognito, userPoolId, email);
  if (cognitoUser?.Enabled === false) fail(`Cognito account ${email} is disabled; resolve manually before provisioning.`);
  const cognitoEmail = cognitoUser?.UserAttributes?.find((attribute) => attribute.Name === "email")?.Value;
  if (cognitoEmail && normalizeEmail(cognitoEmail) !== email) {
    fail(`Cognito username ${email} is associated with a different email address.`);
  }
  const cognitoSubject = cognitoUser?.UserAttributes?.find((attribute) => attribute.Name === "sub")?.Value;
  if (existingUser?.authSubject && existingUser.authSubject !== cognitoSubject) {
    fail("The app user is bound to a different Cognito subject; refusing to rebind identities.");
  }

  const now = new Date().toISOString();
  const requestedName = values["display-name"]?.trim().replace(/\s+/g, " ");
  let displayName = requestedName || email.split("@")[0];
  if (!existingUser) {
    const takenNames = await getTakenDisplayNames(ddb, tableName);
    if (requestedName && takenNames.has(foldName(requestedName))) {
      fail(`Display name "${requestedName}" is already taken; choose another.`);
    }
    for (let suffix = 2; takenNames.has(foldName(displayName)); suffix += 1) {
      displayName = `${requestedName || email.split("@")[0]} ${suffix}`;
    }
  }
  const user = existingUser ?? {
    userId,
    displayName,
    email,
    status: "active",
    createdAt: now,
    createdBy: "system:initial-admin",
    updatedAt: now
  };
  const grantId = "org:admin";
  const grantKey = { PK: `USER#${user.userId}`, SK: "GRANT#ORG#admin" };
  const grantRead = await ddb.send(new GetCommand({ TableName: tableName, Key: grantKey, ConsistentRead: true }));
  const existingAdminGrant = grantRead.Item?.data;
  if (existingAdminGrant && existingAdminGrant.userId !== user.userId) {
    fail("The target grant key is occupied by an unexpected user; resolve manually.");
  }
  if (lock && !existingAdminGrant) {
    fail("The initial-admin lock exists but its admin grant is missing; use the documented recovery procedure.");
  }

  const actions = [];
  if (!existingUser) actions.push("create app User record and audit entry");
  if (!existingAdminGrant) actions.push("create organization admin Grant and audit entry");
  if (!lock && !existingAdminGrant) actions.push("record one-time initial-admin provisioning lock");
  if (!cognitoUser) actions.push("create Cognito account and send invitation email");
  if (cognitoUser) actions.push("ensure Cognito admin group membership");

  console.log(JSON.stringify({
    mode: apply ? "APPLY" : "DRY RUN",
    stage,
    region,
    accountId: caller.Account,
    callerArn: caller.Arn,
    tableName,
    userPoolId,
    email,
    displayName: user.displayName,
    userId: user.userId,
    actions: actions.length ? actions : ["verify existing initial admin provisioning"]
  }, null, 2));

  if (!apply) {
    console.log("No changes made. Review this plan, then rerun with --apply --confirm-email <email>.");
    return;
  }

  if (!lock && (!existingAdminGrant || !existingUser)) {
    const grant = existingAdminGrant ?? {
      grantId,
      userId: user.userId,
      kind: "org",
      role: "admin",
      grantedAt: now,
      grantedBy: "system:initial-admin"
    };
    const auditId = `audit_${randomUUID()}`;
    const auditEntry = {
      auditId,
      actorUserId: "system:initial-admin",
      entityType: "Grant",
      entityId: grantId,
      action: "create",
      after: grant,
      timestamp: now,
      requestContext: { source: `initial-admin-provisioning:${caller.Arn}` }
    };
    const auditKey = {
      PK: `AUDIT#Grant#${grantId}`,
      SK: `${now}#${auditId}`
    };
    const bootstrapLock = {
      PK: "SYSTEM#BOOTSTRAP",
      SK: "INITIAL_ADMIN",
      entityType: "InitialAdminBootstrap",
      data: { stage, email, userId: user.userId, provisionedAt: now }
    };
    const transactItems = [];

    if (!existingUser) {
      transactItems.push({ Put: {
        TableName: tableName,
        Item: {
          PK: `USER#${user.userId}`,
          SK: "PROFILE",
          entityType: "User",
          data: user,
          userId: user.userId,
          status: user.status,
          emailNormalized: email,
          displayName: user.displayName,
          createdAt: user.createdAt,
          GSI2PK: `EXT#EMAIL#${email}`,
          GSI2SK: `USER#${user.userId}`,
          GSI3PK: `COLLECTION#USER#${user.status}`,
          GSI3SK: `${user.createdAt}#${user.userId}`
        },
        ConditionExpression: "attribute_not_exists(PK) AND attribute_not_exists(SK)"
      } });
      const userAuditId = `audit_${randomUUID()}`;
      const userAuditEntry = {
        auditId: userAuditId,
        actorUserId: "system:initial-admin",
        entityType: "User",
        entityId: user.userId,
        action: "create",
        after: user,
        timestamp: now,
        requestContext: { source: `initial-admin-provisioning:${caller.Arn}` }
      };
      transactItems.push({ Put: {
        TableName: tableName,
        Item: {
          PK: `AUDIT#User#${user.userId}`,
          SK: `${now}#${userAuditId}`,
          entityType: "AuditEntry",
          data: userAuditEntry,
          auditId: userAuditId,
          actorUserId: userAuditEntry.actorUserId,
          auditedEntityType: "User",
          auditedEntityId: user.userId,
          action: "create",
          timestamp: now
        },
        ConditionExpression: "attribute_not_exists(PK) AND attribute_not_exists(SK)"
      } });
    } else {
      transactItems.push({ ConditionCheck: {
        TableName: tableName,
        Key: { PK: `USER#${user.userId}`, SK: "PROFILE" },
        ConditionExpression: "#status = :active AND emailNormalized = :email",
        ExpressionAttributeNames: { "#status": "status" },
        ExpressionAttributeValues: { ":active": "active", ":email": email }
      } });
    }

    if (!existingAdminGrant) {
      transactItems.push({ Put: {
        TableName: tableName,
        Item: {
          ...grantKey,
          entityType: "Grant",
          data: grant,
          userId: grant.userId,
          grantId,
          kind: "org",
          role: "admin",
          grantedAt: grant.grantedAt,
          GSI3PK: "COLLECTION#GRANT#org",
          GSI3SK: `${grant.grantedAt}#${grantId}`
        },
        ConditionExpression: "attribute_not_exists(PK) AND attribute_not_exists(SK)"
      } });
      transactItems.push({ Put: {
        TableName: tableName,
        Item: {
          ...auditKey,
          entityType: "AuditEntry",
          data: auditEntry,
          auditId,
          actorUserId: auditEntry.actorUserId,
          auditedEntityType: "Grant",
          auditedEntityId: grantId,
          action: "create",
          timestamp: now
        },
        ConditionExpression: "attribute_not_exists(PK) AND attribute_not_exists(SK)"
      } });
    }

    transactItems.push({ Put: {
      TableName: tableName,
      Item: bootstrapLock,
      ConditionExpression: "attribute_not_exists(PK) AND attribute_not_exists(SK)"
    } });

    await ddb.send(new TransactWriteCommand({ TransactItems: transactItems }));
  }

  if (!cognitoUser) {
    await cognito.send(new AdminCreateUserCommand({
      UserPoolId: userPoolId,
      Username: email,
      DesiredDeliveryMediums: ["EMAIL"],
      UserAttributes: [
        { Name: "email", Value: email },
        { Name: "email_verified", Value: "true" },
        { Name: "name", Value: user.displayName }
      ]
    }));
    console.log("Created Cognito account; invitation email sent.");
  } else if (cognitoUser.UserStatus === "FORCE_CHANGE_PASSWORD") {
    await cognito.send(new AdminCreateUserCommand({
      UserPoolId: userPoolId,
      Username: email,
      DesiredDeliveryMediums: ["EMAIL"],
      UserAttributes: [
        { Name: "email", Value: email },
        { Name: "email_verified", Value: "true" },
        { Name: "name", Value: user.displayName }
      ],
      MessageAction: "RESEND"
    }));
    console.log("Resent Cognito invitation email.");
  }

  const groups = await cognito.send(new AdminListGroupsForUserCommand({ UserPoolId: userPoolId, Username: email }));
  if (!(groups.Groups ?? []).some((group) => group.GroupName === "admin")) {
    await cognito.send(new AdminAddUserToGroupCommand({ UserPoolId: userPoolId, Username: email, GroupName: "admin" }));
  }

  console.log(`Initial app admin is ready for ${email}. The app-level DynamoDB Grant is authoritative; Cognito group membership is only a synchronized identity claim.`);
}

main().catch((error) => {
  console.error(`Initial admin provisioning failed: ${error.message ?? error}`);
  process.exitCode = 1;
});
