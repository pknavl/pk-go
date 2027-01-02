import { badRequest } from "../../shared/app-error";
import { assertEnumValue, optionalRecord } from "../../shared/validation";
import { requireEmail } from "./contact";
import { heardFromChoices, imagesDeadlineChoices, rehearsalChoices, type Proposal } from "./types";

// The website's form limits its fields to the same lengths.
export const proposalLimits = {
  name: 100,
  occupation: 150,
  company: 150,
  phone: 40,
  heardFromOther: 200,
  title: 150,
  topic: 3000,
  takeaway: 3000
} as const;

export type ProposalAnswers = Omit<
  Proposal,
  "proposalId" | "userId" | "status" | "taskId" | "submittedAt" | "updatedAt"
>;

/** Text from a stranger: no control characters, and line breaks only where a field takes them. */
function text(
  payload: Record<string, unknown>,
  field: keyof typeof proposalLimits,
  label: string,
  options: { required?: boolean; multiline?: boolean } = {}
): string | undefined {
  const value = payload[field] ?? "";
  if (typeof value !== "string") {
    throw badRequest("VALIDATION_FAILED", `${label} must be text`);
  }

  const cleaned = (
    options.multiline
      ? value.replace(/\r\n?/g, "\n").replace(/[^\P{Cc}\n\t]/gu, "")
      : value.replace(/[\p{Cc}\s]+/gu, " ")
  ).trim();
  if (!cleaned) {
    if (options.required) {
      throw badRequest("VALIDATION_FAILED", `${label} is required`);
    }
    return undefined;
  }
  if (cleaned.length > proposalLimits[field]) {
    throw badRequest(
      "VALIDATION_FAILED",
      `${label} can be at most ${proposalLimits[field]} characters`
    );
  }

  return cleaned;
}

export function parseProposalAnswers(body: unknown): ProposalAnswers {
  const payload = optionalRecord(body, "body") ?? {};
  const required = { required: true };

  const phone = text(payload, "phone", "Phone", required)!;
  if (phone.replace(/\D/g, "").length < 7 || /[^\d\s().+\-/x]/i.test(phone)) {
    throw badRequest("VALIDATION_FAILED", "Enter a phone number");
  }
  const heardFrom = payload.heardFrom
    ? assertEnumValue(payload.heardFrom, "heardFrom", heardFromChoices)
    : undefined;

  return {
    name: text(payload, "name", "Name", required)!,
    occupation: text(payload, "occupation", "What you do"),
    company: text(payload, "company", "Company or group name"),
    email: requireEmail(payload.email),
    phone,
    heardFrom,
    heardFromOther:
      heardFrom === "other" ? text(payload, "heardFromOther", "How you heard about us") : undefined,
    title: text(payload, "title", "Presentation title", required)!,
    topic: text(payload, "topic", "Topic", { multiline: true }),
    takeaway: text(payload, "takeaway", "What's the point", { ...required, multiline: true })!,
    imagesDeadline: assertEnumValue(
      payload.imagesDeadline,
      "imagesDeadline",
      imagesDeadlineChoices
    ),
    rehearsals: assertEnumValue(payload.rehearsals, "rehearsals", rehearsalChoices)
  };
}
