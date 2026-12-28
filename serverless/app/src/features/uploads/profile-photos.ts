import {
  CopyObjectCommand,
  DeleteObjectCommand,
  ListObjectVersionsCommand,
  S3Client
} from "@aws-sdk/client-s3";

export interface ProfilePhotoStore {
  /** The storage key, only if the address is a photo this user uploaded. */
  keyFor(url: string, userId: string): string | undefined;
  /** The storage key, only if the address is a poster uploaded for this event. */
  posterKeyFor(url: string, eventId: string): string | undefined;
  /** Gives an event its own copy, and returns that copy's address. */
  copyToHeadshot(key: string, userId: string, eventId: string): Promise<string>;
  erase(key: string): Promise<void>;
}

export function createProfilePhotoStore(
  bucket = process.env.PRESENTER_UPLOADS_BUCKET_NAME,
  region = process.env.AWS_REGION ?? "us-east-2"
): ProfilePhotoStore {
  const client = new S3Client({ region });
  const origin = `https://${bucket}.s3.${region}.amazonaws.com/`;

  return {
    keyFor(url, userId) {
      // Anyone can save any address as their photo, so only their own folder counts.
      const folder = `public/profile-photos/${userId}/`;
      const name = url.startsWith(origin + folder) ? url.slice(origin.length + folder.length) : "";
      return /^[\w.-]+$/.test(name) ? folder + name : undefined;
    },

    posterKeyFor(url, eventId) {
      const folder = `public/presenter-assets/${eventId}/`;
      const path = url.startsWith(origin + folder) ? url.slice(origin.length + folder.length) : "";
      return /^[\w.-]+\/poster\/[\w.-]+$/.test(path) ? folder + path : undefined;
    },

    async copyToHeadshot(key, userId, eventId) {
      const copy = `public/presenter-assets/${eventId}/${userId}/headshot/${key.split("/").pop()}`;
      await client.send(
        new CopyObjectCommand({ Bucket: bucket, Key: copy, CopySource: `${bucket}/${key}` })
      );
      return origin + copy;
    },

    // The bucket is versioned: a plain delete would keep the picture as an old version.
    async erase(key) {
      const listed = await client.send(
        new ListObjectVersionsCommand({ Bucket: bucket, Prefix: key })
      );
      const versions = [...(listed.Versions ?? []), ...(listed.DeleteMarkers ?? [])];
      for (const version of versions.filter((entry) => entry.Key === key)) {
        await client.send(
          new DeleteObjectCommand({ Bucket: bucket, Key: key, VersionId: version.VersionId })
        );
      }
    }
  };
}
