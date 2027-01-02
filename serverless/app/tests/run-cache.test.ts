import { describe, expect, it, vi } from "vitest";
import type { AppRepository } from "../src/features/data/repository";
import { cachedForRun } from "../src/features/data/run-cache";

describe("reads kept for one run of a job", () => {
  it("asks once, and again after the run changes something", async () => {
    const listEvents = vi.fn(async () => []);
    const repository = cachedForRun({
      listEvents,
      saveEvent: async () => {}
    } as unknown as AppRepository);

    await repository.listEvents();
    await repository.listEvents();
    expect(listEvents).toHaveBeenCalledTimes(1);

    await repository.saveEvent({} as never);
    await repository.listEvents();
    expect(listEvents).toHaveBeenCalledTimes(2);
  });
});
