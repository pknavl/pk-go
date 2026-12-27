# app service

HTTP API for browser clients.

## Responsibilities

- Cognito-authorized routes for app clients
- Serve the `/v1` app API and the `/public` program API
- Broadcast messages to connected WebSocket clients

## Structure

- `src/features`: reusable business logic and adapters
- `src/handlers`: handler logic
- `handlers`: thin export wrappers for Serverless
- `tests`: unit/component tests
