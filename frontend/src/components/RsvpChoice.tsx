import { faCheck, faQuestion, faXmark } from "@fortawesome/free-solid-svg-icons";
import * as Headless from "@headlessui/react";
import clsx from "clsx";
import { Icon } from "./ui";

// Tinted while nothing is chosen. Once something is, only that answer keeps its color.
const choices = [
  {
    value: "yes",
    name: "Yes",
    icon: faCheck,
    tinted:
      "border-green-600/30 bg-green-500/10 text-green-800 hover:bg-green-500/20 dark:text-green-300/80",
    chosen: "border-green-600 bg-green-600 text-white"
  },
  {
    value: "no",
    name: "No",
    icon: faXmark,
    tinted: "border-red-600/30 bg-red-500/10 text-red-800 hover:bg-red-500/20 dark:text-red-300/80",
    chosen: "border-red-600 bg-red-600 text-white"
  },
  {
    value: "maybe",
    name: "Maybe",
    icon: faQuestion,
    tinted:
      "border-yellow-600/30 bg-yellow-400/10 text-yellow-800 hover:bg-yellow-400/20 dark:text-yellow-200/80",
    chosen: "border-yellow-400 bg-yellow-400 text-zinc-950"
  }
];

const passedOver =
  "border-zinc-950/10 text-zinc-500 hover:bg-zinc-950/5 dark:border-white/10 dark:hover:bg-white/5";

export function RsvpChoice({
  label,
  value,
  onChange,
  disabled
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <Headless.Field disabled={disabled}>
      <Headless.Label className="text-base/6 font-medium select-none sm:text-sm/6">
        {label}
      </Headless.Label>
      <Headless.RadioGroup
        aria-label={label}
        value={value}
        onChange={onChange}
        disabled={disabled}
        className="mt-3 flex gap-2"
      >
        {choices.map((choice) => (
          <Headless.Radio
            key={choice.value}
            value={choice.value}
            className={clsx(
              "flex flex-1 cursor-pointer data-disabled:cursor-default items-center justify-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold data-focus:outline-2 data-focus:outline-offset-2 data-focus:outline-accent sm:max-w-32",
              value === choice.value ? choice.chosen : value ? passedOver : choice.tinted
            )}
          >
            <Icon icon={choice.icon} />
            {choice.name}
          </Headless.Radio>
        ))}
      </Headless.RadioGroup>
    </Headless.Field>
  );
}
