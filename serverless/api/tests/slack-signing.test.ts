import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifySlackRequest } from "../src/components/slack-signing";

function signature(secret: string, timestamp: string, body: string): string {
  const base = `v0:${timestamp}:${body}`;
  const digest = createHmac("sha256", secret).update(base).digest("hex");
  return `v0=${digest}`;
}

describe("slack signing", () => {
  it("accepts a valid signature", () => {
    const secret = "test-secret";
    const timestamp = "1715550000";
    const body = '{"type":"url_verification","challenge":"abc"}';

    expect(
      verifySlackRequest({
        signingSecret: secret,
        timestamp,
        signature: signature(secret, timestamp, body),
        rawBody: body,
        nowEpochSeconds: Number(timestamp)
      })
    ).toBe(true);
  });

  it("rejects an invalid signature", () => {
    expect(
      verifySlackRequest({
        signingSecret: "test-secret",
        timestamp: "1715550000",
        signature: "v0=invalid",
        rawBody: "{}",
        nowEpochSeconds: 1715550000
      })
    ).toBe(false);
  });
});
