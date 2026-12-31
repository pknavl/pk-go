import { describe, expect, it } from "vitest";
import { navEvents } from "../src/layout/navEvents";
import type { EventRecord } from "../src/lib/api";

const event = (volumeNumber: number, date: string, status = "planned") =>
  ({ eventId: `v${volumeNumber}`, name: "Night", volumeNumber, date, status }) as EventRecord;

describe("events in the navigation", () => {
  it("numbers the last one held 0 and those coming up from 1, soonest first", () => {
    const listed = navEvents(
      [
        event(44, "2027-05-20"),
        event(42, "2026-11-19"),
        event(41, "2026-08-20"),
        event(43, "2027-02-18"),
        event(45, "2027-08-19", "cancelled")
      ],
      "2026-12-30"
    );

    expect(listed.map((entry) => [entry.shortcut, entry.name])).toEqual([
      ["0", "Vol. 42"],
      ["1", "Vol. 43"],
      ["2", "Vol. 44"]
    ]);
  });

  it("counts today's as still coming", () => {
    expect(navEvents([event(43, "2027-02-18")], "2027-02-18")[0]?.shortcut).toBe("1");
  });
});
