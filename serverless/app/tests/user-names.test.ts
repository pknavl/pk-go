import { describe, expect, it } from "vitest";
import type { AppRepository } from "../src/features/data/repository";
import { availableDisplayName, claimDisplayName } from "../src/features/domain/user-names";

const repository = {
  listUsers: async () => [
    { userId: "user-1", displayName: "Alex Smith" },
    { userId: "user-2", displayName: "alex smith 2" }
  ]
} as unknown as AppRepository;

describe("display names", () => {
  it("rejects a chosen name used by someone else, ignoring case and spacing", async () => {
    await expect(claimDisplayName(repository, "  ALEX   smith ")).rejects.toMatchObject({
      code: "DISPLAY_NAME_TAKEN"
    });
  });

  it("lets a user keep or restyle their own name", async () => {
    await expect(claimDisplayName(repository, "ALEX SMITH", "user-1")).resolves.toBe("ALEX SMITH");
  });

  it("numbers a generated default until it is unused", async () => {
    await expect(availableDisplayName(repository, "Alex Smith")).resolves.toBe("Alex Smith 3");
  });
});
