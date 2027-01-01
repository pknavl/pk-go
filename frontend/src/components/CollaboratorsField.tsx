import { Description, Field, Label } from "./catalyst/fieldset";
import { Input } from "./catalyst/input";

export const toCollaborators = (value: string) =>
  value
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);

export function CollaboratorsField({
  value,
  onChange
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field>
      <Label>Collaborators</Label>
      <Description>
        Organizations the night is put on with, separated by commas. Shown on the website.
      </Description>
      <Input value={value} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}
