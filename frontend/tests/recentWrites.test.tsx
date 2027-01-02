import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { recentWritesHeader, rememberWrites } from "../src/lib/recentWrites";

const wrote = (names?: string) =>
  new Response(null, { headers: names ? { "x-recent-writes": names } : {} });

describe("names of records just written", () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => vi.useRealTimers());

  it("are sent back with later requests, for a couple of minutes", () => {
    vi.useFakeTimers();
    expect(recentWritesHeader()).toEqual({});

    rememberWrites(wrote("A|1,B|2"));
    rememberWrites(wrote());
    rememberWrites(wrote("A|1"));
    expect(recentWritesHeader()).toEqual({ "x-recent-writes": "B|2,A|1" });

    vi.advanceTimersByTime(2 * 60 * 1000 + 1);
    expect(recentWritesHeader()).toEqual({});
  });

  it("keep the newest when there are too many", () => {
    rememberWrites(wrote(Array.from({ length: 80 }, (_, n) => `K|${n}`).join()));
    const names = recentWritesHeader()["x-recent-writes"]!.split(",");
    expect(names).toHaveLength(60);
    expect(names.at(-1)).toBe("K|79");
  });
});
