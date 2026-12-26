import { describe, expect, it, vi } from "vitest";
import { assertPrivateAssetAccess } from "../src/features/uploads/access";
import {
  PRIVATE_ASSET_SCHEME,
  isPrivateAssetValue,
  isPublicAssetKind,
  parsePrivateAssetKey,
  privateAssetKeyFromValue
} from "../src/features/uploads/service";
import type { AppRequestContext, Grant, User } from "../src/features/domain/types";

function makeContext(input: { userId: string; organizer?: boolean }): AppRequestContext {
  const actor: User = {
    userId: input.userId,
    displayName: "User",
    status: "active",
    createdAt: "2026-01-01T00:00:00.000Z",
    createdBy: "system",
    updatedAt: "2026-01-01T00:00:00.000Z"
  };
  const grants: Grant[] = input.organizer
    ? [
        {
          grantId: "org:organizer",
          userId: input.userId,
          kind: "org",
          role: "organizer",
          grantedAt: "2026-01-01T00:00:00.000Z",
          grantedBy: "system"
        }
      ]
    : [
        {
          grantId: "event:event-1:presenter",
          userId: input.userId,
          kind: "event",
          role: "presenter",
          eventId: "event-1",
          grantedAt: "2026-01-01T00:00:00.000Z",
          grantedBy: "system"
        }
      ];

  return {
    actor,
    grants,
    cognitoGroups: []
  };
}

const receiptKey = "private/presenter-assets/event-1/user-org/receipt/123-receipt.pdf";
const presentationKey =
  "private/presenter-assets/event-1/user-presenter/presentation/123-deck.pptx";

describe("upload asset visibility", () => {
  it("classifies marketing assets as public and files as private", () => {
    expect(isPublicAssetKind("headshot")).toBe(true);
    expect(isPublicAssetKind("poster")).toBe(true);
    expect(isPublicAssetKind("sponsorLogo")).toBe(true);
    expect(isPublicAssetKind("pageImage")).toBe(true);
    expect(isPublicAssetKind("presentation")).toBe(false);
    expect(isPublicAssetKind("receipt")).toBe(false);
  });

  it("round-trips private asset values", () => {
    const value = `${PRIVATE_ASSET_SCHEME}${receiptKey}`;
    expect(isPrivateAssetValue(value)).toBe(true);
    expect(isPrivateAssetValue("https://example.org/receipt.pdf")).toBe(false);
    expect(privateAssetKeyFromValue(value)).toBe(receiptKey);
  });

  it("parses private keys into owner and kind", () => {
    expect(parsePrivateAssetKey(presentationKey)).toEqual({
      key: presentationKey,
      eventId: "event-1",
      userId: "user-presenter",
      assetKind: "presentation"
    });
    expect(parsePrivateAssetKey("public/presenter-assets/e/u/headshot/1-x.png")).toBeUndefined();
    expect(parsePrivateAssetKey("private/other/e/u/receipt/1-x.pdf")).toBeUndefined();
    expect(
      parsePrivateAssetKey("private/presenter-assets/e/u/headshot/1-x.png")
    ).toBeUndefined();
  });

  it("restricts receipts to organizers", () => {
    const parts = parsePrivateAssetKey(receiptKey)!;
    expect(() =>
      assertPrivateAssetAccess(makeContext({ userId: "user-org", organizer: true }), parts)
    ).not.toThrow();
    expect(() =>
      assertPrivateAssetAccess(makeContext({ userId: "user-org" }), parts)
    ).toThrowError(/organizer/i);
  });

  it("lets presenters access only their own presentation files", () => {
    const parts = parsePrivateAssetKey(presentationKey)!;
    expect(() =>
      assertPrivateAssetAccess(makeContext({ userId: "user-presenter" }), parts)
    ).not.toThrow();
    expect(() =>
      assertPrivateAssetAccess(makeContext({ userId: "user-other" }), parts)
    ).toThrowError(/organizer/i);
    expect(() =>
      assertPrivateAssetAccess(makeContext({ userId: "user-admin", organizer: true }), parts)
    ).not.toThrow();
  });
});

describe("presigned uploads", () => {
  it("does not sign a checksum the browser cannot satisfy", async () => {
    vi.stubEnv("PRESENTER_UPLOADS_BUCKET_NAME", "test-bucket");
    vi.stubEnv("AWS_ACCESS_KEY_ID", "test");
    vi.stubEnv("AWS_SECRET_ACCESS_KEY", "test");
    vi.resetModules();
    const { createUploadService } = await import("../src/features/uploads/service");

    const upload = await createUploadService().createPresenterAssetUpload({
      eventId: "event-1",
      userId: "user-1",
      assetKind: "headshot",
      fileName: "me.png",
      contentType: "image/png"
    });

    expect(upload.uploadUrl).toContain("X-Amz-Signature");
    expect(upload.uploadUrl).not.toContain("checksum");
    vi.unstubAllEnvs();
  });
});
