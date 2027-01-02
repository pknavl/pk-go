import { faLock } from "@fortawesome/free-solid-svg-icons";
import { Button } from "../../components/catalyst/button";
import { Text } from "../../components/catalyst/text";
import { Icon, InfoDialog } from "../../components/ui";
import type { PresenterOnEventRecord, UserRecord } from "../../lib/api";
import { sanitizeBioHtml } from "../../lib/sanitize";
import { pictureNote, useEventPicture } from "./useEventPicture";

/** A presenter's profile for a locked event, to read and to unlock from. */
export function EventProfileView({
  name,
  presenter,
  user,
  onClose,
  onUnlock
}: {
  name: string;
  presenter?: PresenterOnEventRecord;
  user?: UserRecord;
  onClose: () => void;
  onUnlock: () => void;
}) {
  const picture = useEventPicture(presenter?.headshotUrl, user);

  return (
    <InfoDialog
      open
      onClose={onClose}
      size="2xl"
      title={
        <>
          <Icon icon={faLock} className="mr-2 text-zinc-400" />
          {presenter?.programDisplayName || name}
        </>
      }
      description="This event is locked."
      actions={<Button onClick={onUnlock}>Unlock to edit</Button>}
    >
      <div className="space-y-4">
        {picture.url ? (
          <img
            src={picture.url}
            alt="Photo for this event"
            onError={picture.onError}
            className="max-h-56 rounded-lg"
          />
        ) : null}
        <Text>{pictureNote(picture.from, true)}</Text>
        {presenter?.bio ? (
          <div
            className="rich-text text-sm/6"
            dangerouslySetInnerHTML={{ __html: sanitizeBioHtml(presenter.bio) }}
          />
        ) : (
          <Text>No bio.</Text>
        )}
      </div>
    </InfoDialog>
  );
}
