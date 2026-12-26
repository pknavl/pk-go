import { faUser } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import clsx from "clsx";
import { isWebUrl } from "../lib/format";
import { Avatar } from "./catalyst/avatar";

/** A profile photo, or a silhouette when there is none. */
export function UserAvatar({ src, className }: { src?: string; className?: string }) {
  if (isWebUrl(src)) {
    return <Avatar src={src} alt="" className={clsx("size-9 object-cover", className)} />;
  }

  return (
    <span
      data-slot="avatar"
      data-testid="avatar-placeholder"
      aria-hidden="true"
      className={clsx(
        "inline-grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-zinc-200 text-zinc-500 dark:bg-zinc-700 dark:text-zinc-300",
        className
      )}
    >
      <FontAwesomeIcon icon={faUser} />
    </span>
  );
}
