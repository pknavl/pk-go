import clsx from "clsx";
import { LETTERS } from "../lib/logo";

/** The application logo, on a square of the accent color. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg
      role="img"
      aria-label="PK GO logo"
      viewBox="0 0 512 512"
      className={clsx("size-9 shrink-0", className)}
    >
      <rect width="512" height="512" rx="112" className="fill-accent" />
      <path d={LETTERS} className="fill-white dark:fill-zinc-950" fillRule="evenodd" />
    </svg>
  );
}
