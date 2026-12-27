import { S3Client } from "@aws-sdk/client-s3";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createProfilePhotoStore } from "../src/features/uploads/profile-photos";

const store = createProfilePhotoStore("uploads", "us-east-2");
const base = "https://uploads.s3.us-east-2.amazonaws.com/public/profile-photos";

describe("profile photo storage", () => {
  afterEach(() => vi.restoreAllMocks());

  it("only claims files in the user's own folder", () => {
    expect(store.keyFor(`${base}/user-1/1.jpg`, "user-1")).toBe(
      "public/profile-photos/user-1/1.jpg"
    );
    expect(store.keyFor(`${base}/user-2/1.jpg`, "user-1")).toBeUndefined();
    expect(store.keyFor(`${base}/user-1/../user-2/1.jpg`, "user-1")).toBeUndefined();
    expect(store.keyFor("https://example.org/1.jpg", "user-1")).toBeUndefined();
  });

  it("erases every version of exactly that file", async () => {
    const send = vi.spyOn(S3Client.prototype, "send").mockImplementation(async (command) =>
      "Prefix" in command.input
        ? {
            Versions: [
              { Key: "a.jpg", VersionId: "1" },
              { Key: "a.jpg.bak", VersionId: "9" }
            ],
            DeleteMarkers: [{ Key: "a.jpg", VersionId: "2" }]
          }
        : {}
    );

    await store.erase("a.jpg");

    expect(send.mock.calls.slice(1).map(([command]) => command.input)).toEqual([
      { Bucket: "uploads", Key: "a.jpg", VersionId: "1" },
      { Bucket: "uploads", Key: "a.jpg", VersionId: "2" }
    ]);
  });
});
