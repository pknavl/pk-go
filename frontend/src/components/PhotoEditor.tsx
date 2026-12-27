import { faRotateLeft, faRotateRight } from "@fortawesome/free-solid-svg-icons";
import { PointerEvent, useRef, useState } from "react";
import { Crop, clampCrop, drawCrop, initialCrop } from "../lib/crop";
import { Button } from "./catalyst/button";
import { Dialog, DialogActions, DialogBody, DialogTitle } from "./catalyst/dialog";
import { Icon } from "./ui";

const FRAME = 512;
const STEP = 0.02;

/** Crops, zooms and turns a picture into a square JPEG. */
export function PhotoEditor({
  image,
  busy,
  onCancel,
  onSave
}: {
  image: ImageBitmap;
  busy: boolean;
  onCancel: () => void;
  onSave: (photo: Blob) => void;
}) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [crop, setCrop] = useState<Crop>(initialCrop);

  const change = (next: (current: Crop) => Partial<Crop>) =>
    setCrop((current) => clampCrop({ ...current, ...next(current) }, image));
  const move = (x: number, y: number) =>
    change((current) => ({ x: current.x + x, y: current.y + y }));
  const turn = (by: number) => change((current) => ({ turns: (current.turns + by + 4) % 4 }));

  // A new callback on each render, so React calls it again and the picture is redrawn.
  const paint = (element: HTMLCanvasElement | null) => {
    canvas.current = element;
    const context = element?.getContext("2d");
    if (context) {
      drawCrop(context, image, crop, FRAME);
    }
  };

  function onPointerMove(event: PointerEvent<HTMLCanvasElement>) {
    if (!drag.current) {
      return;
    }

    const width = event.currentTarget.clientWidth || FRAME;
    move((event.clientX - drag.current.x) / width, (event.clientY - drag.current.y) / width);
    drag.current = { x: event.clientX, y: event.clientY };
  }

  const stop = () => {
    drag.current = null;
  };

  return (
    <Dialog open onClose={onCancel} size="sm">
      <DialogTitle>Edit photo</DialogTitle>
      <DialogBody className="space-y-4">
        <div className="relative mx-auto aspect-square w-full max-w-72 overflow-hidden rounded-lg">
          <canvas
            ref={paint}
            width={FRAME}
            height={FRAME}
            tabIndex={0}
            aria-label="Photo crop. Drag or use the arrow keys to reposition."
            className="size-full cursor-move touch-none"
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture?.(event.pointerId);
              drag.current = { x: event.clientX, y: event.clientY };
            }}
            onPointerMove={onPointerMove}
            onPointerUp={stop}
            onPointerCancel={stop}
            onKeyDown={(event) => {
              const moves: Record<string, [number, number]> = {
                ArrowLeft: [-STEP, 0],
                ArrowRight: [STEP, 0],
                ArrowUp: [0, -STEP],
                ArrowDown: [0, STEP]
              };
              const by = moves[event.key];
              if (by) {
                event.preventDefault();
                move(...by);
              }
            }}
          />
          {/* Shows what the round avatar will keep. */}
          <div className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_999px_rgb(0_0_0/0.45)]" />
        </div>
        <label className="flex items-center gap-3 text-sm">
          Zoom
          <input
            type="range"
            min={1}
            max={4}
            step={0.01}
            value={crop.zoom}
            onChange={(event) => {
              const zoom = Number(event.target.value);
              change(() => ({ zoom }));
            }}
            className="flex-1 accent-accent"
          />
        </label>
        <div className="flex flex-wrap justify-center gap-2">
          <Button outline onClick={() => turn(-1)}>
            <Icon icon={faRotateLeft} />
            Rotate left
          </Button>
          <Button outline onClick={() => turn(1)}>
            <Icon icon={faRotateRight} />
            Rotate right
          </Button>
          <Button plain onClick={() => setCrop(initialCrop)}>
            Reset
          </Button>
        </div>
      </DialogBody>
      <DialogActions>
        <Button plain onClick={onCancel}>
          Cancel
        </Button>
        <Button
          disabled={busy}
          onClick={() => canvas.current?.toBlob((blob) => blob && onSave(blob), "image/jpeg", 0.9)}
        >
          Save photo
        </Button>
      </DialogActions>
    </Dialog>
  );
}
