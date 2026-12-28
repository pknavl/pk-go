import { faUser } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import clsx from "clsx";
import { useState } from "react";
import { useGravatar } from "../hooks/useGravatar";
import { isWebUrl } from "../lib/format";
import { Avatar } from "./catalyst/avatar";

/** A profile photo, their Gravatar if allowed and found, or else a silhouette. */
export function UserAvatar({
  src,
  gravatar,
  className
}: {
  src?: string;
  /** The address to look up when there is no photo. */
  gravatar?: string;
  className?: string;
}) {
  const fallback = useGravatar(isWebUrl(src) ? undefined : gravatar);
  const url = isWebUrl(src) ? src : fallback;
  const [failed, setFailed] = useState<string>();

  if (url && url !== failed) {
    return (
      <Avatar
        src={url}
        alt=""
        className={clsx("size-9 object-cover", className)}
        onErrorCapture={() => setFailed(url)}
      />
    );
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

/** The address to use for Gravatar, unless they have removed their photo. */
export const gravatarFor = (user: { email?: string; photoRemoved?: boolean }) =>
  user.photoRemoved ? undefined : user.email;
