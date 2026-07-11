import type { APIGatewayProxyEvent } from "aws-lambda";
import { handleSlackInteractivity } from "../components/slack-service";

const SLACK_SIGNING_SECRET = process.env.SLACK_SIGNING_SECRET ?? "";

export async function slackInteractivityHandler(event: APIGatewayProxyEvent) {
  return handleSlackInteractivity({
    signingSecret: SLACK_SIGNING_SECRET,
    signature: event.headers["X-Slack-Signature"] ?? event.headers["x-slack-signature"],
    timestamp:
      event.headers["X-Slack-Request-Timestamp"] ?? event.headers["x-slack-request-timestamp"],
    rawBody: event.body ?? ""
  });
}
