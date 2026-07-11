import { verifySlackRequest } from "./slack-signing";

export interface SlackAckResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

function json(statusCode: number, body: unknown): SlackAckResponse {
  return {
    statusCode,
    headers: {
      "content-type": "application/json"
    },
    body: JSON.stringify(body)
  };
}

function text(statusCode: number, body: string): SlackAckResponse {
  return {
    statusCode,
    headers: {
      "content-type": "text/plain"
    },
    body
  };
}

export function handleSlackEvents(input: {
  signingSecret: string;
  signature?: string;
  timestamp?: string;
  rawBody: string;
}): SlackAckResponse {
  if (!input.signature || !input.timestamp) {
    return text(401, "Missing Slack signature headers");
  }

  if (
    !verifySlackRequest({
      signingSecret: input.signingSecret,
      signature: input.signature,
      timestamp: input.timestamp,
      rawBody: input.rawBody
    })
  ) {
    return text(401, "Invalid Slack signature");
  }

  const payload = JSON.parse(input.rawBody) as Record<string, unknown>;
  if (payload.type === "url_verification" && typeof payload.challenge === "string") {
    return json(200, { challenge: payload.challenge });
  }

  return json(200, { ok: true, received: true });
}

export function handleSlackInteractivity(input: {
  signingSecret: string;
  signature?: string;
  timestamp?: string;
  rawBody: string;
}): SlackAckResponse {
  if (!input.signature || !input.timestamp) {
    return text(401, "Missing Slack signature headers");
  }

  if (
    !verifySlackRequest({
      signingSecret: input.signingSecret,
      signature: input.signature,
      timestamp: input.timestamp,
      rawBody: input.rawBody
    })
  ) {
    return text(401, "Invalid Slack signature");
  }

  return json(200, { ok: true, received: true });
}
