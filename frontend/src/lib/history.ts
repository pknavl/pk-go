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

export const hasPresented = (history: ContactEntry["history"]) =>
  history.some((item) => item.outcome === "presented");

/** One line for a whole record, which is listed oldest first. */
export function historySummary(history: ContactEntry["history"]) {
  const presented = history.filter((item) => item.outcome === "presented");
  if (presented.length > 1) {
    return `Presented ${presented.length} times, latest ${presented.at(-1)!.eventName}`;
  }

  const latest = presented[0] ?? history.at(-1);
  if (!latest) {
    return "—";
  }
  return history.length === 1
    ? historyLine(latest)
    : `${historyLine(latest)}, and ${history.length - 1} more`;
}
