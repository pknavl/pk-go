import { faArrowUpRightFromSquare } from "@fortawesome/free-solid-svg-icons";
import { useState } from "react";
import { useSignedIn } from "../../auth/AuthContext";
import { Button } from "../../components/catalyst/button";
import { Field, Label } from "../../components/catalyst/fieldset";
import { Input } from "../../components/catalyst/input";
import { Text } from "../../components/catalyst/text";
import { MaterialHistory } from "../../components/PresentationMaterials";
import { Icon, Loaded, InfoDialog } from "../../components/ui";
import { useAction } from "../../hooks/useAction";
import { useResource } from "../../hooks/useResource";
import { getPresentation, patchPresentation, provisionPresenterTemplate } from "../../lib/api";

function VideoLink({
  saved,
  busy,
  onSave
}: {
  saved: string;
  busy: boolean;
  onSave: (videoUrl: string) => void;
}) {
  const [videoUrl, setVideoUrl] = useState(saved);

  return (
    <form
      className="flex items-end gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(videoUrl);
      }}
    >
      <Field className="flex-1">
        <Label>YouTube Video Link</Label>
        <Input type="url" value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} />
      </Field>
      <Button type="submit" outline disabled={busy || videoUrl === saved}>
        Save Link
      </Button>
    </form>
  );
}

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
    <InfoDialog open onClose={onClose} size="2xl" title={`Presentation: ${name}`}>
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
            <VideoLink
              key={presentation.videoUrl ?? ""}
              saved={presentation.videoUrl ?? ""}
              busy={busy}
              onSave={(videoUrl) =>
                void run(async () => {
                  const body = { videoUrl };
                  await patchPresentation({ ...api, eventId, presentationId, body });
                  await resource.reload();
                  return "Video link saved";
                })
              }
            />
            <MaterialHistory eventId={eventId} presentation={presentation} />
          </div>
        )}
      </Loaded>
    </InfoDialog>
  );
}
