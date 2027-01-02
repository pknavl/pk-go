# PechaKucha Night Operations Platform (`pk-go`)

The PechaKucha Night Operations Platform is an AWS-hosted application for event organizers and presenters. It includes an authenticated operations portal, presenter self-service workflows, a public program/marketing site, and integrations for communications and event logistics.

The application uses React/Vite, TypeScript Lambda services, Amazon Cognito, DynamoDB, Terraform, Serverless Framework Compose, and GitHub Actions. Deployment defaults in this repository target the PechaKucha Asheville domain; account IDs, domain names, and identity-provider settings must be supplied for each installation.

## What the Repository Contains

- Terraform-managed AWS account infrastructure, including Cognito, S3, CloudFront, certificates, and Route 53 integration
- Serverless Framework Compose services for shared DynamoDB resources, the authenticated app API, WebSocket events, and third-party REST API
- `frontend/`: authenticated React/Vite operations portal
- `website/`: public React/Vite marketing and program site
- `shared/`: code shared across services
- GitHub Actions workflows for checks, Terraform plans/applies, and dev/prod deployments
- `docs/deployment.md`: deployment and integration configuration for operators

Authorization is based on application `Grant` records in DynamoDB. Cognito authenticates users and carries app-aligned groups, but group membership alone does not grant application permissions.

See [`docs/deployment.md`](docs/deployment.md) for resource ownership, deployment order, and integration configuration.

## URL Layout

Expected DNS pattern:

- `domain.tld` -> public marketing/program site (apex, production)
- `dev.domain.tld` -> dev public site, hidden from search engines
- `app.domain.tld` -> prod app frontend
- `app-dev.domain.tld` -> dev app frontend
- `app-api.domain.tld` -> prod app HTTP API
- `app-api-dev.domain.tld` -> dev app HTTP API
- `api.domain.tld` -> prod third-party REST API
- `api-dev.domain.tld` -> dev third-party REST API
- `app-ws.domain.tld` -> prod WebSocket API
- `app-ws-dev.domain.tld` -> dev WebSocket API

## Repository Structure

```text
.
├── README.md
├── docs/
│   └── deployment.md
├── frontend/
├── website/
├── infra/
│   └── terraform/
│       ├── bootstrap/
│       ├── dev/
│       ├── main/
│       ├── org/
│       └── prod/
├── scripts/
├── serverless/
│   ├── api/
│   ├── app/
│   ├── infra/
│   ├── ws/
│   └── serverless-compose.yml
└── shared/
```

## Testing Convention

The application workspaces use `src/` and `tests/` directories for implementation and unit/component tests.

- `src/` contains implementation.
- `tests/` contains unit/component tests.
- `tests/integration/` is reserved for integration-level tests when needed.

Lambda handlers are intentionally thin wrappers; most tests should focus on reusable components.

## Prerequisites

- Node.js 26+ (`nvm install` picks up `.nvmrc`)
- npm 11+
- Terraform 1.11+ (CI uses 1.15.9)
- AWS CLI v2
- `jq`

## How Infrastructure and Application Deployment Fit Together

This repository uses two infrastructure-as-code systems that manage separate resource groups. Use the appropriate system for each resource; Terraform and Serverless deploy different parts of the platform.

### Terraform: account and environment infrastructure

- `scripts/bootstrap-account.sh` creates only the remote Terraform state bucket in an AWS account.
- `infra/terraform/bootstrap` creates account-level deployment prerequisites, including the GitHub Actions OIDC role. It does not create the application's DynamoDB tables or Lambda services.
- `infra/terraform/org` manages organization-level DNS access and related Route 53 resources.
- `infra/terraform/dev` and `infra/terraform/prod` call the shared `infra/terraform/main` module to create environment resources such as Cognito, uploads/frontend S3 buckets, CloudFront, certificates, and SSM parameters.

### Serverless Framework Compose: application services

The root `serverless/serverless-compose.yml` deploys separate CloudFormation stacks:

1. `serverless/infra` creates the app and WebSocket DynamoDB tables. This service must be deployed before services that import its outputs.
2. `serverless/app` deploys the authenticated HTTP API and scheduled jobs.
3. `serverless/ws` deploys the WebSocket API.
4. `serverless/api` deploys the third-party REST API.

Compose deploys `app`, `ws`, and `api` after `infra` and may deploy those three services in parallel. Their Lambda functions and API resources are not Terraform-managed. App data in DynamoDB is separate from Terraform state and Serverless deployment artifacts.

### Normal deployment sequence

1. Apply the one-time account and organization prerequisites where needed.
2. Apply the target environment's Terraform (`dev` or `prod`). Terraform must publish required values such as the uploads bucket name to SSM before Serverless resolves its configuration.
3. Deploy the Serverless Compose project for the same stage.
4. Build and publish the frontend. GitHub Actions performs this as part of the configured deployment workflow.

For ongoing changes, use GitHub Actions. The `main` branch deploys dev; the `live` branch deploys prod. Review pull-request checks and Terraform plans before merging. The Manual Deploy to Dev workflow can deploy a selected branch to dev.

## Manual Setup (One Time)

### 1) Create AWS Accounts

Create and secure:

- `org`
- `dev`
- `prod`

### 2) Create Route53 Hosted Zone in Org Account

- Create hosted zone for your domain in org account.
- Point registrar nameservers to the hosted zone.

### 3) Run Prerequisites Script per Account

Run this once in each account context/profile:

```bash
scripts/bootstrap-account.sh --account org --project pk-go --region us-east-2
scripts/bootstrap-account.sh --account dev --project pk-go --region us-east-2
scripts/bootstrap-account.sh --account prod --project pk-go --region us-east-2
```

This creates only:

- Terraform state bucket

State is locked with an S3 lockfile (`use_lockfile` in each root's `backend.tf`), which needs Terraform 1.11 or newer.

### 4) Bootstrap Terraform in Each Account

Run `infra/terraform/bootstrap` once per account (switch AWS credentials/profile each time).

This is a local setup stage. Do not run bootstrap Terraform in GitHub Actions.
After local bootstrap + initial org/env applies complete, regular updates should go through GitHub Actions workflows.

Example for dev:

```bash
terraform -chdir=infra/terraform/bootstrap init \
  -backend-config="bucket=pk-go-dev-tf-state" \
  -backend-config="key=terraform/bootstrap-dev.tfstate" \
  -backend-config="region=us-east-2" \
  -backend-config="encrypt=true"

terraform -chdir=infra/terraform/bootstrap apply \
  -var "project_name=pk-go" \
  -var "account_name=dev" \
  -var "region=us-east-2" \
  -var "github_owner=<your-github-owner>" \
  -var "github_repo=<your-repo-name>"
```

Repeat for org/prod with the correct `account_name` and backend config key.

For dev/prod bootstrap apply, include org role ARN once org Terraform has been applied:

```bash
terraform -chdir=infra/terraform/bootstrap apply \
  -var "project_name=pk-go" \
  -var "account_name=dev" \
  -var "region=us-east-2" \
  -var "github_owner=<your-github-owner>" \
  -var "github_repo=<your-repo-name>" \
  -var "org_route53_role_arn=arn:aws:iam::<ORG_ACCOUNT_ID>:role/pk-go-route53-manager"
```

Run similarly for `org` and `prod` (`account_name=org` / `prod`).

### 5) Apply Org Terraform

After org bootstrap role is available:

```bash
terraform -chdir=infra/terraform/org init \
  -backend-config="bucket=pk-go-org-tf-state" \
  -backend-config="key=terraform/org.tfstate" \
  -backend-config="region=us-east-2" \
  -backend-config="encrypt=true"

terraform -chdir=infra/terraform/org apply \
  -var "project_name=pk-go" \
  -var "domain=<domain.tld>" \
  -var "zone_id=<hosted-zone-id>" \
  -var 'trusted_role_arns=["arn:aws:iam::<DEV_ACCOUNT_ID>:role/pk-go-dev-github-deploy","arn:aws:iam::<PROD_ACCOUNT_ID>:role/pk-go-prod-github-deploy"]'
```

### 6) Apply Env Terraform (dev, then prod)

An environment apply uses the `org_route53_role_arn` to manage Route 53 records in the organization account. The caller must have permission to assume that role, and the role must trust the caller. The configured GitHub Actions deployment roles satisfy this trust path; an interactive SSO profile may not. Use the CI workflow for ongoing plans/applies unless local cross-account access has been explicitly authorized.

```bash
terraform -chdir=infra/terraform/dev init \
  -backend-config="bucket=pk-go-dev-tf-state" \
  -backend-config="key=terraform/dev.tfstate" \
  -backend-config="region=us-east-2" \
  -backend-config="encrypt=true"

terraform -chdir=infra/terraform/dev apply \
  -var "project_name=pk-go" \
  -var "domain=<domain.tld>" \
  -var "zone_id=<hosted-zone-id>" \
  -var "org_route53_role_arn=arn:aws:iam::<ORG_ACCOUNT_ID>:role/pk-go-route53-manager"
```

Repeat for prod (`infra/terraform/prod`).

### 7) Configure Role ARN Variables for GitHub Actions

After local bootstrap and org apply, set the role-ARN variables that regular workflows use:

- `ORG_DEPLOY_ROLE_ARN=arn:aws:iam::<ORG_ACCOUNT_ID>:role/pk-go-org-github-deploy`
- `DEV_DEPLOY_ROLE_ARN=arn:aws:iam::<DEV_ACCOUNT_ID>:role/pk-go-dev-github-deploy`
- `PROD_DEPLOY_ROLE_ARN=arn:aws:iam::<PROD_ACCOUNT_ID>:role/pk-go-prod-github-deploy`
- `ORG_ROUTE53_ROLE_ARN=<output org_route53_role_arn from infra/terraform/org>`

## GitHub Variables

Set these as GitHub Actions **repository Variables** (not Secrets). Secrets are for sensitive values only; role ARNs and deployment identifiers are configuration and should be visible in repository settings.

Set repository variables:

- `AWS_REGION` (example `us-east-2`)
- `PROJECT_SLUG` (required; no default)
- `DOMAIN` (example `example.org`)
- `ROUTE53_ZONE_ID` (hosted zone id in org account)
- `ORG_DEPLOY_ROLE_ARN` (example `arn:aws:iam::<ORG_ACCOUNT_ID>:role/pk-go-org-github-deploy`)
- `DEV_DEPLOY_ROLE_ARN` (example `arn:aws:iam::<DEV_ACCOUNT_ID>:role/pk-go-dev-github-deploy`)
- `PROD_DEPLOY_ROLE_ARN` (example `arn:aws:iam::<PROD_ACCOUNT_ID>:role/pk-go-prod-github-deploy`)
- `ORG_ROUTE53_ROLE_ARN` (example `arn:aws:iam::<ORG_ACCOUNT_ID>:role/pk-go-route53-manager`)
- `AWS_SIGNIN_START_URL` (optional; set only when using aws.<domain> redirect feature)
- `SES_SENDING_ENABLED` (optional; set to `true` on the `dev` or `prod` environment once that account has SES production access; see [`docs/deployment.md`](docs/deployment.md#email-delivery-ses))

Optional but recommended:

- `GITHUB_OWNER_OVERRIDE` (if repository owner differs from deploy trust target)

Optional deployment branches:

- `main` for dev deploys (automatic)
- `live` for prod deploys (automatic)

### Integration secrets

Set these as **repository secrets**. To give one stage a different value, add an **environment secret** of the same name on `dev` or `prod`, which takes precedence. All are optional; see [`docs/deployment.md`](docs/deployment.md#integration-secrets).

- `MAILCHIMP_API_KEY`
- `MAILCHIMP_SERVER_PREFIX`
- `MAILCHIMP_GENERAL_AUDIENCE_ID`
- `MAILCHIMP_PRESENTER_ALUMNI_AUDIENCE_ID`
- `MSGRAPH_TENANT_ID`
- `MSGRAPH_CLIENT_ID`
- `MSGRAPH_CLIENT_SECRET`
- `ONEDRIVE_DRIVE_ID`
- `ONEDRIVE_TEMPLATE_PATH`
- `ONEDRIVE_EVENTS_ROOT_PATH`
- `NOTIFICATIONS_EMAIL_FROM`
- `SLACK_BOT_TOKEN`
- `SLACK_CLIENT_ID`
- `SLACK_CLIENT_SECRET`
- `SLACK_SIGNING_SECRET`

No long-lived AWS secrets are required. Workflows use GitHub OIDC to assume roles provided through repository variables.

## GitHub Workflows

- `PR Checks`: lint, typecheck, tests, Terraform plans
- `Deploy`:
  - merge to `main` -> deploy dev
  - merge to `live` -> deploy prod + create release
- `Manual Deploy to Dev`:
  - choose branch
  - choose components: `org`, `backend`, `frontend`

Important naming convention:

- `bootstrap` means local-only setup (scripts + `infra/terraform/bootstrap`).
- GitHub Actions runs only regular/main workflows (`org`, `dev`, `prod` applies + service/frontend deploy).

`Manual Deploy to Dev` targets dev account/environment and supports deploying a selected branch to dev.

## Local Development

Install dependencies and run the repository checks:

```bash
npm ci
npm run check
```

Run the operations portal:

```bash
npm run dev --workspace @pkgo/frontend
```

Serverless Framework v4 requires a key. GitHub Actions reads it from a secret named `SERVERLESS_ACCESS_KEY`. On a workstation, set the environment variable of the same name or run `npx serverless login`.

To deploy from a workstation, first complete the one-time Terraform setup and authenticate to the target AWS account with a temporary profile. Set the values used by Serverless configuration, then deploy the dev Compose project:

```bash
export AWS_PROFILE=your-dev-profile
export AWS_SDK_LOAD_CONFIG=1
export AWS_REGION=us-east-2
export PROJECT_SLUG=pk-go
export DOMAIN=pechakuchaavl.org
aws sso login --profile "$AWS_PROFILE"

npm run compose:deploy:dev
```

The `AWS_PROFILE` value is the name of an AWS CLI profile configured for the dev account. For routine deployments, use GitHub Actions rather than a workstation profile.

## Initial App Administrator (After Deployment)

This is **not** the infrastructure `bootstrap` step above. Infrastructure bootstrap creates the Terraform state bucket and deployment roles. Initial app-admin provisioning happens only after Terraform and all Serverless Compose services have deployed, because it writes application records to the app DynamoDB table.

The app uses Cognito to authenticate people, but DynamoDB `Grant` records are the authorization source of truth. Cognito group membership by itself does not grant app-admin access. This one-time operator command creates the app `User`, organization-level `admin` `Grant`, audit record, and matching Cognito account/group membership. Cognito sends an invitation; no password is passed on the command line.

Requirements:

- Deploy the environment's Terraform and Serverless services first (`infra`, `app`, `ws`, and `api`); the app table's `ByType` index and the Cognito `admin` group must be active.
- Use temporary AWS Identity Center credentials for the target account. Do not use a read-only profile or long-lived access keys for this write operation.
- The operator must control the invited email address. The command account-checks against `--expected-account-id`, and writes are disabled by default.
- The operator role needs narrowly scoped permissions: `ssm:GetParameter` for the environment Cognito pool ID; DynamoDB `DescribeTable`, `GetItem`, `Query`, `BatchGetItem`, `PutItem`, and `ConditionCheckItem` for the app table and its `ByType` index, and `PutItem` for the audit table; and Cognito `GetGroup`, `AdminGetUser`, `AdminCreateUser`, `AdminListGroupsForUser`, and `AdminAddUserToGroup` for that environment's user pool.

Replace `YOUR_12_DIGIT_DEV_ACCOUNT_ID` below with the dev account ID verified from `aws sts get-caller-identity`. First, run a dry run in dev and review the target account, table, user pool, email, and planned actions:

```bash
export AWS_PROFILE=your-dev-sso-profile
export AWS_SDK_LOAD_CONFIG=1
export AWS_REGION=us-east-2

aws sso login --profile "$AWS_PROFILE"

npm run provision:initial-admin -- \
  --stage dev \
  --region us-east-2 \
  --email admin@example.org \
  --expected-account-id YOUR_12_DIGIT_DEV_ACCOUNT_ID
```

If the dry run is correct, repeat with explicit write confirmation:

```bash
npm run provision:initial-admin -- \
  --stage dev \
  --region us-east-2 \
  --email admin@example.org \
  --expected-account-id YOUR_12_DIGIT_DEV_ACCOUNT_ID \
  --apply \
  --confirm-email admin@example.org
```

The command is limited to the first app admin. It refuses to proceed if a different organization admin already exists, if the account ID does not match, if the Cognito identity is bound to another subject, or if required table indexes/groups are missing. Re-running for the same email is safe and can resume a partially completed Cognito invitation/group step. Additional administrators should be granted through the app by an existing admin.

For production, use the production SSO profile and account ID only after dev acceptance. Production writes additionally require an explicit confirmation string:

```bash
--confirm-production "prod:YOUR_12_DIGIT_PROD_ACCOUNT_ID:admin@example.org"
```

Keep the dev and production provisioning operations separate; never make initial-admin provisioning an automatic step in routine Terraform or Serverless deploys.

## Legacy Cognito Demo Users (Generator Only)

`scripts/create-cognito-users.sh` is retained for the original generator demo. It creates Cognito users/groups and sets passwords, but it does **not** create the app's DynamoDB `User` or `Grant` records. It is not the initial app-admin provisioning process described above.

## Operational Notes

- `scripts/sync-api-dns.sh` updates API custom-domain DNS aliases in the organization account after Serverless deploys.
- Deploy `serverless/infra` before the app services; Compose defines this dependency.
- Cognito verifies identity. The application authorizes requests from DynamoDB grants; Cognito groups are synchronized role claims, not the permission source of truth.
- Integration credentials are optional unless the corresponding integration is needed. See `docs/deployment.md` for SSM parameters and setup details.

## Default Deployment Values

The repository's current deployment defaults are:

- Project slug: `pk-go`
- Domain: `pechakuchaavl.org`
- AWS region: `us-east-2`

These values identify this deployment, not universal requirements. Configure the domain, AWS accounts, region, hosted-zone ID, and GitHub Actions variables for a different installation.
