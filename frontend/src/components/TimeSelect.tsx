import { Select } from "./catalyst/select";

const pad = (value: number) => String(value).padStart(2, "0");

/** Every quarter hour as HH:mm, from 6am so that evening times aren't at the far end. */
const QUARTER_HOURS = Array.from({ length: 96 }, (_, index) => {
  const minutes = (6 * 60 + index * 15) % (24 * 60);
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
});

const describe = (time: string) =>
  new Date(`2000-01-01T${time}`).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit"
  });

export function TimeSelect({
  value,
  onChange
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  // A time saved before this list existed stays selectable.
  const times = !value || QUARTER_HOURS.includes(value) ? QUARTER_HOURS : [value, ...QUARTER_HOURS];

  return (
    <Select value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">—</option>
      {times.map((time) => (
        <option key={time} value={time}>
          {describe(time)}
        </option>
      ))}
    </Select>
  );
}
