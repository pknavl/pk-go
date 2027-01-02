import { faCopy, faEnvelope, faPhone, faUser } from "@fortawesome/free-solid-svg-icons";
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import type { ReactNode } from "react";
import type { UserRecord } from "../lib/api";
import { formatPhone } from "../lib/contact";
import { Text } from "./catalyst/text";
import { useToast } from "./toast";
import { Icon, IconButton } from "./ui";

/** Someone's name, address and number, each ready to copy. */
export function ContactDetails({ user }: { user: UserRecord }) {
  const toast = useToast();
  const copy = (what: string, value: string) =>
    void navigator.clipboard.writeText(value).then(
      () => toast.success(`${what} copied`),
      () => toast.error(new Error(`The ${what.toLowerCase()} could not be copied`))
    );

  const line = (icon: IconDefinition, what: string, value: string, shown: ReactNode = value) => (
    <li className="flex items-center gap-2">
      <Icon icon={icon} className="w-4 shrink-0 text-zinc-500" />
      <span className="sr-only">{what}:</span>
      <span className="min-w-0 text-sm/6 break-all">{shown}</span>
      <IconButton aria-label={`Copy ${what.toLowerCase()}`} onClick={() => copy(what, value)}>
        <Icon icon={faCopy} />
      </IconButton>
    </li>
  );

  return (
    <div>
      <ul>
        {line(faUser, "Name", user.displayName)}
        {user.email
          ? line(
              faEnvelope,
              "Email",
              user.email,
              <a href={`mailto:${user.email}`} className="underline">
                {user.email}
              </a>
            )
          : null}
        {user.phone ? line(faPhone, "Phone", formatPhone(user.phone)) : null}
      </ul>
      {user.pronouns ? <Text>Pronouns: {user.pronouns}</Text> : null}
    </div>
  );
}
