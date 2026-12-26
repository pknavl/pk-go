import { faImage } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import clsx from "clsx";

/** Stands in for the application logo. Replace the contents when artwork is available. */
export function Logo({ className }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label="Logo placeholder"
      className={clsx(
        "inline-grid size-9 shrink-0 place-items-center rounded-lg border-2 border-dashed border-zinc-400 text-zinc-400",
        className
      )}
    >
      <FontAwesomeIcon icon={faImage} />
    </span>
  );
}
