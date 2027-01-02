import { useState } from "react";
import { useSignedIn } from "../../auth/AuthContext";
import { Button } from "../../components/catalyst/button";
import { Field, Label } from "../../components/catalyst/fieldset";
import { Input } from "../../components/catalyst/input";
import { Text } from "../../components/catalyst/text";
import { FileField, Panel } from "../../components/ui";
import { gravatarFor, UserAvatar } from "../../components/UserAvatar";
import { useAction } from "../../hooks/useAction";
import { useDraft } from "../../hooks/useDraft";
import { DraftNotice } from "../../components/DraftNotice";
import { useGravatar } from "../../hooks/useGravatar";
import { patchPresenterMeEvent, PresenterOnEventRecord } from "../../lib/api";
import { ORIGINAL_SIDE, resizeImage } from "../../lib/images";
import { sanitizeBioHtml } from "../../lib/sanitize";
import { uploadPresenterAsset } from "../../lib/uploads";

/** What is the presenter's own, even when the talk is shared. */
export function DetailsTab({
  eventId,
  presenter,
  onSaved
}: {
  eventId: string;
  presenter: PresenterOnEventRecord;
  onSaved: () => Promise<void>;
}) {
  const { api, me } = useSignedIn();
  const { busy, run } = useAction();
  const saved = presenter.programDisplayName ?? me.user.displayName;
  const draft = useDraft(`presentation-name/${eventId}`, { name: saved });
  const { name } = draft.values;

  const save = (body: Record<string, unknown>, message: string) =>
    patchPresenterMeEvent({ ...api, eventId, body })
      .then(onSaved)
      .then(() => message);

  const gravatar = useGravatar(me.user.photoRemoved ? undefined : me.user.email);
  const [foundGravatar, setFoundGravatar] = useState("");
  const hasProfilePhoto = Boolean(me.user.photoUrl || (gravatar && foundGravatar === gravatar));
  const eventHeadshot = presenter.headshotUrl ?? "";
  const usingProfilePhoto = !eventHeadshot && Boolean(presenter.photoSubmittedAt);

  return (
    <div className="max-w-2xl space-y-6">
      <Panel title="Name in event materials">
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void run(() =>
              save(
                // Left as their own name, it follows their profile.
                { programDisplayName: name.trim() === me.user.displayName ? "" : name },
                "Name saved"
              )
            ).then((done) => done && draft.discard());
          }}
        >
          <Field className="min-w-60 flex-1">
            <Label>Display name</Label>
            <Input value={name} onChange={(e) => draft.set({ name: e.target.value })} />
          </Field>
          <Button type="submit" disabled={busy || name.trim() === saved}>
            Save
          </Button>
          <DraftNotice draft={draft} labels={{ name: "Display name" }} discard />
        </form>
      </Panel>

      <Panel
        title="Bio"
        actions={
          <Button outline href="/profile">
            Edit in Profile
          </Button>
        }
      >
        <div className="space-y-3">
          {me.user.bio ? (
            <div
              className="rich-text text-sm"
              dangerouslySetInnerHTML={{ __html: sanitizeBioHtml(me.user.bio) }}
            />
          ) : (
            <Text>You haven't written a bio yet. You can use Markdown.</Text>
          )}
          <Text>
            Pronouns: {me.user.pronouns || "none given"} · Instagram:{" "}
            {me.user.socialLinks?.instagram || "none given"}
          </Text>
        </div>
      </Panel>

      <Panel title="Headshot">
        <div className="flex items-start gap-4">
          <UserAvatar
            person={me.user}
            src={eventHeadshot || me.user.photoUrl}
            gravatar={gravatarFor(me.user)}
            className="size-20 text-3xl"
          />
          {gravatar ? (
            <img src={gravatar} alt="" hidden onLoad={() => setFoundGravatar(gravatar)} />
          ) : null}
          <div className="min-w-0 flex-1 space-y-4">
            <Text>
              {usingProfilePhoto
                ? "Using your profile photo."
                : eventHeadshot
                  ? "Using a photo uploaded for this event."
                  : "Choose the photo for this event."}
            </Text>
            {hasProfilePhoto && !usingProfilePhoto ? (
              <Button
                outline
                disabled={busy}
                onClick={() =>
                  void run(() => save({ useProfilePhoto: true }, "Using your profile photo"))
                }
              >
                Use my profile photo
              </Button>
            ) : null}
            <FileField
              label="Upload Headshot"
              accept="image/*"
              disabled={busy}
              onFile={(file) =>
                void run(async () => {
                  // Re-encoded, which leaves behind where and when a phone took it.
                  const picture = (await resizeImage(file, ORIGINAL_SIDE, "headshot")) ?? file;
                  const { assetUrl } = await uploadPresenterAsset({
                    ...api,
                    eventId,
                    assetKind: "headshot",
                    file: picture
                  });
                  // Kept as soon as it is chosen, which completes its task.
                  return save({ headshotUrl: assetUrl }, "Headshot saved");
                })
              }
            />
          </div>
        </div>
      </Panel>
    </div>
  );
}
