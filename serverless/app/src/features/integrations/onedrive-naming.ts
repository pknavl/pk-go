export interface NameParts {
  firstName: string;
  lastName?: string;
}

/**
 * OneDrive rejects these characters in item names; strip them and collapse
 * whitespace so generated names are always valid.
 */
function sanitizeNamePart(value: string): string {
  return value
    .replace(/["*:<>?/\\|#%]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function splitDisplayName(displayName: string): NameParts {
  const cleaned = sanitizeNamePart(displayName);
  const tokens = cleaned.split(" ").filter(Boolean);
  if (tokens.length === 0) {
    return { firstName: "Presenter" };
  }
  if (tokens.length === 1) {
    return { firstName: tokens[0]! };
  }
  return {
    firstName: tokens[0]!,
    lastName: tokens[tokens.length - 1]!
  };
}

export function eventVolumeLabel(event: { volumeNumber?: number; slug: string }): string {
  if (typeof event.volumeNumber === "number") {
    return `v${event.volumeNumber}`;
  }
  const slug = sanitizeNamePart(event.slug).replace(/\s+/g, "-");
  return slug.length > 0 ? slug : "event";
}

/**
 * Naming convention: PechaKucha-v{volume}-{firstName}.pptx
 * - conflict: append the last-name initial after the first name
 * - still a conflict: use -{lastName} instead of the initial
 * - identical full names: append a numeric suffix as a last resort
 */
export function presentationFileName(input: {
  volumeLabel: string;
  displayName: string;
  existingNames: string[];
}): string {
  const { firstName, lastName } = splitDisplayName(input.displayName);
  const taken = new Set(input.existingNames.map((name) => name.trim().toLowerCase()));
  const isTaken = (name: string) => taken.has(name.toLowerCase());
  const build = (suffix: string) =>
    `PechaKucha-${input.volumeLabel}-${sanitizeNamePart(suffix)}.pptx`;

  const candidates = [build(firstName)];
  if (lastName) {
    candidates.push(build(`${firstName}${lastName[0]!.toUpperCase()}`));
    candidates.push(build(`${firstName}-${lastName}`));
  }

  for (const candidate of candidates) {
    if (!isTaken(candidate)) {
      return candidate;
    }
  }

  const base = candidates[candidates.length - 1]!.replace(/\.pptx$/i, "");
  let counter = 2;
  while (isTaken(`${base}-${counter}.pptx`)) {
    counter += 1;
  }
  return `${base}-${counter}.pptx`;
}
