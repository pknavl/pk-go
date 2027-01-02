# DynamoDB keys

## Tables

| Table | Holds | Expiry, recovery |
|---|---|---|
| `{project}-{stage}` | everything the app is about | point-in-time recovery and deletion protection in prod |
| `{project}-audit-{stage}` | who changed what | entries are removed 60 days after they are written; no recovery |
| `{project}-ws-connections-{stage}` | open WebSocket connections | removed after a day |

Nothing may read audit entries as data, since they expire. A proposal's history is kept in its
own records, written along with the audit entry.

The app table has a stream (new and old images), read by the `app` service to tell open pages what
changed. See [live updates](realtime.md).

## Keys

Records are filed under what they belong to (`EVENT#id`, `USER#id`), and read with one query.
`serverless/app/src/features/domain/keys.ts` and `records.ts` are the reference.

Lookup records lead to a record by a value that only one record may have. Each is written in the
same transaction as its record, with a condition.

| PK | SK | Leads to |
|---|---|---|
| `SUB#subject` | `LOOKUP` | who is signing in |
| `EMAIL#address` | `LOOKUP` | a person, by email |
| `NAME#name` | `LOOKUP` | a person, by display name |
| `SLACK#id` | `LOOKUP` | a person, by Slack member |
| `SLUG#slug` | `LOOKUP` | an event, unless archived |
| `VENUE_NAME#name` | `LOOKUP` | a venue |
| `LOOKUP#TASK#id` | `META` | a task's event |

Other records kept alongside:

| PK | SK | Use |
|---|---|---|
| `USER#id` | `DEDUPE#channel#key` | that they have been told |
| `USER#id` | `CONNECTION#connectionId` | their open WebSocket connections |
| `PROPOSAL_HISTORY#id` | `timestamp#id` | a proposal's changes of status and handler |

The audit table files entries under the record changed (`AUDIT#type#id`, `timestamp#id`). Its one
index, `ByMonth` (`auditMonth`, `timestamp`), lists the latest changes to anything.

The app table has three indexes, each with all attributes:

| Index | Keys | Holds |
|---|---|---|
| `ByType` | `TypePK`, `TypeSK` | all of one type: `USER`, `GRANT`, `EVENT` and `SESSION` (by date), `PRESENTER`, `TASK#OPEN`, `TASK#DONE`, `VENUE`, `EXPENSE` |
| `ByPerson` | `PersonPK`, `PersonSK` | what a person is part of: presenting, RSVPs, proposals |
| `DueWork` | `DuePK`, `DueSK` | only what is waiting: notifications to send (`SEND`), reminders (`REMIND`) |

An index lags behind writes. Before anything is sent, guarded or written back because of what an
index said, the record is read again by its key. A record made a moment ago can be missing from
a list (the scheduled job adds the notifications it has only just queued).

So that people see their own changes at once, each API response names (in `x-recent-writes`) the
listed records its request created, changed or deleted, including those changed as a side effect.
The browser sends the names back for two minutes, and index lists read those records by key
(`features/data/recent-writes.ts`). Nothing about the records is kept in the browser. This does
not cover changes made by other people, the scheduled job or the public form, which appear when
the index catches up.

A queued notification is claimed (`claimedUntil`, ten minutes) before it is sent, so two runs
never both send it. If a run dies after claiming, a later one sends it; if it dies after sending
and before recording that, it is sent twice rather than lost.

No part of the app scans the app table.

## An existing stage must be reset

There is no migration. A table made before this design lacks the lookup records and index keys,
and CloudFormation cannot update it in place: the design removes three indexes and adds three,
and one update may only add or remove one. Reset the stage as in
[Destructive dev reset](deployment.md#destructive-dev-reset-pre-launch-only), before deploying.

## Testing against a local DynamoDB

The tests in `serverless/app/tests/integration` are skipped unless a local DynamoDB is named.
With [DynamoDB Local](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DynamoDBLocal.html)
running on port 8000:

```bash
AWS_ENDPOINT_URL_DYNAMODB=http://localhost:8000 AWS_REGION=us-east-2 \
  AWS_ACCESS_KEY_ID=local AWS_SECRET_ACCESS_KEY=local \
  npm run test --workspace @pkgo/app-service
```
