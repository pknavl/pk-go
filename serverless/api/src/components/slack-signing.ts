import { createHmac, timingSafeEqual } from "node:crypto";

function toBuffer(value: string): Buffer {
  return Buffer.from(value, "utf8");
}

export function verifySlackRequest(input: {
  signingSecret: string;
  timestamp: string;
  signature: string;
  rawBody: string;
  nowEpochSeconds?: number;
}): boolean {
  const nowEpochSeconds = input.nowEpochSeconds ?? Math.floor(Date.now() / 1000);
  const requestEpoch = Number(input.timestamp);

  if (!Number.isFinite(requestEpoch)) {
    return false;
  }

  if (Math.abs(nowEpochSeconds - requestEpoch) > 60 * 5) {
    return false;
  }

  const baseString = `v0:${input.timestamp}:${input.rawBody}`;
  const digest = createHmac("sha256", input.signingSecret).update(baseString).digest("hex");
  const expected = `v0=${digest}`;

  const actualBuffer = toBuffer(input.signature);
  const expectedBuffer = toBuffer(expected);

  if (actualBuffer.length !== expectedBuffer.length) {
    return false;
  }

  return timingSafeEqual(actualBuffer, expectedBuffer);
}
