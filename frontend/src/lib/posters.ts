import type { PosterSlot } from "./api";

export const posterSlots: { slot: PosterSlot; title: string; note: string }[] = [
  { slot: "landscape", title: "Landscape poster", note: "Shown on the website" },
  { slot: "landscape_plain", title: "Landscape, no text", note: "Without the event details" },
  { slot: "portrait", title: "Portrait poster", note: "With the event details" },
  { slot: "portrait_plain", title: "Portrait, no text", note: "Without the event details" }
];

const PLAIN = /\b((no|without) ?(text|details)|textless|plain)\b/;

/** The standard version a file name describes, or undefined when it does not say. */
export function slotForFileName(fileName: string): PosterSlot | undefined {
  const words = fileName.toLowerCase().replace(/[^a-z]+/g, " ");
  const portrait = words.includes("portrait");
  if (portrait === words.includes("landscape")) {
    return undefined;
  }

  const orientation = portrait ? "portrait" : "landscape";
  return PLAIN.test(words) ? `${orientation}_plain` : orientation;
}

/** A slot for each file, where exactly one of them names it and it is free. */
export function assignSlots(
  fileNames: string[],
  taken: (PosterSlot | undefined)[]
): (PosterSlot | undefined)[] {
  const named = fileNames.map(slotForFileName);
  return named.map((slot) =>
    slot && !taken.includes(slot) && named.indexOf(slot) === named.lastIndexOf(slot)
      ? slot
      : undefined
  );
}
