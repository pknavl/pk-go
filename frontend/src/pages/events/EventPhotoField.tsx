import { useRef } from "react";
import { useSignedIn } from "../../auth/AuthContext";
import { Button } from "../../components/catalyst/button";
import { Text } from "../../components/catalyst/text";
import { PhotoChoices } from "../../components/PhotoChoices";
import { useAction } from "../../hooks/useAction";
import { useResource } from "../../hooks/useResource";
import { getUser } from "../../lib/api";
import { ORIGINAL_SIDE, resizeImage } from "../../lib/images";
import { uploadPresenterAsset } from "../../lib/uploads";
import { pictureNote, useEventPicture } from "./useEventPicture";

/** A presenter's photo for one event: their profile photo, another held of them, or a new one. */
export function EventPhotoField({
  eventId,
  userId,
  value,
  onChange
}: {
  eventId: string;
  userId: string;
  /** Blank for the profile photo. */
  value: string;
  onChange: (url: string) => void;
}) {
  const { api } = useSignedIn();
  const { busy, run } = useAction();
  const fileInput = useRef<HTMLInputElement>(null);
  const resource = useResource(() => getUser({ ...api, userId }), userId, {
    live: ["users", "presenters"]
  });
  const profile = resource.data?.user?.photoUrl;
  const picture = useEventPicture(value, resource.data?.user);
  const others = [...new Set([value, ...(resource.data?.photos ?? [])])].filter(
    (url) => url && url !== profile
  );

  const upload = (file: File) =>
    void run(async () => {
      // Re-encoded, which leaves behind where and when a phone took it. The shape is kept.
      const picture = (await resizeImage(file, ORIGINAL_SIDE, "headshot")) ?? file;
      const { assetUrl } = await uploadPresenterAsset({
        ...api,
        eventId,
        userId,
        assetKind: "headshot",
        file: picture
      });
      onChange(assetUrl);
    });

  return (
    <div role="group" aria-label="Photo for this event">
      <p className="text-base/6 font-medium sm:text-sm/6">Photo for this event</p>
      {picture.url ? (
        <img
          src={picture.url}
          alt="Photo for this event"
          onError={picture.onError}
          className="mt-2 max-h-56 rounded-lg"
        />
      ) : null}
      <Text className="mt-2">{pictureNote(picture.from)}</Text>
      {resource.error ? <Text>Other photos are unavailable: {resource.error}</Text> : null}
      <div className="mt-2 flex flex-wrap gap-2">
        <Button outline disabled={busy} onClick={() => fileInput.current?.click()}>
          Upload photo
        </Button>
        {value ? (
          <Button outline disabled={busy} onClick={() => onChange("")}>
            Use profile photo
          </Button>
        ) : null}
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          aria-label="Event photo file"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) {
              upload(file);
            }
            event.target.value = "";
          }}
        />
      </div>
      {others.length > 0 ? (
        <PhotoChoices photos={others} chosen={value} disabled={busy} onChoose={onChange} />
      ) : null}
    </div>
  );
}
