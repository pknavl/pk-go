import type { ContactEntry } from "./api";

const outcomes: Record<string, string> = {
  presented: "Presented at",
  confirmed: "Confirmed for",
  invited: "Invited to",
  withdrew: "Withdrew from",
  considered: "Considered for"
};

/** "Invited to Vol. 3", for someone's record across events. */
export const historyLine = (item: ContactEntry["history"][number]) =>
  `${outcomes[item.outcome] ?? item.outcome} ${item.eventName}`;
