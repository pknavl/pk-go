import clsx from "clsx";
import type { PublicEventSummary } from "../lib/api";

/**
 * A night's poster, shown whole whatever its shape. A night without one gets a card
 * made from its number.
 */
export function Poster({ event, className }: { event: PublicEventSummary; className?: string }) {
  const src = event.posterPortraitUrl ?? event.posterImageUrl;
  const frame = clsx(
    "w-full overflow-hidden rounded-xl bg-zinc-900 outline -outline-offset-1 outline-black/10 dark:outline-white/10",
    className
  );

  return src ? (
    <div className={frame}>
      <img
        src={src}
        alt={`${event.name} poster`}
        loading="lazy"
        className="size-full object-contain"
      />
    </div>
  ) : (
    <div className={clsx(frame, "flex items-center justify-center text-yellow-400")}>
      <span aria-hidden="true" className="text-6xl font-black tracking-tighter">
        {event.volumeNumber ?? "PK"}
      </span>
    </div>
  );
}
