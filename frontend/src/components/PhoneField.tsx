import { formatPhone, isPhone } from "../lib/contact";
import { ErrorMessage, Field, Label } from "./catalyst/fieldset";
import { Input } from "./catalyst/input";

/** Whether a typed number can be saved. Blank is allowed, as is one saved earlier. */
export function isAcceptablePhone(value: string, saved = ""): boolean {
  return !value.trim() || value === formatPhone(saved) || isPhone(value);
}

/** A North American phone number, tidied to 828-555-0123 when the field is left. */
export function PhoneField({
  value,
  saved,
  onChange
}: {
  value: string;
  saved?: string;
  onChange: (value: string) => void;
}) {
  const invalid = !isAcceptablePhone(value, saved);

  return (
    <Field>
      <Label>Phone</Label>
      <Input
        type="tel"
        autoComplete="tel-national"
        placeholder="828-555-0123"
        invalid={invalid}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={() => onChange(formatPhone(value))}
      />
      {invalid ? <ErrorMessage>Enter a 10-digit phone number.</ErrorMessage> : null}
    </Field>
  );
}
