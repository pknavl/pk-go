import { createPresenterAssetUpload, createProfilePhotoUpload } from "./api";

export async function uploadPresenterAsset(input: {
  baseUrl: string;
  token: string;
  eventId: string;
  assetKind: "headshot" | "presentation" | "receipt" | "poster";
  file: File;
}) {
  const upload = await createPresenterAssetUpload({
    baseUrl: input.baseUrl,
    token: input.token,
    eventId: input.eventId,
    body: {
      assetKind: input.assetKind,
      fileName: input.file.name,
      contentType: input.file.type || "application/octet-stream"
    }
  });

  const response = await fetch(upload.uploadUrl, {
    method: "PUT",
    headers: upload.headers,
    body: input.file
  });

  if (!response.ok) {
    throw new Error(`Upload failed (${response.status})`);
  }

  return upload;
}

export async function uploadProfilePhoto(input: {
  baseUrl: string;
  token: string;
  photo: Blob;
  original?: boolean;
}) {
  const upload = await createProfilePhotoUpload({
    baseUrl: input.baseUrl,
    token: input.token,
    contentLength: input.photo.size,
    original: input.original
  });
  const response = await fetch(upload.uploadUrl, {
    method: "PUT",
    headers: upload.headers,
    body: input.photo
  });

  if (!response.ok) {
    throw new Error(`Upload failed (${response.status})`);
  }

  return upload.assetUrl;
}
