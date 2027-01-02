import { useSignedIn } from "../../auth/AuthContext";
import { Text } from "../../components/catalyst/text";
import { FormDialog } from "../../components/ui";
import { useResource } from "../../hooks/useResource";
import { getUserAccount } from "../../lib/api";

/** Says what confirming someone will send them, before it is done. */
export function ConfirmPresenterDialog({
  name,
  email,
  userId,
  deactivated,
  onClose,
  onConfirm
}: {
  name: string;
  email?: string;
  /** Absent for someone not on record yet. */
  userId?: string;
  deactivated?: boolean;
  onClose: () => void;
  onConfirm: (sendInvitation: boolean) => void;
}) {
  const { api } = useSignedIn();
  const account = useResource(async () =>
    userId && email ? getUserAccount({ ...api, userId }) : null
  );
  // Someone who has not finished signing up is sent the invitation again.
  const signedUp = Boolean(account.data?.user?.authSubject);

  const canInvite = Boolean(email) && !deactivated && !signedUp;

  return (
    <FormDialog
      open
      onClose={onClose}
      title={`Confirm ${name}?`}
      submitLabel={canInvite ? "Confirm and Send Invitation" : "Confirm Presenter"}
      secondary={
        canInvite
          ? { label: "Confirm Without Sending", onClick: () => onConfirm(false) }
          : undefined
      }
      busy={account.loading}
      onSubmit={() => onConfirm(canInvite)}
    >
      <Text>
        {deactivated
          ? `${name} is deactivated, so no invitation will be emailed. An admin can reactivate them.`
          : !email
            ? `${name} has no email address yet. A task will be added to get one, and you can send the invitation once it is added.`
            : signedUp
              ? `${name} already has an account, so no invitation will be emailed.`
              : `${name} can be emailed an invitation at ${email}, now or later.`}
      </Text>
    </FormDialog>
  );
}
