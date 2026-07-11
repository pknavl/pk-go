import type { APIGatewayProxyEvent } from "aws-lambda";
import { handleSlackEvents } from "../components/slack-service";

const SLACK_SIGNING_SECRET = process.env.SLACK_SIGNING_SECRET ?? "";

export async function slackEventsHandler(event: APIGatewayProxyEvent) {
  return handleSlackEvents({
    signingSecret: SLACK_SIGNING_SECRET,
    signature: event.headers["X-Slack-Signature"] ?? event.headers["x-slack-signature"],
    timestamp:
      event.headers["X-Slack-Request-Timestamp"] ?? event.headers["x-slack-request-timestamp"],
    rawBody: event.body ?? ""
  });
}
