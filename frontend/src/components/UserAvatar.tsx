import { faUser } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import clsx from "clsx";
import { CSSProperties, useState } from "react";
import { useGravatar } from "../hooks/useGravatar";
import type { UserRecord } from "../lib/api";
import { accentFor, useScheme } from "../lib/appearance";
import { isWebUrl } from "../lib/format";
import { Avatar } from "./catalyst/avatar";

type Person = Pick<UserRecord, "userId" | "displayName" | "firstName" | "lastName" | "appearance">;

/** First and last initials, or the display name's until both names are known. */
function initialsOf({ firstName, lastName, displayName }: Person) {
  const names = firstName?.trim() && lastName?.trim() ? [firstName, lastName] : [displayName];
  return names.map((name) => [...name.trim()][0]?.toUpperCase() ?? "").join("");
}

/** A profile photo, their Gravatar if allowed and found, or else their initials. */
export function UserAvatar({
  person,
  src,
  gravatar,
  className
}: {
  /** Whose initials and color to show without a picture. */
  person?: Person;
  src?: string;
  /** The address to look up when there is no photo. */
  gravatar?: string;
  className?: string;
}) {
  const fallback = useGravatar(isWebUrl(src) ? undefined : gravatar);
  const url = isWebUrl(src) ? src : fallback;
  const [failed, setFailed] = useState<string>();
  const scheme = useScheme();
  const color: CSSProperties | undefined = person && {
    backgroundColor: accentFor(person)[scheme],
    color: scheme === "dark" ? "#09090b" : "#fff"
  };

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
        "inline-grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-zinc-200 text-sm font-semibold text-zinc-500 dark:bg-zinc-700 dark:text-zinc-300",
        className
      )}
      style={color}
    >
      {person ? initialsOf(person) : <FontAwesomeIcon icon={faUser} />}
    </span>
  );
}

/** The address to use for Gravatar, unless they have removed their photo. */
export const gravatarFor = (user: { email?: string; photoRemoved?: boolean }) =>
  user.photoRemoved ? undefined : user.email;
