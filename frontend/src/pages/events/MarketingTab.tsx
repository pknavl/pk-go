import { DragEvent, useState } from "react";
import { useSignedIn } from "../../auth/AuthContext";
import { Button } from "../../components/catalyst/button";
import { Field, Label } from "../../components/catalyst/fieldset";
import { Subheading } from "../../components/catalyst/heading";
import { Select } from "../../components/catalyst/select";
import { Text } from "../../components/catalyst/text";
import { Textarea } from "../../components/catalyst/textarea";
import { FileField, FormDialog, Panel, RowButton } from "../../components/ui";
import { useAction } from "../../hooks/useAction";
import { EventPoster, EventRecord, patchEvent, PosterSlot } from "../../lib/api";
import { errorMessage } from "../../lib/format";
import { posterSizes, resizeImage } from "../../lib/images";
import { assignSlots, posterSlots } from "../../lib/posters";
import { uploadPresenterAsset } from "../../lib/uploads";
import { DraftNotice } from "../../components/DraftNotice";
import { useDraft } from "../../hooks/useDraft";
import { useEventContext } from "./context";
import { eventDraft } from "./drafts";

function postersOf(event: EventRecord): EventPoster[] {
  // An image set before there was a list is the website's, so it takes that slot.
  return (
    event.posters ??
    (event.posterImageUrl ? [{ posterId: "", url: event.posterImageUrl, slot: "landscape" }] : [])
  );
}

export default function MarketingTab() {
  const { api } = useSignedIn();
  const { eventId, dashboard, reload, locked } = useEventContext();
  const { busy, run } = useAction();
  // What a save answered with stands until the event is fetched again.
  const [answered, setAnswered] = useState<{ over: EventRecord; posters: EventPoster[] }>();
  const stored = answered?.over === dashboard.event ? answered.posters : postersOf(dashboard.event);
  // Descriptions typed and not yet saved, by the poster's address.
  const draft = useDraft<Record<string, string>>(
    eventDraft(eventId, "marketing"),
    Object.fromEntries(stored.map((poster) => [poster.url, poster.description ?? ""]))
  );
  const posters = stored.map((poster) =>
    poster.url in draft.changes ? { ...poster, description: draft.values[poster.url] } : poster
  );
  const [uploads, setUploads] = useState(0);
  const [dragged, setDragged] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  async function save(next: EventPoster[]) {
    const { event } = await patchEvent({ ...api, eventId, body: { posters: next } });
    setAnswered({ over: dashboard.event, posters: event.posters ?? next });
    await reload();
    // Every save carries the descriptions as typed.
    draft.discard();
  }

  /** Stores a picture as uploaded, along with the smaller copies used to show it. */
  async function store(file: File) {
    const send = async (picture: File) =>
      (await uploadPresenterAsset({ ...api, eventId, assetKind: "poster", file: picture }))
        .assetUrl;
    const copy = async (maxSide: number, suffix: string) => {
      const smaller = await resizeImage(file, maxSide, suffix);
      // Without it the original is shown, which is better than losing the upload.
      return smaller ? send(smaller).catch(() => undefined) : undefined;
    };
    const url = await send(file);
    return {
      url,
      thumbnailUrl: await copy(posterSizes.thumbnail, "thumbnail"),
      webUrl: await copy(posterSizes.web, "web")
    };
  }

  /** Uploads files; a single one dropped on a slot goes there whatever it is called. */
  const upload = (files: File[], target?: PosterSlot) =>
    void run(async () => {
      const taken = posters.map((poster) => poster.slot);
      const slots =
        target && files.length === 1
          ? [target]
          : assignSlots(
              files.map((file) => file.name),
              taken
            );
      const results = await Promise.allSettled(files.map(store));
      const added = results.flatMap((result, i) =>
        result.status === "fulfilled" ? [{ posterId: "", ...result.value, slot: slots[i] }] : []
      );
      const failed = results.find((result) => result.status === "rejected");

      if (added.length > 0) {
        // Whatever a new poster displaces becomes an extra rather than being lost.
        const replaced = added.map((poster) => poster.slot).filter(Boolean);
        await save([
          ...posters.map((poster) =>
            replaced.includes(poster.slot) ? { ...poster, slot: undefined } : poster
          ),
          ...added
        ]);
      }
      setUploads((count) => count + 1);
      if (failed) {
        throw new Error(
          `${results.length - added.length} poster(s) failed to upload: ${errorMessage((failed as PromiseRejectedResult).reason)}`
        );
      }
      return `${added.length} poster(s) added`;
    });

  /** Puts a poster in a slot, swapping with whatever was there. */
  function move(url: string, slot: PosterSlot | undefined) {
    const from = posters.find((poster) => poster.url === url)?.slot;
    if (from === slot) {
      return;
    }

    void run(async () => {
      await save(
        posters.map((poster) =>
          poster.url === url
            ? { ...poster, slot }
            : slot && poster.slot === slot
              ? { ...poster, slot: from }
              : poster
        )
      );
      return "Poster moved";
    });
  }

  const dropZone = (slot: PosterSlot | undefined) => ({
    onDragOver: (event: DragEvent) => event.preventDefault(),
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      if (locked) {
        return;
      }
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (dragged) {
        move(dragged, slot);
        setDragged(null);
      } else if (files.length > 0 && !busy) {
        upload(files, slot);
      }
    }
  });

  const card = (poster: EventPoster, name: string) => (
    <div
      draggable={!locked}
      onDragStart={() => setDragged(poster.url)}
      onDragEnd={() => setDragged(null)}
      className="space-y-4"
    >
      <a href={poster.url} target="_blank" rel="noreferrer">
        <img
          src={poster.thumbnailUrl ?? poster.url}
          alt={poster.description || name}
          className="h-56 w-full cursor-grab object-contain"
        />
      </a>
      <Field>
        <Label>Description</Label>
        <Textarea
          rows={2}
          value={poster.description ?? ""}
          onChange={(e) => draft.set({ [poster.url]: e.target.value })}
        />
      </Field>
      <Field>
        <Label>Place in</Label>
        <Select
          value={poster.slot ?? ""}
          disabled={busy}
          onChange={(e) => move(poster.url, (e.target.value || undefined) as PosterSlot)}
        >
          {posterSlots.map(({ slot, title }) => (
            <option key={slot} value={slot}>
              {title}
            </option>
          ))}
          <option value="">Other posters</option>
        </Select>
      </Field>
      <RowButton disabled={busy} onClick={() => setRemoving(poster.url)}>
        Remove
      </RowButton>
    </div>
  );

  const extras = posters.filter((poster) => !poster.slot);
  const box = "rounded-lg border border-zinc-950/10 p-4 dark:border-white/10";

  return (
    <Panel
      title="Posters"
      description={
        locked
          ? undefined
          : "Upload the whole set at once: names such as “portrait poster” or “landscape no text” go to their places. Drag to rearrange."
      }
    >
      <form
        className="space-y-6"
        onSubmit={(submitted) => {
          submitted.preventDefault();
          void run(async () => {
            await save(posters);
            return "Descriptions saved";
          });
        }}
      >
        <div {...dropZone(undefined)}>
          <FileField
            label="Upload posters"
            accept="image/*"
            disabled={busy}
            inputKey={uploads}
            onFiles={(files) => upload(files)}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {posterSlots.map(({ slot, title, note }) => {
            const poster = posters.find((item) => item.slot === slot);
            return (
              <section key={slot} aria-label={title} className={box} {...dropZone(slot)}>
                <Subheading level={3}>{title}</Subheading>
                <Text className="mb-3">{note}</Text>
                {poster ? (
                  card(poster, title)
                ) : (
                  <div className="space-y-3 rounded-lg border-2 border-dashed border-zinc-950/10 p-6 dark:border-white/10">
                    <Text>{locked ? "No poster." : "Drag a poster here, or choose a file."}</Text>
                    <FileField
                      label={`Upload ${title.toLowerCase()}`}
                      accept="image/*"
                      disabled={busy}
                      inputKey={uploads}
                      onFile={(file) => upload([file], slot)}
                    />
                  </div>
                )}
              </section>
            );
          })}
        </div>

        <section aria-label="Other posters" {...dropZone(undefined)}>
          <Subheading level={3} className="mb-3">
            Other posters
          </Subheading>
          {extras.length === 0 ? (
            <Text>None.</Text>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {extras.map((poster, index) => (
                <li key={poster.url} className={box}>
                  {card(poster, `Other poster ${index + 1}`)}
                </li>
              ))}
            </ul>
          )}
        </section>

        <DraftNotice draft={draft} />
        {posters.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy || !draft.dirty}>
              Save Descriptions
            </Button>
            {draft.dirty ? (
              <Button outline disabled={busy} onClick={() => draft.discard()}>
                Discard changes
              </Button>
            ) : null}
          </div>
        ) : null}
      </form>

      <FormDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title="Remove poster"
        submitLabel="Delete Poster"
        busy={busy}
        onSubmit={() =>
          void run(async () => {
            await save(posters.filter((item) => item.url !== removing));
            setRemoving(null);
            return "Poster removed";
          })
        }
      >
        <Text>The file is deleted for good, in every size. This can't be undone.</Text>
      </FormDialog>
    </Panel>
  );
}
