import { useState } from "react";
import { gravatarFor } from "../../components/UserAvatar";
import { useGravatar } from "../../hooks/useGravatar";
import type { UserRecord } from "../../lib/api";
import { isWebUrl } from "../../lib/format";

/**
 * The picture the public program shows for someone at an event: the one chosen for it, else
 * their profile photo, else their Gravatar unless they have removed their photo.
 */
export function useEventPicture(
  headshotUrl: string | undefined,
  user: Pick<UserRecord, "email" | "photoUrl" | "photoRemoved"> | undefined
) {
  const [missing, setMissing] = useState<string>();
  const chosen = isWebUrl(headshotUrl) ? headshotUrl : undefined;
  const profile = isWebUrl(user?.photoUrl) ? user.photoUrl : undefined;
  const gravatar = useGravatar(chosen || profile || !user ? undefined : gravatarFor(user));
  // Most addresses have no Gravatar, which only shows once it fails to load.
  const url = chosen ?? profile ?? (gravatar === missing ? undefined : gravatar);
  const from = chosen ? "event" : profile ? "profile" : url ? "gravatar" : undefined;

  return {
    url,
    from,
    onError: () => setMissing(url)
  } as const;
}

/** Says where a picture that wasn't chosen for the event comes from. */
export function pictureNote(
  from: "event" | "profile" | "gravatar" | undefined,
  locked = false
): string {
  const offer = (text: string) => (locked ? "" : ` ${text}`);
  switch (from) {
    case "event":
      return "Chosen for this event.";
    case "profile":
      return `This is their profile photo, used by default.${offer("You can set a different one for this event.")}`;
    case "gravatar":
      return `This is their Gravatar, used by default as they have no profile photo.${offer("You can set a photo for this event.")}`;
    default:
      return `No photo.${offer("You can set one for this event.")}`;
  }
}
