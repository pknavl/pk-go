/** The smaller copies made of an uploaded poster, by their longest side in pixels. */
/** The longest side kept of a profile photo as uploaded, to crop again or look at. */
export const ORIGINAL_SIDE = 3000;

export const posterSizes = { thumbnail: 640, web: 1600 };

/**
 * A JPEG copy no larger than `maxSide` on either side, or undefined where the browser cannot
 * read the picture, in which case the original has to do.
 */
export async function resizeImage(
  file: File,
  maxSide: number,
  suffix: string
): Promise<File | undefined> {
  try {
    const image = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const context = canvas.getContext("2d")!;
    // JPEG has no transparency, which would otherwise come out black.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.85)
    );
    return blob
      ? new File([blob], `${file.name.replace(/\.[^.]*$/, "")}-${suffix}.jpg`, {
          type: "image/jpeg"
        })
      : undefined;
  } catch {
    return undefined;
  }
}
