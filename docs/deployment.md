# Deployment Architecture and Integration Configuration

This guide explains which deployment tool owns each resource, the required deployment order, and how to configure optional integrations.

SSM parameter paths listed here are suffixes under `/${PROJECT_SLUG}/${stage}` unless a full path is shown. For example, the dev uploads-bucket parameter is `/pk-go/dev/app/presenter-uploads-bucket`.

## Resource ownership and deployment order

Terraform and Serverless Framework Compose manage separate resource groups:

- `scripts/bootstrap-account.sh` creates the remote Terraform state bucket.
- `infra/terraform/bootstrap` creates account-level prerequisites such as GitHub OIDC deployment roles. It does not create application resources.
- `infra/terraform/org` manages organization-level DNS access and related resources.
- `infra/terraform/dev` and `infra/terraform/prod` invoke `infra/terraform/main` to create environment resources such as Cognito, frontend and uploads buckets, CloudFront, certificates, and SSM parameters.
- `serverless/infra` creates the application and WebSocket DynamoDB tables, and the application table's stream, which `app` subscribes to for [live updates](realtime.md). The stream is added to an existing table in place; `infra` must be deployed before `app`, as Compose already does.
- `serverless/app`, `serverless/ws`, and `serverless/api` create application Lambda/API Gateway resources. Serverless Compose deploys `infra` first, then dependent services.
- GitHub Actions coordinates ongoing Terraform and Serverless deployments. `main` targets dev; `live` targets production. The Manual Deploy to Dev workflow can deploy a selected branch to dev.

Terraform state, Serverless CloudFormation deployment state, and app data are distinct. Removing the Serverless `infra` stack deletes its DynamoDB tables and application records; it does not remove Terraform-managed Cognito, S3 uploads, CloudFront, or DNS resources. Use `serverless remove` only for an intentional service teardown, not as an update procedure.

**Terraform must apply before Serverless deploys.** The app service resolves `/app/presenter-uploads-bucket` from SSM at deploy time, so Terraform must create the bucket and parameter first.

## Core parameters (required)

Provisioned by Terraform (`infra/terraform/main`) and published to SSM:

- `/cognito/user-pool-id`, `/cognito/app-client-id`
- `/acm/apigw-certificate-arn`
- `/app/presenter-uploads-bucket`

## First deploy and existing-environment constraints

Review a `terraform plan` and the Serverless CloudFormation changes before applying them, especially when the AWS account already contains resources from an earlier version of the application or generator template.

The uploads bucket name is published to SSM by Terraform and resolved by `serverless/app/serverless.yml`. Therefore, apply the target environment's Terraform before deploying any Serverless service.

CloudFormation can add or remove only one of a table's indexes per deploy. The key design is in
[`dynamodb.md`](dynamodb.md); a stage deployed with the earlier `GSI1`-`GSI3` indexes must be
[reset](#destructive-dev-reset-pre-launch-only).

## Production DynamoDB deletion protection

The `serverless/infra` CloudFormation template enables `DeletionProtectionEnabled` on the app-data table for the `prod` stage and leaves it disabled for `dev`. The audit table is unprotected in both: its entries expire after 60 days and nothing depends on them. The WebSocket connections table remains unprotected because it contains transient connection state, not durable application records.

With production deletion protection enabled, deleting the production `serverless/infra` stack will fail rather than delete the app-data table. This is intentional. An approved production teardown or migration must first disable the protection through the production Serverless template and deploy that change, then perform the separately reviewed deletion. Never disable production protection as part of a routine deploy or reset workflow.

## Production DynamoDB point-in-time recovery

The same template turns on point-in-time recovery for the app-data table in `prod` only, so it can be restored to any moment within the recovery window (35 days). A restore makes a new table; moving its data back, or pointing the stack at it, is a separate, reviewed step.

**The Cognito `user` group is replaced, not renamed.** Terraform destroys the legacy `user` group and creates app-aligned groups such as `admin`, `organizer`, `presenter`, `emcee`, and `volunteer`. Memberships in the legacy group are lost. Cognito group membership is not the app authorization source of truth; app permissions come from DynamoDB `Grant` records. Re-provision invited users and app grants through the application procedures after deployment. `scripts/create-cognito-users.sh` is only a legacy generator-demo helper and does not create app `User` or `Grant` records.

**The Cognito pool runs on the Essentials feature plan.** `user_pool_tier` is
pinned to `ESSENTIALS` because choice-based auth (`ALLOW_USER_AUTH`) and the
`EMAIL_OTP` first auth factor require it. This tier is billed per monthly
active user; Lite will not support OTP sign-in.

**Account-level S3 Block Public Access must be off.** The uploads bucket sets
`block_public_policy = false` so the `public/*` read policy can attach. If the
account has Block Public Access enabled at the account level, the bucket policy
apply fails.

## Uploads bucket layout and access model

The uploads bucket is split by prefix:

- `public/...` — anonymously readable marketing/program assets (headshots,
  event posters). Plain S3 URLs are stored on
  records and rendered directly by the app and public site.
- `private/...` — receipts and presentation files. These are **not** publicly
  readable. Records store a `s3-private://{key}` reference and the app
  resolves it to a short-lived (15 min) presigned GET URL via
  `POST /v1/assets/resolve` (receipts: organizer-only; presentation files:
  owner or organizer).

The bucket has a CORS configuration allowing presigned `PUT` uploads from the
app origin (plus `http://localhost:5173` outside prod). Without it, direct
browser uploads fail.

## Account binding

App accounts are bound to the immutable Cognito `sub` claim on first sign-in.
Email is only used to claim pre-provisioned (invited) accounts that have never
signed in; once bound, a token whose email matches but whose subject differs
is rejected with `AUTH_SUBJECT_MISMATCH`.

## Initial app administrator

A new environment needs an app-level organization `admin` grant before anyone can use administrator-only workflows. Cognito group membership alone does not create this grant. After Terraform and all Serverless services have deployed, an authorized operator runs `npm run provision:initial-admin` as documented in the root `README.md`. The command writes the app user, admin grant, and audit record, then ensures a Cognito invitation and `admin` group membership.

Run this operation separately for each environment using temporary credentials scoped to that environment. It is not part of Terraform infrastructure bootstrap and must not run automatically on normal deployments.

## Integration secrets

Every optional integration setting comes from a GitHub secret. Terraform writes
it to SSM, and the backend reads it when it is deployed, so run a full deploy
after changing one.

Use **repository secrets** for values that dev and prod share. An **environment
secret** of the same name on `dev` or `prod` takes precedence for that stage.
Consider separate values where dev could otherwise touch real data: the
Mailchimp audience IDs (dev sign-ups would join the real lists), the Slack bot
token (dev would message real people) and the OneDrive events folder.

| GitHub secret | SSM parameter |
| --- | --- |
| `MAILCHIMP_API_KEY` | `/integrations/mailchimp/api-key` |
| `MAILCHIMP_SERVER_PREFIX` | `/integrations/mailchimp/server-prefix` |
| `MAILCHIMP_GENERAL_AUDIENCE_ID` | `/integrations/mailchimp/general-audience-id` |
| `MAILCHIMP_PRESENTER_ALUMNI_AUDIENCE_ID` | `/integrations/mailchimp/presenter-alumni-audience-id` |
| `MSGRAPH_TENANT_ID` | `/integrations/msgraph/tenant-id` |
| `MSGRAPH_CLIENT_ID` | `/integrations/msgraph/client-id` |
| `MSGRAPH_CLIENT_SECRET` | `/integrations/msgraph/client-secret` |
| `ONEDRIVE_DRIVE_ID` | `/integrations/onedrive/drive-id` |
| `ONEDRIVE_TEMPLATE_PATH` | `/integrations/onedrive/template-path` |
| `ONEDRIVE_EVENTS_ROOT_PATH` | `/integrations/onedrive/events-root-path` |
| `NOTIFICATIONS_EMAIL_FROM` | `/notifications/email-from` |
| `SLACK_BOT_TOKEN` | `/integrations/slack/bot-token` |
| `SLACK_CLIENT_ID` | `/integrations/slack/client-id` |
| `SLACK_CLIENT_SECRET` | `/integrations/slack/client-secret` |
| `SLACK_SIGNING_SECRET` | `/integrations/slack/signing-secret` |

Terraform creates each parameter as a `SecureString` using a write-only value,
so the value is not kept in state. GitHub is the source of truth:

- A parameter exists only while its secret is set. Removing the secret deletes
  it, as does a manual `terraform apply` without the matching `TF_VAR_*`
  variables; the next CI deploy restores it.
- A `SecureString` created by hand is left alone until its secret is set, and is
  then taken over.
- AWS cannot turn a `String` parameter into a `SecureString`. Delete any
  hand-made `String` parameter before setting its secret, or the apply fails.
  To list them for a stage:

  ```bash
  aws ssm describe-parameters --region us-east-2 \
    --parameter-filters 'Key=Name,Option=BeginsWith,Values=/pk-go/dev/integrations/,/pk-go/dev/notifications/' \
    --query "Parameters[?Type!='SecureString'].Name"
  ```

## Email delivery (SES)

Two things send email: Cognito (sign-in codes, invitations, email and password
verification) and the scheduled `processReminders` function (queued `email`
notifications). Cognito's built-in sender is capped at roughly 50 emails a day,
and AWS documents that email one-time codes require SES.

Cognito's invitation and code emails are worded in
`infra/terraform/main/email/` (subjects are in `main.tf`). Everyone is invited
without a password and signs in with an emailed code.

Terraform creates, in each account:

- an SES identity for the domain
- its three DKIM records
- a custom MAIL FROM subdomain (`bounce.<domain>` in prod, `bounce-dev.<domain>`
  in dev) with its MX and SPF records

The domain's own SPF and DMARC records are not managed.

### First-time setup, per account

1. Re-apply `infra/terraform/bootstrap` (see the root README) so the deploy role
   can manage SES. The next deploy fails without this.
2. If the domain was already added to SES by hand in that account, delete that
   identity or import it, or the apply fails:
   `aws sesv2 list-email-identities --region us-east-2`
3. Deploy, then wait until the identity shows as verified:
   `aws sesv2 get-email-identity --email-identity <domain> --region us-east-2`
4. Request [production access](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html)
   in the SES console. AWS reviews the request. Until it is granted, SES only
   delivers to verified addresses.
5. Set the GitHub **environment variable** `SES_SENDING_ENABLED` to `true` and
   deploy again. Cognito switches to SES, and notification email is turned on.

Mail is sent from `no-reply@<domain>`. Set the `NOTIFICATIONS_EMAIL_FROM`
[integration secret](#integration-secrets) to use another address on the same
domain.

While `SES_SENDING_ENABLED` is off, Terraform leaves Cognito's email settings as
they are, and queued notifications wait unless `NOTIFICATIONS_EMAIL_FROM` is set.

## Slack

Used for:

- delivering queued `slack` notifications (DMs to people who have connected Slack)
- connecting accounts: first by matching the account email against the workspace,
  then, if that fails, through Sign in with Slack
- verifying member IDs that an admin enters for someone

Organizers and admins can always connect Slack. For anyone else, an organizer or
admin turns it on from that person's page under Users.

Setup:

1. Create a Slack app in the workspace (or reuse the existing one used for
   `serverless/api` event subscriptions).
2. Add bot token scopes: `chat:write`, `users:read`, `users:read.email`, `im:write`.
3. Under **OAuth & Permissions**, add the user token scope `openid`, and add a
   redirect URL for each app address: `https://app-dev.<domain>/settings` (dev)
   and `https://app.<domain>/settings` (prod). Slack only accepts HTTPS, so Sign
   in with Slack does not work against `localhost`.
4. Install the app to the workspace and copy the bot token (`xoxb-...`). Copy the
   client ID and client secret from **Basic Information**.
5. Add the `SLACK_*` [integration secrets](#integration-secrets), then deploy.

Without the bot token:

- Slack notifications stay `queued` (deferred).
- Nobody can connect. A member ID entered by an admin is kept but stays
  unconfirmed, so **Slack reminders** remains disabled until it is saved again
  with a token in place.

Without the client ID and secret, only the email match and admin entry are offered.

The separate `serverless/api` service also reads a Slack signing secret from
SSM for event/interactivity endpoints (see `serverless/api/serverless.yml`).

## SMS

Not implemented. Queued `sms` notifications are marked `skipped` by the
delivery job. Twilio (or SNS) can be added later behind the same
`NotificationDelivery` queue.

## Mailchimp

People's mailing-list choices, made under **Settings**, sync to Mailchimp
audiences.

Set the `MAILCHIMP_*` [integration secrets](#integration-secrets).

Behavior:

- A checked box subscribes. Unchecking a box unsubscribes; a box that was never
  checked changes nothing in Mailchimp.
- The presenter alumni list is offered only to people who have presented.
- The day after an event, its presenters who aren't on both lists get a task to
  choose. Saving the choices completes it.
- Results are recorded on `User.mailingListPreferences` (`syncedAt`,
  `lastError`). After a failure, saving again retries.
- When unconfigured, sync attempts report an explicit
  "mailchimp is not configured" skip reason instead of failing silently.

## OneDrive / PowerPoint templates (Microsoft Graph)

Each presentation gets its own PowerPoint: the backend copies a template into an
event folder on OneDrive and shares it with an anyone-with-the-link edit link.
The link is stored on the `Presentation` record, which presenters giving one talk
share, and shows up for them and for organizers.

Naming convention: `PechaKucha-v{volume}-{firstName}.pptx`, with conflicts
resolved as `{firstName}{LastInitial}`, then `{firstName}-{lastName}`, then a
numeric suffix. Files land in `{events-root}/PechaKucha-v{volume}/`.

Azure AD app registration (one-time):

1. Register an app in Entra ID (Azure AD) for the tenant that owns the OneDrive.
2. Add **application** permission `Files.ReadWrite.All` (Microsoft Graph) and
   grant admin consent.
3. Create a client secret.
4. Find the drive ID for the target OneDrive/SharePoint document library
   (`GET /users/{upn}/drive` or `GET /sites/{site-id}/drive`).
5. Anonymous ("anyone with the link") sharing must be allowed by the tenant /
   site sharing policy for `createLink` with `scope: anonymous` to succeed.

Set the `MSGRAPH_*` and `ONEDRIVE_*` [integration secrets](#integration-secrets).
The template path looks like `/Templates/PechaKucha-Template.pptx`; the events
folder is optional and defaults to `/PechaKucha Events`.

Behavior:

- The template is created when a presenter is onboarded (confirmed, with an
  email address). If that fails they are still confirmed, and an organizer can
  create it from the roster.
- `POST /v1/events/{eventId}/presenters/{userId}/onedrive-template`
  (organizer-only; "Create PPT Template" under a presenter's "Presentation"
  menu item) creates it, or replaces it with a fresh copy and link.
- A `presentation_template_ready` notification with the link is queued once the
  presenter is onboarded (deduped per event+presenter).
- When unconfigured, onboarding skips it and the endpoint returns
  `ONEDRIVE_NOT_CONFIGURED`.
- Slide previews are not generated yet; the presenter sees 20 empty frames.

## Public marketing site

The `website/` workspace (`@pkgo/website`) is a Vite app served from its own S3
bucket and CloudFront distribution: `dev.<domain>` in dev and the apex domain in
prod. Both deploy workflows publish it with the admin app. The dev copy is sent
with `X-Robots-Tag: noindex`. To view local changes against dev data:

```bash
VITE_PUBLIC_API_URL=https://app-api-dev.<domain> npm run dev --workspace @pkgo/website
```

- Build-time env: `VITE_PUBLIC_API_URL` (CI passes the app API URL, e.g.
  `https://app-api.<domain>`); optional `VITE_SUBSCRIBE_URL` to override the
  Mailchimp signup link.
- Data comes from unauthenticated app-service routes:
  - `GET /public/site`: published events (upcoming/past), current organizers
  - `GET /public/events/{slug}`: event detail with confirmed presenters not hidden from the program
- The proposal form on `/be-a-presenter` posts to the one public route that writes,
  `POST /public/proposals`. It makes a contact (unless the email is already on record, which is
  then left unchanged), a proposal and a claimable task for organizers. It sends nothing to the
  address given. It is limited to 3 an hour from one address, 10 an hour and 30 a day in all
  (`serverless/app/src/features/proposals/service.ts`)
- Passing the hourly or daily limit on everyone together closes the form and notifies
  organizers. Organizers close and reopen it on the app's Proposals page, with no deployment;
  reopening restarts those counts. `GET /public/proposals` tells the website which it is
- Content is managed in the admin portal:
  - "Website" page: redirects, which work as SquareSpace's URL mappings do. The app copies them to a
    CloudFront key-value store, and a CloudFront Function answers them with real 301s and 302s
    (`infra/terraform/main/redirects.js`). Other page text is fixed in `website/src/pages/`
  - Organizers are listed from their own profiles (name, bio, photo): everyone with organizer or
    admin access
  - "Event program" tab per event: description, ticket URL, publish/unpublish
  - "Marketing materials" tab per event: posters shown on the website
- Pages are addressed by path, so the distribution returns `index.html` for unknown paths.
- Go-live: the prod apex Route53 alias record is intentionally disabled in
  `infra/terraform/main/main.tf`.

## Verifying a deployment

1. `POST /v1/integrations/slack/link-by-email` as an organizer — confirms the
   bot token works.
2. Create a task due soon and wait for the reminder schedule (5 min) — the
   `processReminders` response logs queue + delivery counts.
3. Check `NotificationDelivery` rows in DynamoDB: `state` should move from
   `queued` to `sent` (or `skipped`/`failed` with `failureReason`).

## Destructive dev reset (pre-launch only)

This is an exceptional recovery/reset procedure, not a deployment step. Use it only when the target stage's application data is confirmed disposable. It removes Serverless-managed CloudFormation stacks and the DynamoDB data in `serverless/infra`; it does not remove Terraform-managed Cognito, uploads, frontend hosting, certificates, or DNS resources. The uploaded files are emptied in a step of their own.

All three tables (app data, audit and WebSocket connections) are deleted with the `infra` stack; none is retained, so the redeploy can create them again under the same names.

1. Verify AWS credentials resolve to the intended dev account and stage. Never use this procedure against production.
2. Check out the code that is **currently deployed**. Removal reads each service's configuration, and a newer version can refer to outputs that the old `infra` stack does not have.
3. Remove every service, with the environment variables a deploy needs (see the root README). Compose removes `app`, `ws` and `api` before `infra`, which they depend on:

   ```bash
   export PROJECT_SLUG=pk-go DOMAIN=<domain>
   npm ci
   cd serverless && npx serverless remove --stage dev
   ```

4. If deletion fails because a custom-domain API mapping blocks deletion of an API Gateway stage, inspect the stack resources and events. Only remove a mapping after confirming its domain, API, stage, and account; then retry stack removal. The mapping is sometimes already gone and the removal only needs retrying. A retry of every service stops at the first one already removed, so remove the rest one at a time, `infra` last, for example `npx serverless ws remove --stage dev`.
5. Once the tables are gone, no record points to any uploaded file. Empty the uploads bucket, which keeps old versions too. This can't be undone, and is a dry run without `--apply`:

   ```bash
   scripts/empty-dev-uploads.sh --expected-account-id <dev-account-id>
   ```

6. Redeploy with GitHub Actions (push to `main`, or run **Manual Deploy to Dev**), which creates `infra` first and then the other services. The recreated API domains have new addresses, and the workflow also points DNS at them; after a local deploy, run `scripts/sync-api-dns.sh` yourself.
7. Re-provision the initial app administrator using the root README instructions, then run the dev acceptance checklist. Cognito accounts survive a reset, but app users and grants do not. If the administrator has signed in since the reset, their user record already exists and only the grant is added.

Do not delete individual DynamoDB items or manually recreate CloudFormation-managed resources as a substitute for this process. For production data or a non-disposable table, plan an explicit migration and backup instead of a reset.
