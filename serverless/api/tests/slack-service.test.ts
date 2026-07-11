import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { handleSlackEvents, handleSlackInteractivity } from "../src/components/slack-service";

function signature(secret: string, timestamp: string, body: string): string {
  const base = `v0:${timestamp}:${body}`;
  return `v0=${createHmac("sha256", secret).update(base).digest("hex")}`;
}

describe("slack service", () => {
  it("responds to Slack url verification", () => {
    const secret = "test-secret";
    const body = JSON.stringify({ type: "url_verification", challenge: "challenge-token" });
    const timestamp = `${Math.floor(Date.now() / 1000)}`;
    const result = handleSlackEvents({
      signingSecret: secret,
      signature: signature(secret, timestamp, body),
      timestamp,
      rawBody: body
    });

    expect(result.statusCode).toBe(200);
    expect(result.body).toContain("challenge-token");
  });

  it("acknowledges signed interactivity payloads", () => {
    const secret = "test-secret";
    const body = "payload=%7B%22type%22%3A%22block_actions%22%7D";
    const timestamp = `${Math.floor(Date.now() / 1000)}`;
    const result = handleSlackInteractivity({
      signingSecret: secret,
      signature: signature(secret, timestamp, body),
      timestamp,
      rawBody: body
    });

    expect(result.statusCode).toBe(200);
    expect(result.body).toContain("received");
  });
});
