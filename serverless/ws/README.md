# ws service

WebSocket API for browser push flow.

## Responsibilities

- Validate the Cognito token and the user's session on `$connect`
- Persist active connection ids in DynamoDB
- Remove connection ids on `$disconnect`
- Carry the `app` service's [live update](../../docs/realtime.md) signals via the management API, and answer keep-alive pings

## Structure

- `src/components`: core logic
- `src/handlers`: handler implementations
- `handlers`: thin export wrappers for Serverless
- `tests`: unit/component tests
