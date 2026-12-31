import { faArrowUpRightFromSquare } from "@fortawesome/free-solid-svg-icons";
import { useSignedIn } from "../../auth/AuthContext";
import { Button } from "../../components/catalyst/button";
import { Dialog, DialogActions, DialogBody, DialogTitle } from "../../components/catalyst/dialog";
import { Text } from "../../components/catalyst/text";
import { MaterialHistory } from "../../components/PresentationMaterials";
import { Icon, Loaded } from "../../components/ui";
import { useAction } from "../../hooks/useAction";
import { useResource } from "../../hooks/useResource";
import { getPresentation, provisionPresenterTemplate } from "../../lib/api";

/** An organizer's view of one presentation: the shared PowerPoint and what was handed in. */
export function PresentationDialog({
  eventId,
  userId,
  presentationId,
  name,
  onClose
}: {
  eventId: string;
  userId: string;
  presentationId: string;
  name: string;
  onClose: () => void;
}) {
  const { api } = useSignedIn();
  const { busy, run } = useAction();
  const resource = useResource(
    () => getPresentation({ ...api, eventId, presentationId }),
    presentationId
  );

  return (
    <Dialog open onClose={onClose} size="2xl">
      <DialogTitle>Presentation: {name}</DialogTitle>
      <DialogBody>
        <Loaded resource={resource}>
          {({ presentation }) => (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-3">
                {presentation.template ? (
                  <Button outline href={presentation.template.url} target="_blank" rel="noreferrer">
                    <Icon icon={faArrowUpRightFromSquare} />
                    Open shared PowerPoint
                  </Button>
                ) : (
                  <Text>No shared PowerPoint yet.</Text>
                )}
                <Button
                  outline
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const result = await provisionPresenterTemplate({ ...api, eventId, userId });
                      await resource.reload();
                      return result.notificationQueued
                        ? `PowerPoint template created and presenter notified: ${result.fileName}`
                        : `PowerPoint template created (notification will follow once the presenter is onboarded): ${result.fileName}`;
                    })
                  }
                >
                  {presentation.template ? "Recreate PPT Template" : "Create PPT Template"}
                </Button>
              </div>
              {presentation.title ? (
                <div>
                  <p className="font-medium">{presentation.title}</p>
                  <Text className="whitespace-pre-line">{presentation.description}</Text>
                </div>
              ) : null}
              <MaterialHistory eventId={eventId} presentation={presentation} />
            </div>
          )}
        </Loaded>
      </DialogBody>
      <DialogActions>
        <Button outline onClick={onClose}>
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
}
