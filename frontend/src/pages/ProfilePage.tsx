import { faCamera, faCropSimple } from "@fortawesome/free-solid-svg-icons";
import { useRef, useState } from "react";
import { useNavigate } from "react-router";
import { BioEditor } from "../components/BioEditor";
import { useAuth, useSignedIn } from "../auth/AuthContext";
import { Button } from "../components/catalyst/button";
import { Checkbox, CheckboxField } from "../components/catalyst/checkbox";
import { ErrorMessage, Field, FieldGroup, Label } from "../components/catalyst/fieldset";
import { Subheading } from "../components/catalyst/heading";
import { Input } from "../components/catalyst/input";
import { PhotoChoices } from "../components/PhotoChoices";
import { useResource } from "../hooks/useResource";
import { splitDisplayName } from "../lib/names";
import { isAcceptablePhone, PhoneField } from "../components/PhoneField";
import { PhotoEditor } from "../components/PhotoEditor";
import type { Crop } from "../lib/crop";
import { ORIGINAL_SIDE, resizeImage } from "../lib/images";
import { useToast } from "../components/toast";
import { FormDialog, Icon, PageHeader, Panel } from "../components/ui";
import { gravatarFor, UserAvatar } from "../components/UserAvatar";
import { useAction } from "../hooks/useAction";
import { useDraft } from "../hooks/useDraft";
import { DraftNotice } from "../components/DraftNotice";
import { useGravatar } from "../hooks/useGravatar";
import { checkMyEmail, getUser, patchMe, syncMyEmail } from "../lib/api";
import { confirmEmailChange, refreshSession, startEmailChange } from "../lib/auth";
import { formatPhone, isEmail } from "../lib/contact";
import { uploadProfilePhoto } from "../lib/uploads";

export default function ProfilePage() {
  const { me, api } = useSignedIn();
  const { refreshMe } = useAuth();
  const { busy, run } = useAction();
  const toast = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  // A new person is taken on to Settings, which they might not otherwise find.
  const onboarding = useRef(me.user.dietaryRestrictions === undefined);
  const moveOn = () => {
    if (onboarding.current) {
      void navigate("/settings", { state: { welcome: true } });
    }
  };

  // Filled in from a display name that is plainly two names, until they have given their own.
  const read =
    me.user.firstName || me.user.lastName ? undefined : splitDisplayName(me.user.displayName);
  const draft = useDraft("profile", {
    firstName: me.user.firstName ?? read?.firstName ?? "",
    lastName: me.user.lastName ?? read?.lastName ?? "",
    displayName: me.user.displayName,
    email: me.user.email ?? "",
    pronouns: me.user.pronouns ?? "",
    instagram: me.user.socialLinks?.instagram ?? "",
    bio: me.user.bio ?? "",
    phone: formatPhone(me.user.phone ?? ""),
    dietaryRestrictions: me.user.dietaryRestrictions ?? "",
    // A saved blank means "none". Someone never asked has to say which it is.
    noRestrictions: me.user.dietaryRestrictions === ""
  });
  const { values: form } = draft;
  const { noRestrictions } = form;
  const dietaryMissing = !noRestrictions && !form.dietaryRestrictions.trim();
  const [editing, setEditing] = useState<{
    image: ImageBitmap;
    /** The address of the whole picture, or the picture itself if it is new. */
    original: string | Blob;
    crop?: Crop;
  } | null>(null);
  // Loading it is how we learn whether their address has one.
  const gravatar = useGravatar(me.user.email);
  const [foundGravatar, setFoundGravatar] = useState("");
  const hasGravatar = Boolean(gravatar) && foundGravatar === gravatar;
  const showingGravatar = hasGravatar && !me.user.photoUrl && !me.user.photoRemoved;
  /** Set while a new address awaits its code; "confirmed" once Cognito has accepted it. */
  const [pending, setPending] = useState<{ code: string; confirmed: boolean } | null>(null);

  const email = form.email.trim().toLowerCase();
  const emailChanged = email !== (me.user.email ?? "").toLowerCase();
  const emailError = !email
    ? "Email is required."
    : emailChanged && !isEmail(email)
      ? "Enter a valid email address."
      : "";
  const nameError = form.displayName.trim() ? "" : "Display name is required.";
  const phoneError = !isAcceptablePhone(form.phone, me.user.phone);

  // Spaces around a value and the way a phone number is typed aren't edits.
  const dirty =
    emailChanged ||
    // Names filled in for them are no edit of theirs; they are saved along with one.
    form.firstName.trim() !== (me.user.firstName ?? read?.firstName ?? "") ||
    form.lastName.trim() !== (me.user.lastName ?? read?.lastName ?? "") ||
    form.displayName.trim() !== me.user.displayName ||
    formatPhone(form.phone.trim()) !== formatPhone(me.user.phone ?? "") ||
    form.pronouns.trim() !== (me.user.pronouns ?? "") ||
    form.instagram.trim() !== (me.user.socialLinks?.instagram ?? "") ||
    form.bio !== (me.user.bio ?? "") ||
    (noRestrictions ? "" : form.dietaryRestrictions.trim()) !== me.user.dietaryRestrictions;

  const bind = (key: Exclude<keyof typeof form, "noRestrictions">) => ({
    value: form[key],
    onChange: (event: { target: { value: string } }) => draft.set({ [key]: event.target.value })
  });

  async function finishEmailChange() {
    await refreshSession();
    await syncMyEmail(api);
    await refreshMe();
    setPending(null);
    moveOn();
  }

  // The new address was never saved, so the field goes back to the one that is.
  function cancelEmailChange() {
    setPending(null);
    draft.discard("email");
    moveOn();
  }

  const save = () =>
    void run(async () => {
      if (emailChanged) {
        await checkMyEmail({ ...api, email });
      }

      const { firstName, lastName, displayName, phone, pronouns, instagram, bio } = form;
      const dietaryRestrictions = noRestrictions ? "" : form.dietaryRestrictions;
      await patchMe({
        ...api,
        body: {
          firstName,
          lastName,
          displayName,
          phone,
          dietaryRestrictions,
          pronouns,
          socialLinks: { instagram },
          bio
        }
      });
      await refreshMe();
      // The address is kept until its code is entered. The rest is now as saved, including any
      // adjustment the API made.
      draft.discard(
        ...(Object.keys(form) as (keyof typeof form)[]).filter((field) => field !== "email")
      );

      if (!emailChanged) {
        moveOn();
        return "Profile saved";
      }

      if (await startEmailChange({ email })) {
        setPending({ code: "", confirmed: false });
        return `Profile saved. Enter the code sent to ${email}`;
      }

      // Cognito already has this address, so only our record was behind.
      await finishEmailChange();
      return "Profile saved";
    });

  async function choosePhoto(file: File | undefined) {
    if (!file) {
      return;
    }

    try {
      // Re-encoded, which leaves behind where and when a phone took it.
      const original = await resizeImage(file, ORIGINAL_SIDE, "original");
      setEditing({ image: await createImageBitmap(original ?? file), original: original ?? file });
    } catch {
      toast.error(new Error("That file couldn't be read as a picture. Try a JPEG or PNG."));
    }
  }

  // Their earlier photos, and those used for them at events.
  const held = useResource(() => getUser({ ...api, userId: me.user.userId }), "", {
    live: ["users", "presenters"]
  });
  const others = held.data?.photos ?? [];

  const usePhoto = (photoUrl: string) =>
    void run(async () => {
      await patchMe({ ...api, body: { photoUrl } });
      await Promise.all([refreshMe(), held.reload()]);
      return "Photo saved";
    });

  /** Opens the whole of the current photo again. */
  const editCrop = () =>
    void run(async () => {
      const url = me.user.photoOriginalUrl ?? me.user.photoUrl!;
      // Not from the cache, which holds a copy the canvas may not read.
      const response = await fetch(url, { cache: "reload" });
      if (!response.ok) {
        throw new Error("Your photo couldn't be opened");
      }
      const image = await createImageBitmap(await response.blob());
      setEditing({ image, original: url, crop: me.user.photoCrop });
    });

  const savePhoto = (photo: Blob, photoCrop: Crop) =>
    void run(async () => {
      const { original } = editing!;
      const photoOriginalUrl =
        typeof original === "string"
          ? original
          : await uploadProfilePhoto({ ...api, photo: original, original: true });
      const photoUrl = await uploadProfilePhoto({ ...api, photo });
      await patchMe({ ...api, body: { photoUrl, photoOriginalUrl, photoCrop } });
      await Promise.all([refreshMe(), held.reload()]);
      setEditing(null);
      return "Photo saved";
    });

  const removePhoto = () =>
    void run(async () => {
      await patchMe({ ...api, body: { photoUrl: "" } });
      await Promise.all([refreshMe(), held.reload()]);
      return "Photo removed";
    });

  const chooseGravatar = () =>
    void run(async () => {
      await patchMe({ ...api, body: { useGravatar: true } });
      await Promise.all([refreshMe(), held.reload()]);
      return "Now using your Gravatar";
    });

  return (
    <>
      <PageHeader
        title="Profile"
        description={
          me.user.dietaryRestrictions === undefined
            ? "Welcome! Check your details, then save."
            : undefined
        }
      />

      <div className="max-w-xl space-y-6">
        <Panel title="Photo">
          <div className="flex flex-wrap items-center gap-4">
            <UserAvatar
              person={me.user}
              src={me.user.photoUrl}
              gravatar={gravatarFor(me.user)}
              className="size-16 text-2xl"
            />
            {gravatar ? (
              <img src={gravatar} alt="" hidden onLoad={() => setFoundGravatar(gravatar)} />
            ) : null}
            <Button outline disabled={busy} onClick={() => fileInput.current?.click()}>
              <Icon icon={faCamera} />
              {me.user.photoUrl ? "Change photo" : "Upload photo"}
            </Button>
            {me.user.photoUrl ? (
              <Button outline disabled={busy} onClick={editCrop}>
                <Icon icon={faCropSimple} />
                Edit crop
              </Button>
            ) : null}
            {me.user.photoUrl || showingGravatar ? (
              <Button outline disabled={busy} onClick={removePhoto}>
                Remove photo
              </Button>
            ) : null}
            {hasGravatar && !showingGravatar ? (
              <Button outline disabled={busy} onClick={chooseGravatar}>
                <img src={gravatar} alt="" className="size-5 rounded-full" />
                Use Gravatar
              </Button>
            ) : null}
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              aria-label="Profile photo"
              className="hidden"
              onChange={(event) => {
                void choosePhoto(event.target.files?.[0]);
                // So that choosing the same file again reopens the editor.
                event.target.value = "";
              }}
            />
          </div>
          {others.length > 0 ? (
            <div className="mt-4">
              <Subheading>Earlier photos</Subheading>
              <PhotoChoices photos={others} disabled={busy} onChoose={usePhoto} />
            </div>
          ) : null}
        </Panel>

        <Panel title="Details">
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (!nameError && !emailError && !phoneError && !dietaryMissing) {
                save();
              }
            }}
          >
            <FieldGroup>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <Label>First Name</Label>
                  <Input autoComplete="given-name" {...bind("firstName")} />
                </Field>
                <Field>
                  <Label>Last Name</Label>
                  <Input autoComplete="family-name" {...bind("lastName")} />
                </Field>
              </div>
              <Field>
                <Label>Display Name</Label>
                <Input
                  required
                  maxLength={40}
                  invalid={Boolean(nameError)}
                  {...bind("displayName")}
                />
                {nameError ? <ErrorMessage>{nameError}</ErrorMessage> : null}
              </Field>
              <Field>
                <Label>Email</Label>
                <Input
                  required
                  type="email"
                  autoComplete="email"
                  invalid={Boolean(emailError)}
                  {...bind("email")}
                />
                {emailError ? <ErrorMessage>{emailError}</ErrorMessage> : null}
              </Field>
              <PhoneField
                value={form.phone}
                saved={me.user.phone}
                onChange={(phone) => draft.set({ phone })}
              />
              <Field>
                <Label>Dietary restrictions</Label>
                <div data-slot="control" className="flex items-center gap-6">
                  <Input
                    disabled={noRestrictions}
                    invalid={dietaryMissing}
                    {...bind("dietaryRestrictions")}
                  />
                  <CheckboxField className="shrink-0">
                    <Checkbox
                      invalid={dietaryMissing}
                      checked={noRestrictions}
                      onChange={(checked) =>
                        draft.set({
                          noRestrictions: checked,
                          ...(checked ? { dietaryRestrictions: "" } : {})
                        })
                      }
                    />
                    <Label>None</Label>
                  </CheckboxField>
                </div>
                {dietaryMissing ? (
                  <ErrorMessage>Enter any restrictions, or check “None”.</ErrorMessage>
                ) : null}
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <Label>Pronouns</Label>
                  <Input {...bind("pronouns")} />
                </Field>
                <Field>
                  <Label>Instagram</Label>
                  <Input {...bind("instagram")} />
                </Field>
              </div>
              <div>
                <BioEditor
                  label="Bio (900 characters max)"
                  value={form.bio}
                  // The editor writes an empty box as an empty paragraph.
                  onChange={(bio) => draft.set({ bio: bio === "<p></p>" ? "" : bio })}
                />
              </div>
              <DraftNotice
                draft={draft}
                labels={{
                  firstName: "First Name",
                  lastName: "Last Name",
                  displayName: "Display Name",
                  email: "Email",
                  phone: "Phone",
                  pronouns: "Pronouns",
                  instagram: "Instagram",
                  bio: "Bio",
                  dietaryRestrictions: "Dietary restrictions"
                }}
                discard
              />
              <Button
                type="submit"
                disabled={
                  busy ||
                  !dirty ||
                  Boolean(nameError) ||
                  dietaryMissing ||
                  Boolean(emailError) ||
                  phoneError
                }
              >
                Save Profile
              </Button>
            </FieldGroup>
          </form>
        </Panel>
      </div>

      {editing ? (
        <PhotoEditor
          image={editing.image}
          start={editing.crop}
          busy={busy}
          onCancel={() => setEditing(null)}
          onSave={savePhoto}
        />
      ) : null}

      <FormDialog
        open={pending !== null}
        onClose={cancelEmailChange}
        title="Verify your new email"
        submitLabel="Verify Email"
        busy={busy}
        onSubmit={() =>
          void run(async () => {
            // A code works once, so a retry after a later failure must not resend it.
            if (!pending!.confirmed) {
              await confirmEmailChange({ code: pending!.code.trim() });
              setPending({ ...pending!, confirmed: true });
            }
            await finishEmailChange();
            return "Email address changed";
          })
        }
      >
        <Field>
          <Label>Email code</Label>
          <Input
            required
            autoComplete="one-time-code"
            value={pending?.code ?? ""}
            onChange={(e) => setPending({ confirmed: false, code: e.target.value })}
          />
        </Field>
      </FormDialog>
    </>
  );
}
