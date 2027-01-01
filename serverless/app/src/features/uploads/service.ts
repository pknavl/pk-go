import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomUUID } from "node:crypto";

const PRESENTER_UPLOADS_BUCKET_NAME = process.env.PRESENTER_UPLOADS_BUCKET_NAME;
const AWS_REGION = process.env.AWS_REGION ?? "us-east-2";

export type PresenterUploadAssetKind = "headshot" | "presentation" | "receipt" | "poster";

export const organizerOnlyAssetKinds: PresenterUploadAssetKind[] = ["receipt", "poster"];

/**
 * Public assets are rendered on the marketing site / program pages and are
 * anonymously readable under the bucket's public/ prefix. Private assets
 * (receipts, presentation files) are stored under private/ and only served
 * through short-lived presigned GET URLs.
 */
const publicAssetKinds = new Set<PresenterUploadAssetKind>(["headshot", "poster"]);

export const PRIVATE_ASSET_SCHEME = "s3-private://";

export interface PresenterAssetUploadResult {
  assetKind: PresenterUploadAssetKind;
  assetKey: string;
  /**
   * The value to persist on records: a plain public URL for public assets,
   * or `s3-private://{key}` for private assets (resolved to a presigned GET
   * URL on demand).
   */
  assetUrl: string;
  uploadUrl: string;
  headers: Record<string, string>;
}

export interface PrivateAssetKeyParts {
  key: string;
  eventId: string;
  userId: string;
  assetKind: PresenterUploadAssetKind;
}

export interface UploadService {
  createPresenterAssetUpload(input: {
    eventId: string;
    userId: string;
    assetKind: PresenterUploadAssetKind;
    fileName: string;
    contentType: string;
  }): Promise<PresenterAssetUploadResult>;
  createProfilePhotoUpload(input: {
    userId: string;
    contentLength: number;
    original?: boolean;
  }): Promise<Pick<PresenterAssetUploadResult, "assetUrl" | "uploadUrl" | "headers">>;
  /** With a file name, the browser saves it under that name. */
  createPrivateDownloadUrl(key: string, fileName?: string): Promise<string>;
}

/** The photo editor exports a small JPEG; this leaves plenty of room. */
export const MAX_PROFILE_PHOTO_BYTES = 2 * 1024 * 1024;
/** The whole picture, kept for cropping again. */
export const MAX_ORIGINAL_PHOTO_BYTES = 8 * 1024 * 1024;

/** Keeps names apart even when two files called the same arrive in the same millisecond. */
const stamp = () => `${Date.now()}-${randomUUID().slice(0, 8)}`;

function sanitizeFileName(fileName: string): string {
  const trimmed = fileName.trim().toLowerCase();
  const normalized = trimmed.replace(/[^a-z0-9._-]+/g, "-").replace(/-+/g, "-");
  return normalized.length > 0 ? normalized : "upload";
}

function validateContentType(assetKind: PresenterUploadAssetKind, contentType: string): void {
  if (assetKind === "headshot" && !contentType.startsWith("image/")) {
    throw new Error("Headshot uploads must use an image content type");
  }

  if (assetKind === "presentation") {
    const allowed = new Set([
      "application/pdf",
      "application/vnd.ms-powerpoint",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "application/octet-stream"
    ]);

    if (!allowed.has(contentType)) {
      throw new Error("Presentation uploads must be a PDF, PowerPoint, or generic binary file");
    }
  }

  if (assetKind === "receipt") {
    if (!(contentType.startsWith("image/") || contentType === "application/pdf")) {
      throw new Error("Receipt uploads must be an image or PDF");
    }
  }

  if (assetKind === "poster" && !contentType.startsWith("image/")) {
    throw new Error("Site image uploads must use an image content type");
  }
}

export function isPublicAssetKind(assetKind: PresenterUploadAssetKind): boolean {
  return publicAssetKinds.has(assetKind);
}

export function isPrivateAssetValue(value: string | undefined): value is string {
  return typeof value === "string" && value.startsWith(PRIVATE_ASSET_SCHEME);
}

export function privateAssetKeyFromValue(value: string): string {
  return value.slice(PRIVATE_ASSET_SCHEME.length);
}

/**
 * Private keys look like:
 *   private/presenter-assets/{eventId}/{userId}/{assetKind}/{timestamp}-{fileName}
 * Parsing them lets the resolve endpoint authorize by owner and kind without
 * a database round-trip.
 */
export function parsePrivateAssetKey(key: string): PrivateAssetKeyParts | undefined {
  const segments = key.split("/");
  if (segments.length < 6 || segments[0] !== "private" || segments[1] !== "presenter-assets") {
    return undefined;
  }

  const assetKind = segments[4] as PresenterUploadAssetKind;
  if (assetKind !== "presentation" && assetKind !== "receipt") {
    return undefined;
  }

  return {
    key,
    eventId: segments[2]!,
    userId: segments[3]!,
    assetKind
  };
}

function publicUrlFor(bucketName: string, key: string): string {
  const encodedKey = key
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return `https://${bucketName}.s3.${AWS_REGION}.amazonaws.com/${encodedKey}`;
}

export function createUploadService(): UploadService {
  if (!PRESENTER_UPLOADS_BUCKET_NAME) {
    throw new Error("PRESENTER_UPLOADS_BUCKET_NAME is required");
  }

  // By default the SDK signs a checksum into presigned PUT URLs, computed before
  // the browser has supplied the file, so S3 would reject the upload.
  const client = new S3Client({
    region: AWS_REGION,
    requestChecksumCalculation: "WHEN_REQUIRED"
  });

  return {
    async createPresenterAssetUpload(input) {
      validateContentType(input.assetKind, input.contentType);

      const isPublic = isPublicAssetKind(input.assetKind);
      const visibility = isPublic ? "public" : "private";
      const fileName = sanitizeFileName(input.fileName);
      const assetKey = `${visibility}/presenter-assets/${input.eventId}/${input.userId}/${input.assetKind}/${stamp()}-${fileName}`;
      const uploadUrl = await getSignedUrl(
        client,
        new PutObjectCommand({
          Bucket: PRESENTER_UPLOADS_BUCKET_NAME,
          Key: assetKey,
          ContentType: input.contentType
        }),
        { expiresIn: 60 * 10 }
      );

      return {
        assetKind: input.assetKind,
        assetKey,
        assetUrl: isPublic
          ? publicUrlFor(PRESENTER_UPLOADS_BUCKET_NAME, assetKey)
          : `${PRIVATE_ASSET_SCHEME}${assetKey}`,
        uploadUrl,
        headers: {
          "content-type": input.contentType
        }
      };
    },

    async createProfilePhotoUpload({ userId, contentLength, original }) {
      const name = original ? `${stamp()}-original` : stamp();
      const assetKey = `public/profile-photos/${userId}/${name}.jpg`;
      const uploadUrl = await getSignedUrl(
        client,
        new PutObjectCommand({
          Bucket: PRESENTER_UPLOADS_BUCKET_NAME,
          Key: assetKey,
          ContentType: "image/jpeg",
          ContentLength: contentLength
        }),
        { expiresIn: 60 * 10 }
      );

      return {
        assetUrl: publicUrlFor(PRESENTER_UPLOADS_BUCKET_NAME, assetKey),
        uploadUrl,
        headers: { "content-type": "image/jpeg" }
      };
    },

    async createPrivateDownloadUrl(key, fileName) {
      return getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket: PRESENTER_UPLOADS_BUCKET_NAME,
          Key: key,
          ResponseContentDisposition: fileName
            ? `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`
            : undefined
        }),
        { expiresIn: 60 * 15 }
      );
    }
  };
}
