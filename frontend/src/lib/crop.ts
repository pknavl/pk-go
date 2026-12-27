/** How a square crop sits on a picture. */
export interface Crop {
  /** 1 fits the shorter side to the frame. */
  zoom: number;
  /** Clockwise quarter turns. */
  turns: number;
  /** How far the picture's center is from the frame's, as a fraction of the frame. */
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export const initialCrop: Crop = { zoom: 1, turns: 0, x: 0, y: 0 };

/** Keeps the picture covering the whole frame. */
export function clampCrop(crop: Crop, size: Size): Crop {
  const sideways = crop.turns % 2 !== 0;
  const width = sideways ? size.height : size.width;
  const height = sideways ? size.width : size.height;
  const short = Math.min(width, height);
  const limit = (side: number, offset: number) => {
    const max = ((side / short) * crop.zoom - 1) / 2;
    return Math.min(max, Math.max(-max, offset));
  };

  return { ...crop, x: limit(width, crop.x), y: limit(height, crop.y) };
}

export function drawCrop(
  context: CanvasRenderingContext2D,
  image: CanvasImageSource & Size,
  crop: Crop,
  frame: number
) {
  const scale = (frame / Math.min(image.width, image.height)) * crop.zoom;
  context.save();
  context.fillStyle = "#fff";
  context.fillRect(0, 0, frame, frame);
  context.translate(frame * (0.5 + crop.x), frame * (0.5 + crop.y));
  context.rotate((crop.turns * Math.PI) / 2);
  context.scale(scale, scale);
  context.drawImage(image, -image.width / 2, -image.height / 2);
  context.restore();
}
