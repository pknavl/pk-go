import type { TaskAudience } from "../lib/tasks";
import { Field, Label } from "./catalyst/fieldset";
import { Select } from "./catalyst/select";

export function AudienceFilter({
  value,
  onChange
}: {
  value: TaskAudience;
  onChange: (value: TaskAudience) => void;
}) {
  return (
    <Field className="min-w-48">
      <Label>Show</Label>
      <Select value={value} onChange={(e) => onChange(e.target.value as TaskAudience)}>
        <option value="all">All tasks</option>
        <option value="organizer">Organizer tasks</option>
        <option value="presenter">Presenter tasks</option>
      </Select>
    </Field>
  );
}
