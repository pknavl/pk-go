import { marshall } from "@aws-sdk/util-dynamodb";
import { describe, expect, it, vi } from "vitest";

const signalChanges = vi.hoisted(() => vi.fn());
vi.mock("../src/features/realtime/signals", () => ({ signalChanges }));
vi.mock("../src/features/realtime/connections", () => ({ createConnections: () => ({}) }));
vi.mock("../src/features/data/repository", () => ({ appRepository: {} }));

const { signalChangesHandler } = await import("../src/handlers/signal-changes");

const image = { PK: "EVENT#e", SK: "META", entityType: "Event", data: { eventId: "e" } };
const event = { Records: [{ dynamodb: { NewImage: marshall(image) } }] } as never;

describe("the stream handler", () => {
  it("reads the records as stored", async () => {
    await signalChangesHandler(event);

    expect(signalChanges.mock.calls[0]![2]).toEqual([{ before: undefined, after: image }]);
  });

  it("never fails, so that the stream is not retried or held up", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    signalChanges.mockRejectedValue(new Error("down"));

    await expect(signalChangesHandler(event)).resolves.toBeUndefined();
  });
});
