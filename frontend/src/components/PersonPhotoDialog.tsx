import { useRef, useState } from "react";
import { useToast } from "./toast";
import { updateUser, type UserRecord } from "../lib/api";
import type { Crop } from "../lib/crop";
import { ORIGINAL_SIDE, resizeImage } from "../lib/images";
import { uploadProfilePhoto } from "../lib/uploads";
import { Button } from "./catalyst/button";
import { Subheading } from "./catalyst/heading";
import { Text } from "./catalyst/text";
import { PhotoEditor } from "./PhotoEditor";
import { InfoDialog } from "./ui";

/** Someone's photo at full size and, for an organizer who may, the ways to change it. */
export function PersonPhotoDialog({
  user,
  api,
  editable,
  busy,
  onClose,
  change
}: {
  user: UserRecord;
  api: { baseUrl: string; token: string };
  editable: boolean;
  busy: boolean;
  onClose: () => void;
  /** Runs a change, reloads the person, and reports the message it returns. */
  change: (action: () => Promise<string>) => Promise<unknown>;
}) {
  const toast = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<{
    image: ImageBitmap;
    original: Blob | string;
    crop?: Crop;
  } | null>(null);
  const { userId, photoUrl } = user;
  const earlier = user.photoHistory ?? [];

  const save = (body: Parameters<typeof updateUser>[0]["body"], message: string) =>
    change(async () => {
      await updateUser({ ...api, userId, body });
      return message;
    });

  async function choose(file: File | undefined) {
    if (!file) {
      return;
    }

    try {
      // Re-encoded, which leaves behind where and when a phone took it.
      const original = (await resizeImage(file, ORIGINAL_SIDE, "original")) ?? file;
      setEditing({ image: await createImageBitmap(original), original });
    } catch {
      toast.error(new Error("That file couldn't be read as a picture. Try a JPEG or PNG."));
    }
  }

  async function cropAgain() {
    const url = user.photoOriginalUrl ?? photoUrl!;
    try {
      // Not from the cache, which holds a copy the canvas may not read.
      const response = await fetch(url, { cache: "reload" });
      if (!response.ok) {
        throw new Error();
      }
      const image = await createImageBitmap(await response.blob());
      setEditing({ image, original: url, crop: user.photoCrop });
    } catch {
      toast.error(new Error("The photo couldn't be opened"));
    }
  }

  const saveCropped = (photo: Blob, photoCrop: Crop) =>
    void change(async () => {
      const { original } = editing!;
      const upload = { ...api, userId };
      const photoOriginalUrl =
        typeof original === "string"
          ? original
          : await uploadProfilePhoto({ ...upload, photo: original, original: true });
      const url = await uploadProfilePhoto({ ...upload, photo });
      await updateUser({ ...api, userId, body: { photoUrl: url, photoOriginalUrl, photoCrop } });
      setEditing(null);
      return "Photo saved";
    });

  if (editing) {
    return (
      <PhotoEditor
        image={editing.image}
        start={editing.crop}
        busy={busy}
        onCancel={() => setEditing(null)}
        onSave={saveCropped}
      />
    );
  }

  return (
    <InfoDialog open onClose={onClose} title={user.displayName}>
      {photoUrl ? (
        <img
          src={user.photoOriginalUrl ?? photoUrl}
          alt={`${user.displayName}, full size`}
          className="mx-auto max-h-[60vh] max-w-full rounded-lg"
        />
      ) : (
        <Text>No photo.</Text>
      )}
      {editable ? (
        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button outline disabled={busy} onClick={() => fileInput.current?.click()}>
              Upload photo
            </Button>
            {photoUrl ? (
              <>
                <Button outline disabled={busy} onClick={() => void cropAgain()}>
                  Crop
                </Button>
                <Button
                  outline
                  disabled={busy}
                  onClick={() => void save({ photoUrl: "" }, "Photo removed. It is kept below.")}
                >
                  Remove
                </Button>
              </>
            ) : null}
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              aria-label="Photo file"
              className="hidden"
              onChange={(event) => {
                void choose(event.target.files?.[0]);
                // So that choosing the same file again reopens the editor.
                event.target.value = "";
              }}
            />
          </div>
          {earlier.length > 0 ? (
            <div>
              <Subheading>Earlier photos</Subheading>
              <div className="mt-2 flex flex-wrap gap-3">
                {earlier.map((entry, index) => (
                  <button
                    key={entry.photoUrl}
                    type="button"
                    disabled={busy}
                    aria-label={`Use earlier photo ${index + 1}`}
                    className="cursor-pointer rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    onClick={() => void save({ photoUrl: entry.photoUrl }, "Photo restored")}
                  >
                    <img
                      src={entry.photoUrl}
                      alt=""
                      loading="lazy"
                      className="size-20 rounded-lg object-cover"
                    />
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </InfoDialog>
  );
}
