import type { Directory } from "../hooks/useDirectory";
import type { OffsetUnit, TriggerType } from "../lib/api";
import {
  Audience,
  dueChoices,
  isAfterType,
  isBeforeType,
  Schedule,
  triggerTypeNames
} from "../lib/triggers";
import { Checkbox, CheckboxField, CheckboxGroup } from "./catalyst/checkbox";
import { Field, Fieldset, Label, Legend } from "./catalyst/fieldset";
import { Input } from "./catalyst/input";
import { Select } from "./catalyst/select";

function OffsetFields({
  name,
  least,
  amount,
  unit,
  onChange
}: {
  name: string;
  least: number;
  amount: string;
  unit: OffsetUnit;
  onChange: (amount: string, unit: OffsetUnit) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-4">
      <Field>
        <Label>{name}</Label>
        <Input
          type="number"
          required
          min={least}
          step={1}
          value={amount}
          onChange={(e) => onChange(e.target.value, unit)}
        />
      </Field>
      <Field>
        <Label>
          <span className="sr-only">{name}, </span>Unit
        </Label>
        <Select value={unit} onChange={(e) => onChange(amount, e.target.value as OffsetUnit)}>
          <option value="hours">Hours</option>
          <option value="days">Days</option>
        </Select>
      </Field>
    </div>
  );
}

/** When a triggered task is made, when it is due and who gets it. */
export function TriggerFields({
  value,
  onChange,
  directory
}: {
  value: Schedule;
  onChange: (value: Schedule) => void;
  directory: Pick<Directory, "organizerIds" | "nameFor">;
}) {
  const set = (change: Partial<Schedule>) => onChange({ ...value, ...change });
  // Someone already named stays listed even if no longer an organizer, so they can be removed.
  const people = [...new Set([...directory.organizerIds, ...value.assigneeIds])];

  function setType(type: TriggerType) {
    const allowed = dueChoices(type).some((choice) => choice.value === value.dueBase);
    // "After" starts at the moment it ends; "before" needs some time ahead.
    const offset =
      isAfterType(type) && !isAfterType(value.type)
        ? { amount: "0", unit: "hours" as const }
        : isBeforeType(type) && value.amount === "0"
          ? { amount: "7", unit: "days" as const }
          : {};
    set({ type, dueBase: allowed ? value.dueBase : "", ...offset });
  }

  return (
    <>
      <Field>
        <Label>Trigger</Label>
        <Select value={value.type} onChange={(e) => setType(e.target.value as TriggerType)}>
          {Object.entries(triggerTypeNames).map(([type, name]) => (
            <option key={type} value={type}>
              {name}
            </option>
          ))}
        </Select>
      </Field>
      {isBeforeType(value.type) || isAfterType(value.type) ? (
        <OffsetFields
          name={isBeforeType(value.type) ? "How long before" : "How long after"}
          least={isBeforeType(value.type) ? 1 : 0}
          amount={value.amount}
          unit={value.unit}
          onChange={(amount, unit) => set({ amount, unit })}
        />
      ) : null}
      <Field>
        <Label>Due</Label>
        <Select
          value={value.dueBase}
          onChange={(e) => set({ dueBase: e.target.value as Schedule["dueBase"] })}
        >
          <option value="">No due date</option>
          {dueChoices(value.type).map((choice) => (
            <option key={choice.value} value={choice.value}>
              {choice.name}
            </option>
          ))}
        </Select>
      </Field>
      {value.dueBase ? (
        <OffsetFields
          name="Due offset"
          least={0}
          amount={value.dueAmount}
          unit={value.dueUnit}
          onChange={(dueAmount, dueUnit) => set({ dueAmount, dueUnit })}
        />
      ) : null}
      <Field>
        <Label>Assign to</Label>
        <Select
          value={value.audience}
          onChange={(e) => set({ audience: e.target.value as Audience })}
        >
          <option value="claimable">Claimable by organizers</option>
          <option value="assigned">Specific people</option>
          <option value="presenters">Each confirmed presenter</option>
          <option value="organizers">Each organizer</option>
        </Select>
      </Field>
      {value.audience === "assigned" ? (
        <Fieldset>
          <Legend>Assignees</Legend>
          <CheckboxGroup>
            {people.map((userId) => (
              <CheckboxField key={userId}>
                <Checkbox
                  checked={value.assigneeIds.includes(userId)}
                  onChange={(checked) =>
                    set({
                      assigneeIds: checked
                        ? [...value.assigneeIds, userId]
                        : value.assigneeIds.filter((id) => id !== userId)
                    })
                  }
                />
                <Label>{directory.nameFor(userId)}</Label>
              </CheckboxField>
            ))}
          </CheckboxGroup>
        </Fieldset>
      ) : null}
    </>
  );
}
