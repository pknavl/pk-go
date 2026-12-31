import {
  faArrowUpRightFromSquare,
  faChevronDown,
  faChevronUp
} from "@fortawesome/free-solid-svg-icons";
import { useState } from "react";
import { useSignedIn } from "../../auth/AuthContext";
import { Button } from "../../components/catalyst/button";
import { Text } from "../../components/catalyst/text";
import { AddMaterial, MaterialHistory } from "../../components/PresentationMaterials";
import { Icon, Loaded, Panel } from "../../components/ui";
import { useResource } from "../../hooks/useResource";
import { getPresentation, PresentationRecord } from "../../lib/api";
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
  presentationId
}: {
  eventId: string;
  presentationId: string;
}) {
  const { api, me } = useSignedIn();
  const resource = useResource(
    () => getPresentation({ ...api, eventId, presentationId }),
    presentationId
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
