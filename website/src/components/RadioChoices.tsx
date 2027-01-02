import { Radio, RadioGroup } from "@headlessui/react";
import { ReactNode, useId } from "react";
import { Field, Fieldset, Label, Legend } from "./catalyst/fieldset";

/** One choice from a few, laid out as Catalyst's radio fields are. */
export function RadioChoices({
  legend,
  description,
  error,
  name,
  value,
  onChange,
  choices,
  children
}: {
  legend: string;
  description?: string;
  error?: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  choices: Record<string, string>;
  /** Anything more a choice asks for. */
  children?: ReactNode;
}) {
  // Headless UI describes only fields, so a group's texts are tied to it by hand.
  const id = useId();
  const describedBy = [description && `${id}-description`, error && `${id}-error`]
    .filter(Boolean)
    .join(" ");

  return (
    <Fieldset>
      <Legend>{legend}</Legend>
      {description ? (
        <p
          id={`${id}-description`}
          className="mt-1 text-base/6 text-zinc-500 sm:text-sm/6 dark:text-zinc-400"
        >
          {description}
        </p>
      ) : null}
      <RadioGroup
        name={name}
        value={value}
        onChange={onChange}
        aria-describedby={describedBy || undefined}
        className="mt-3 space-y-3"
      >
        {Object.entries(choices).map(([choice, text]) => (
          <Field key={choice} className="flex items-start gap-3">
            <Radio
              value={choice}
              className="group mt-1 flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-zinc-950/20 bg-white focus:outline-hidden data-checked:border-yellow-500 data-checked:bg-yellow-400 data-focus:outline-2 data-focus:outline-offset-2 data-focus:outline-accent sm:size-4 dark:border-white/20 dark:bg-white/5 dark:data-checked:bg-yellow-400"
            >
              <span className="size-2 rounded-full bg-zinc-950 opacity-0 group-data-checked:opacity-100 sm:size-1.5" />
            </Radio>
            <Label className="cursor-pointer">{text}</Label>
          </Field>
        ))}
      </RadioGroup>
      {children}
      {error ? (
        <p id={`${id}-error`} className="mt-3 text-base/6 text-red-600 sm:text-sm/6">
          {error}
        </p>
      ) : null}
    </Fieldset>
  );
}
