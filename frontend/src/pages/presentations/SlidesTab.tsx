import {
  faArrowUpRightFromSquare,
  faChevronDown,
  faChevronUp
} from "@fortawesome/free-solid-svg-icons";
import { useState } from "react";
import { useSignedIn } from "../../auth/AuthContext";
import { Button } from "../../components/catalyst/button";
import { Field, FieldGroup, Label } from "../../components/catalyst/fieldset";
import { Input } from "../../components/catalyst/input";
import { Text } from "../../components/catalyst/text";
import { Textarea } from "../../components/catalyst/textarea";
import { AddMaterial, MaterialHistory } from "../../components/PresentationMaterials";
import { Icon, Loaded, Panel } from "../../components/ui";
import { useAction } from "../../hooks/useAction";
import { useDraft } from "../../hooks/useDraft";
import { DraftNotice } from "../../components/DraftNotice";
import { useResource } from "../../hooks/useResource";
import { getPresentation, patchPresentation, PresentationRecord } from "../../lib/api";
import { formatDateTime } from "../../lib/dates";

const SLIDES = 20;

/** The template's slides as a grid: one column on a phone, up to five across. */
function SlidePreview({ slides = [] }: { slides?: string[] }) {
  // Empty frames are not worth the room until there is something in them.
  const [open, setOpen] = useState(slides.length > 0);

  return (
    <Panel
      title="Slide preview"
      description={slides.length === 0 ? "Slide previews aren't available yet." : undefined}
      actions={
        <Button outline aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon icon={open ? faChevronUp : faChevronDown} />
          {open ? "Hide slides" : "Show slides"}
        </Button>
      }
    >
      {open ? (
        <ol
          aria-label="Slide preview"
          className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5"
        >
          {Array.from({ length: slides.length || SLIDES }, (_, index) => (
            <li
              key={index}
              className="relative grid aspect-video place-items-center overflow-hidden rounded-lg border border-zinc-950/10 bg-zinc-950/2.5 dark:border-white/10 dark:bg-white/5"
            >
              {slides[index] ? (
                <img
                  src={slides[index]}
                  alt={`Slide ${index + 1}`}
                  loading="lazy"
                  className="size-full object-contain"
                />
              ) : (
                <span className="text-2xl text-zinc-400">{index + 1}</span>
              )}
            </li>
          ))}
        </ol>
      ) : null}
    </Panel>
  );
}

/** Asked for once the night is over. */
function VideoDetails({
  eventId,
  presentation,
  onSaved
}: {
  eventId: string;
  presentation: PresentationRecord;
  onSaved: () => Promise<void>;
}) {
  const { api } = useSignedIn();
  const { busy, run } = useAction();
  const draft = useDraft(`video/${eventId}/${presentation.presentationId}`, {
    title: presentation.title ?? "",
    description: presentation.description ?? ""
  });
  const { title, description } = draft.values;

  return (
    <Panel title="Video details" description="These go with the video of your talk on YouTube.">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            const { presentationId } = presentation;
            const body = { title, description };
            await patchPresentation({ ...api, eventId, presentationId, body });
            await onSaved();
            draft.discard();
            return "Video details saved";
          });
        }}
      >
        <FieldGroup>
          <Field>
            <Label>Title</Label>
            <Input
              required
              maxLength={100}
              value={title}
              onChange={(e) => draft.set({ title: e.target.value })}
            />
          </Field>
          <Field>
            <Label>Description</Label>
            <Textarea
              required
              rows={4}
              maxLength={5000}
              value={description}
              onChange={(e) => draft.set({ description: e.target.value })}
            />
          </Field>
          <DraftNotice
            draft={draft}
            labels={{ title: "Title", description: "Description" }}
            discard
          />
          <Button type="submit" disabled={busy}>
            Save video details
          </Button>
        </FieldGroup>
      </form>
    </Panel>
  );
}

function Template({ template }: { template: PresentationRecord["template"] }) {
  return (
    <Panel title="Shared template">
      {template ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button outline href={template.url} target="_blank" rel="noreferrer">
            <Icon icon={faArrowUpRightFromSquare} />
            Open shared PowerPoint
          </Button>
          <Text>
            {template.lastModifiedAt
              ? `Last modified ${formatDateTime(template.lastModifiedAt)}`
              : template.fileName}
          </Text>
        </div>
      ) : (
        <Text>Your shared PowerPoint hasn't been created yet. It will appear here.</Text>
      )}
    </Panel>
  );
}

export function SlidesTab({
  eventId,
  presentationId,
  over
}: {
  eventId: string;
  presentationId: string;
  /** The night has been and gone. */
  over: boolean;
}) {
  const { api, me } = useSignedIn();
  const resource = useResource(
    () => getPresentation({ ...api, eventId, presentationId }),
    presentationId,
    { live: ["presentations", "presenters"] }
  );

  return (
    <Loaded resource={resource}>
      {({ presentation }) => {
        const others = presentation.presenters
          .filter((presenter) => presenter.userId !== me.user.userId)
          .map((presenter) => presenter.name);

        return (
          <div className="space-y-6">
            {others.length > 0 ? (
              <Text>
                You're presenting with {others.join(" and ")}. You share the slides, files and links
                here.
              </Text>
            ) : null}
            {over ? (
              <VideoDetails
                eventId={eventId}
                presentation={presentation}
                onSaved={resource.reload}
              />
            ) : null}
            <Template template={presentation.template} />
            <Panel
              title="Your own slides"
              description="Not using the template? Upload a file or add a link."
            >
              <div className="space-y-6">
                <AddMaterial
                  eventId={eventId}
                  presentationId={presentationId}
                  onAdded={resource.reload}
                />
                <MaterialHistory eventId={eventId} presentation={presentation} />
              </div>
            </Panel>
            {presentation.template ? <SlidePreview slides={presentation.template.slides} /> : null}
          </div>
        );
      }}
    </Loaded>
  );
}
