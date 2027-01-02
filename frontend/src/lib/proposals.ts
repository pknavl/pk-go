import type { ProposalHistoryEntry, ProposalRecord } from "./api";

export const proposalStatuses = {
  new: { label: "New", color: "amber" },
  in_conversation: { label: "In conversation", color: "blue" },
  accepted: { label: "Accepted", color: "green" },
  saved: { label: "Saved for later", color: "violet" },
  declined: { label: "Declined", color: "red" }
} as const;

export type ProposalStatus = keyof typeof proposalStatuses;

// The answers as the website's form words them.
export const heardFromLabels = {
  facebook: "Facebook",
  instagram: "Instagram",
  attended_event: "I attended an event.",
  know_organizer: "I know one of the organizers.",
  other: "Other"
};

export const imagesDeadlineLabels = {
  yes: "Yes, I can meet this deadline!",
  unsure:
    "I don't know for sure if I can meet this deadline, but I will let you know what I can do by when."
};

export const rehearsalLabels = {
  yes: "Yes, I will attend.",
  need_dates: "I have every intention of attending, but will need dates before I can confirm.",
  might_skip: "I might have to skip this one."
};

export function heardFrom(proposal: ProposalRecord): string {
  if (proposal.heardFrom === "other" && proposal.heardFromOther) {
    return `Other: ${proposal.heardFromOther}`;
  }

  return proposal.heardFrom ? heardFromLabels[proposal.heardFrom] : "—";
}

export const handledBy = (proposal: ProposalRecord) =>
  proposal.handledBy.map((person) => person.displayName).join(", ");

export function historyText({ by, status, assignees, tookItOn }: ProposalHistoryEntry): string {
  if (status) {
    return `${by}: ${proposalStatuses[status].label}`;
  }
  if (tookItOn) {
    return `${by} took it on`;
  }

  return assignees?.length ? `${by} gave it to ${assignees.join(", ")}` : `${by} unassigned it`;
}

/** Where the person's own page is. */
export function personHref(contact: { userId: string; status: string }): string {
  return `/${contact.status === "contact" ? "contacts" : "users"}/${contact.userId}`;
}
