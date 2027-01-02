import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useResource } from "../src/hooks/useResource";
import { connectLive, onLiveChange, type LiveChange } from "../src/lib/live";

class FakeSocket {
  static OPEN = 1;
  static made: FakeSocket[] = [];
  readyState = 1;
  sent: string[] = [];
  onopen?: () => void;
  onclose?: () => void;
  onmessage?: (event: { data: string }) => void;
  constructor(readonly url: string) {
    FakeSocket.made.push(this);
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {}
  say(message: object) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
}

const latest = () => FakeSocket.made[FakeSocket.made.length - 1]!;
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe("the live connection", () => {
  let stop: () => void;
  let heard: LiveChange[];
  let unsubscribe: () => void;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.stubGlobal("WebSocket", FakeSocket);
    FakeSocket.made = [];
    heard = [];
    unsubscribe = onLiveChange((change) => heard.push(change));
    stop = connectLive("wss://example.org", async () => "token");
    await wait(0);
    latest().onopen?.();
  });

  afterEach(() => {
    stop();
    unsubscribe();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("tells of a burst once", async () => {
    latest().say({ type: "changed", kinds: ["tasks"] });
    latest().say({ type: "changed", kinds: ["events"] });
    await wait(1000);

    expect(heard).toEqual([{ kinds: new Set(["tasks", "events"]) }]);
  });

  it("pings, stays while answered, and reconnects when not", async () => {
    await wait(5 * 60 * 1000);
    expect(latest().sent).toEqual(['{"action":"ping"}']);
    latest().say({ type: "pong" });
    await wait(15_000);
    expect(FakeSocket.made).toHaveLength(1);

    await wait(5 * 60 * 1000);
    await wait(15_000);
    expect(FakeSocket.made).toHaveLength(2);
  });

  it("asks for everything again after reconnecting", async () => {
    latest().onclose?.();
    await wait(2000);
    latest().onopen?.();
    await wait(1000);

    expect(heard).toEqual([{ kinds: undefined }]);
  });

  it("fetches a watched resource again, keeping it if that fails", async () => {
    const load = vi.fn(async () => "first");
    const { result } = renderHook(() => useResource(load, "", { live: ["tasks"] }));
    await wait(0);

    load.mockResolvedValue("second");
    latest().say({ type: "changed", kinds: ["venues"] });
    await wait(1000);
    expect(load).toHaveBeenCalledTimes(1);

    latest().say({ type: "changed", kinds: ["tasks"] });
    await wait(1000);
    expect(result.current.data).toBe("second");

    load.mockRejectedValue(new Error("offline"));
    latest().say({ type: "changed", kinds: ["tasks"] });
    await wait(1000);
    vi.useRealTimers();
    await waitFor(() => expect(load).toHaveBeenCalledTimes(3));
    expect(result.current).toMatchObject({ data: "second", error: "" });
  });
});
