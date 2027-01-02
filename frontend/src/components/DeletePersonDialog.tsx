import { Text } from "./catalyst/text";
import { FormDialog } from "./ui";

export function DeletePersonDialog({
  name,
  busy,
  onClose,
  onDelete
}: {
  /** Who is about to be deleted, while the dialog is open. */
  name: string | undefined;
  busy: boolean;
  onClose: () => void;
  onDelete: () => void;
}) {
  return (
    <FormDialog
      open={name !== undefined}
      onClose={onClose}
      title={`Delete ${name}?`}
      submitLabel="Delete Permanently"
      busy={busy}
      onSubmit={onDelete}
    >
      <Text>
        Their details, notes, event invitations, proposals and any sign-in account are removed. This
        can't be undone.
      </Text>
    </FormDialog>
  );
}
