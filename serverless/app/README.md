# app service

HTTP API for browser clients.

## Responsibilities

- Cognito-authorized routes for app clients
- Serve the `/v1` app API and the `/public` program API
- Tell connected WebSocket clients what changed, from the app table's stream ([live updates](../../docs/realtime.md))

## Structure

- `src/features`: reusable business logic and adapters
- `src/handlers`: handler logic
- `handlers`: thin export wrappers for Serverless
- `tests`: unit/component tests
