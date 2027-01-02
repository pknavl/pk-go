import { describe, expect, it } from "vitest";
import type { AppRepository } from "../src/features/data/repository";
import { foldName } from "../src/features/domain/records";
import { availableDisplayName, claimDisplayName } from "../src/features/domain/user-names";

const users = [
  { userId: "user-1", displayName: "Alex Smith" },
  { userId: "user-2", displayName: "alex smith 2" }
];
const repository = {
  findUserByDisplayName: async (name: string) =>
    users.find((user) => foldName(user.displayName) === foldName(name))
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
