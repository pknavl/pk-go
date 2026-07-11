# Frontend

Vite + React + TypeScript application deployed to S3 + CloudFront.

## What It Demonstrates

- Cognito sign-in
- Role-aware UI using Cognito groups aligned to app roles
- HTTP call to `app-api`
- WebSocket subscription to `app-ws`
- DynamoDB-backed hello message flow via backend

## Environment Variables

Required for build/runtime:

- `VITE_APP_API_URL`
- `VITE_APP_WS_URL`
- `VITE_COGNITO_USER_POOL_ID`
- `VITE_COGNITO_APP_CLIENT_ID`
- `VITE_AWS_REGION`

## Commands

```bash
npm run dev --workspace @pkgo/frontend
npm run lint --workspace @pkgo/frontend
npm run typecheck --workspace @pkgo/frontend
npm run test --workspace @pkgo/frontend
npm run build --workspace @pkgo/frontend
```
