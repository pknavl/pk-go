import { Checkbox, CheckboxField } from "./catalyst/checkbox";
import { Label } from "./catalyst/fieldset";

export function ShowArchived({
  checked,
  onChange
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <CheckboxField className="mb-6">
      <Checkbox checked={checked} onChange={onChange} />
      <Label>Show archived</Label>
    </CheckboxField>
  );
}
