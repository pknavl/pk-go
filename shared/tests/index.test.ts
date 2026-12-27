import { describe, expect, it } from "vitest";
import type { WsOutboundMessage } from "../src/index";

describe("shared contracts", () => {
  it("supports the WebSocket message shape", () => {
    const sample: WsOutboundMessage = { type: "task.updated", payload: { taskId: "task-1" } };

    expect(sample.type).toBe("task.updated");
  });
});
