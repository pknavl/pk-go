import { faArrowUpRightFromSquare, faDownload } from "@fortawesome/free-solid-svg-icons";
import { useState } from "react";
import { useSignedIn } from "../auth/AuthContext";
import { useAction } from "../hooks/useAction";
import { useDraft } from "../hooks/useDraft";
import { addPresentationMaterial, getPresentationFileUrl, PresentationRecord } from "../lib/api";
import { formatDateTime } from "../lib/dates";
import { uploadPresenterAsset } from "../lib/uploads";
import { Button } from "./catalyst/button";
import { Field, FieldGroup, Label } from "./catalyst/fieldset";
import { Input } from "./catalyst/input";
import { Text } from "./catalyst/text";
import { FileField, Icon } from "./ui";

const FILE_TYPES =
  ".pdf,.ppt,.pptx,application/pdf,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation";

/** Every file and link handed in for a presentation, newest first. */
export function MaterialHistory({
  eventId,
  presentation: { presentationId, materials }
}: {
  eventId: string;
  presentation: PresentationRecord;
}) {
  const { api } = useSignedIn();
  const { busy, run } = useAction();

  if (materials.length === 0) {
    return <Text>No files or links have been added.</Text>;
  }

  const download = (materialId: string) =>
    void run(async () => {
      const { url } = await getPresentationFileUrl({
        ...api,
        eventId,
        presentationId,
        materialId
      });
      // Served as an attachment, so the page stays where it is.
      window.location.assign(url);
    });

  return (
    <ul aria-label="History" className="divide-y divide-zinc-950/5 dark:divide-white/5">
      {materials.map((material) => (
        <li key={material.materialId} className="flex flex-wrap items-center gap-3 py-2 text-sm">
          <div className="min-w-0 flex-1">
            <p className="font-medium break-all">{material.name}</p>
            <p className="text-zinc-500">
              {formatDateTime(material.addedAt)} · {material.addedByName}
            </p>
          </div>
          {material.kind === "link" ? (
            <Button outline href={material.url!} target="_blank" rel="noreferrer">
              <Icon icon={faArrowUpRightFromSquare} />
              Open
            </Button>
          ) : (
            <Button outline disabled={busy} onClick={() => download(material.materialId)}>
              <Icon icon={faDownload} />
              Download
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}

/** For a presenter using something other than the shared template. */
export function AddMaterial({
  eventId,
  presentationId,
  onAdded
}: {
  eventId: string;
  presentationId: string;
  onAdded: () => Promise<void>;
}) {
  const { api } = useSignedIn();
  const { busy, run } = useAction();
  const draft = useDraft(`material-link/${eventId}/${presentationId}`, { link: "" });
  const { link } = draft.values;
  const [chosen, setChosen] = useState(0);
  const add = (body: { kind: "file" | "link"; value: string; name?: string }) =>
    addPresentationMaterial({ ...api, eventId, presentationId, body });

  return (
    <FieldGroup>
      <FileField
        label="Upload a file (PowerPoint or PDF)"
        accept={FILE_TYPES}
        disabled={busy}
        inputKey={chosen}
        onFile={(file) =>
          void run(async () => {
            const { assetUrl } = await uploadPresenterAsset({
              ...api,
              eventId,
              assetKind: "presentation",
              file
            });
            await add({ kind: "file", value: assetUrl, name: file.name });
            await onAdded();
            setChosen((count) => count + 1);
            return "File uploaded";
          })
        }
      />
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            await add({ kind: "link", value: link.trim() });
            await onAdded();
            draft.discard();
            return "Link added";
          });
        }}
      >
        <Field className="min-w-60 flex-1">
          <Label>Or add a link</Label>
          <Input
            type="url"
            placeholder="https://"
            value={link}
            onChange={(e) => draft.set({ link: e.target.value })}
          />
        </Field>
        <Button type="submit" outline disabled={busy || !link.trim()}>
          Add link
        </Button>
      </form>
    </FieldGroup>
  );
}
