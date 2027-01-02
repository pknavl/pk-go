import { useState } from "react";
import { Field, Label } from "../../components/catalyst/fieldset";
import { Input } from "../../components/catalyst/input";
import { Text } from "../../components/catalyst/text";
import { FormDialog } from "../../components/ui";
import { isEmail } from "../../lib/contact";

/** Sends a confirmed presenter their invitation, asking for their address first if need be. */
export function InvitationDialog({
  name,
  email,
  invitedOn,
  busy,
  onClose,
  onSubmit
}: {
  name: string;
  /** Absent when there is none on record yet. */
  email?: string;
  /** When they were last sent one, if they were. */
  invitedOn?: string;
  busy: boolean;
  onClose: () => void;
  /** With the new address, if one was typed here. */
  onSubmit: (newEmail: string | undefined, send: boolean) => void;
}) {
  const [typed, setTyped] = useState("");
  const address = typed.trim().toLowerCase();

  if (email) {
    return (
      <FormDialog
        open
        onClose={onClose}
        title={invitedOn ? `Resend ${name}'s invitation?` : `Invite ${name}?`}
        submitLabel={invitedOn ? "Resend Invitation" : "Send Invitation"}
        busy={busy}
        onSubmit={() => onSubmit(undefined, true)}
      >
        <Text>
          {invitedOn ? `They were invited on ${invitedOn} and haven't signed up. ` : null}
          An invitation to PK GO will be emailed to {email}.
        </Text>
      </FormDialog>
    );
  }

  const save = (send: boolean) => {
    if (isEmail(address)) {
      onSubmit(address, send);
    }
  };

  return (
    <FormDialog
      open
      onClose={onClose}
      title={`Invite ${name}?`}
      submitLabel="Save and Send Invitation"
      secondary={{ label: "Save Without Sending", onClick: () => save(false) }}
      busy={busy || !isEmail(address)}
      onSubmit={() => save(true)}
    >
      <Text>
        They have no email address yet. This is the one they will sign in with, so check that it is
        theirs.
      </Text>
      <Field>
        <Label>Email</Label>
        <Input type="email" required value={typed} onChange={(e) => setTyped(e.target.value)} />
      </Field>
    </FormDialog>
  );
}
