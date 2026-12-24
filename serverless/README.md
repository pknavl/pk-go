# Serverless Application Services

This directory contains four Serverless Framework services coordinated by Compose. These stacks manage application DynamoDB tables, Lambda functions, and API Gateway resources; Terraform-managed account/environment infrastructure is documented separately in [`../infra/README.md`](../infra/README.md).

- `infra`: shared app resources (must deploy first)
- `app`: HTTP API for browser frontend
- `ws`: WebSocket API for browser push flow
- `api`: REST API for third-party clients

## Deployment Order

Deployment is coordinated by `serverless-compose.yml`:

1. `infra` first
2. `app`, `ws`, and `api` depend on `infra` and can deploy in parallel

## Local Commands

From repo root:

```bash
npm run compose:deploy:dev
npm run compose:deploy:prod
```

Deployment requires the target stage's Terraform infrastructure and SSM parameters to be in place first. Compose deploys the shared `infra` service before `app`, `ws`, and `api`. The app-data DynamoDB table has CloudFormation deletion protection enabled in `prod`; see `docs/deployment.md` before any production teardown or table migration.

## Testing Conventions

Each service uses:

- `src/` for implementation
- `tests/` for unit/component tests
- `tests/integration/` for optional integration tests
- `handlers/` for thin Lambda wrappers
