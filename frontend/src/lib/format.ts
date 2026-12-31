/** "rehearsal_1" -> "Rehearsal 1" */
export function label(value: string): string {
  const text = value.replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The session for the show itself goes by the show's name, not "event" like the whole. */
/** Where someone stands with signing in, which their record's status alone does not say. */
export function accountState(user: {
  status: string;
  authSubject?: string;
  invitedAt?: string;
}): string {
  if (user.status !== "active") {
    return user.status;
  }

  if (user.authSubject) {
    return "active";
  }

  return user.invitedAt ? "invited" : "pending";
}

export function sessionName(kind: string): string {
  return kind === "event" ? "PechaKucha Night" : label(kind);
}

export function compactJson(value: unknown): string {
  if (value == null) {
    return "—";
  }

  const text = JSON.stringify(value);
  return text.length > 120 ? `${text.slice(0, 117)}...` : text;
}

export function errorMessage(value: unknown): string {
  return value instanceof Error ? value.message : String(value);
}

export function isWebUrl(value: string | undefined): value is string {
  return /^https?:\/\//i.test(value ?? "");
}

/** "PechaKucha Night Asheville vol 1" as "PKN V1", for narrow places. Other names are kept. */
export function shortEventName(name: string): string {
  return name.replace(/^pecha ?kucha night(?: asheville)?,? vol(?:ume|\.)? *(\d+)$/i, "PKN V$1");
}
