/* Fresh data is held back while something is being dragged, so that rows do not move under it. */
const waiting: (() => void)[] = [];
let dragging = false;

function end() {
  dragging = false;
  waiting.splice(0).forEach((resume) => resume());
}

if (typeof document !== "undefined") {
  document.addEventListener("dragstart", () => (dragging = true), true);
  document.addEventListener("dragend", end, true);
  document.addEventListener("drop", () => setTimeout(end), true);
  // Nothing else reports the end of a drag whose element has gone.
  document.addEventListener("pointerdown", end, true);
}

export function whenNotDragging(): Promise<void> {
  return dragging ? new Promise((resolve) => waiting.push(resolve)) : Promise.resolve();
}
