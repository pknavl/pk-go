import { useState } from "react";
import { useSignedIn } from "../auth/AuthContext";
import { useResource } from "../hooks/useResource";
import { listVenues } from "../lib/api";
import { Field, Label } from "./catalyst/fieldset";
import { Select } from "./catalyst/select";
import { ErrorNotice } from "./ui";
import { VenueDialog } from "./VenueDialog";

const ADD = "__add__";

/** Picks a venue by name, with the option to add one on the spot. */
export function VenueField({
  label = "Venue",
  emptyLabel,
  value,
  onChange
}: {
  label?: string;
  emptyLabel: string;
  value: string;
  onChange: (name: string) => void;
}) {
  const { api } = useSignedIn();
  const resource = useResource(() => listVenues(api), "", { live: ["venues"] });
  const [adding, setAdding] = useState(false);
  const names = resource.data?.venues.map((venue) => venue.name) ?? [];
  // A name saved before the venue list existed stays selectable.
  const options = value && !names.includes(value) ? [value, ...names] : names;

  return (
    <>
      {resource.error ? (
        <ErrorNotice message={resource.error} onRetry={() => void resource.reload()} />
      ) : null}
      <Field>
        <Label>{label}</Label>
        <Select
          value={value}
          onChange={(e) => (e.target.value === ADD ? setAdding(true) : onChange(e.target.value))}
        >
          <option value="">{emptyLabel}</option>
          {options.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
          <option value={ADD}>Add new venue…</option>
        </Select>
      </Field>
      {adding ? (
        <VenueDialog
          onClose={() => setAdding(false)}
          onSaved={async (venue) => {
            onChange(venue.name);
            await resource.reload();
          }}
        />
      ) : null}
    </>
  );
}
