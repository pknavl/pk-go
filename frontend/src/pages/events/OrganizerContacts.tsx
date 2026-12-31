import { faPlus, faXmark } from "@fortawesome/free-solid-svg-icons";
import {
  Dropdown,
  DropdownButton,
  DropdownItem,
  DropdownLabel,
  DropdownMenu
} from "../../components/catalyst/dropdown";
import { Icon } from "../../components/ui";
import { People } from "../../components/People";
import type { UserRecord } from "../../lib/api";

/** The organizers looking after someone, as their pictures, with a "+" for adding more. */
export function OrganizerContacts({
  selected,
  organizerIds,
  users,
  nameFor,
  onChange
}: {
  selected: string[];
  /** Everyone who can be added. */
  organizerIds: string[];
  users: UserRecord[];
  nameFor: (userId: string) => string;
  onChange: (selected: string[]) => void;
}) {
  const others = organizerIds.filter((userId) => !selected.includes(userId));

  return (
    <fieldset>
      <legend className="text-base/6 font-medium sm:text-sm/6">Organizer contact(s)</legend>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        {selected.map((userId) => (
          <span key={userId} className="relative [&_[data-slot=avatar]]:size-10">
            <People userIds={[userId]} users={users} />
            <button
              type="button"
              aria-label={`Remove ${nameFor(userId)}`}
              className="absolute -top-1.5 -right-1.5 grid size-5 cursor-pointer place-items-center rounded-full bg-zinc-700 text-[0.65rem] text-white ring-2 ring-white hover:bg-zinc-950 dark:ring-zinc-900"
              onClick={() => onChange(selected.filter((id) => id !== userId))}
            >
              <Icon icon={faXmark} />
            </button>
          </span>
        ))}
        {others.length > 0 ? (
          <Dropdown>
            <DropdownButton
              as="button"
              type="button"
              aria-label="Add organizer contact"
              className="grid size-10 cursor-pointer place-items-center rounded-full border-2 border-dashed border-zinc-950/20 text-zinc-500 hover:border-zinc-950/40 hover:text-zinc-950 dark:border-white/20 dark:hover:border-white/40 dark:hover:text-white"
            >
              <Icon icon={faPlus} />
            </DropdownButton>
            <DropdownMenu anchor="bottom start" className="z-50">
              {others.map((userId) => (
                <DropdownItem key={userId} onClick={() => onChange([...selected, userId])}>
                  <DropdownLabel>{nameFor(userId)}</DropdownLabel>
                </DropdownItem>
              ))}
            </DropdownMenu>
          </Dropdown>
        ) : null}
      </div>
    </fieldset>
  );
}
