import { faLock } from "@fortawesome/free-solid-svg-icons";
import { Button } from "../../components/catalyst/button";
import { Text } from "../../components/catalyst/text";
import { Icon, InfoDialog } from "../../components/ui";
import type { PresenterOnEventRecord } from "../../lib/api";
import { isWebUrl } from "../../lib/format";
import { sanitizeBioHtml } from "../../lib/sanitize";

/** A presenter's profile for a locked event, to read and to unlock from. */
export function EventProfileView({
  name,
  presenter,
  onClose,
  onUnlock
}: {
  name: string;
  presenter?: PresenterOnEventRecord;
  onClose: () => void;
  onUnlock: () => void;
}) {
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
        {isWebUrl(presenter?.headshotUrl) ? (
          <img
            src={presenter.headshotUrl}
            alt="Photo for this event"
            className="max-h-56 rounded-lg"
          />
        ) : (
          <Text>No event photo.</Text>
        )}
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
