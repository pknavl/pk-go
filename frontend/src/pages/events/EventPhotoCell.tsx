import { faPlus } from "@fortawesome/free-solid-svg-icons";
import { Icon } from "../../components/ui";
import type { UserRecord } from "../../lib/api";
import { useEventPicture } from "./useEventPicture";

/** A presenter's picture for an event in the roster, opening their event profile. */
export function EventPhotoCell({
  name,
  headshotUrl,
  user,
  locked,
  className,
  onOpen
}: {
  name: string;
  headshotUrl?: string;
  user?: UserRecord;
  locked: boolean;
  className: string;
  onOpen: () => void;
}) {
  const { url, from, onError } = useEventPicture(headshotUrl, user);
  const label = url
    ? from === "event"
      ? `Event photo of ${name}`
      : `Default photo of ${name}`
    : locked
      ? `No event photo for ${name}`
      : `Add event photo for ${name}`;

  return (
    <button
      type="button"
      aria-label={label}
      title={
        from === "profile"
          ? "Their profile photo, used by default"
          : from === "gravatar"
            ? "Their Gravatar, used by default"
            : undefined
      }
      className={className}
      onClick={onOpen}
    >
      {url ? (
        <img
          src={url}
          alt=""
          onError={onError}
          className="size-9 rounded-sm object-cover ring-1 ring-zinc-950/20 dark:ring-white/20"
        />
      ) : locked ? (
        <span aria-hidden="true" className="text-zinc-400">
          -
        </span>
      ) : (
        <Icon icon={faPlus} className="text-zinc-400" />
      )}
    </button>
  );
}
