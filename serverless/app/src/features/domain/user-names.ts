import { badRequest, conflict } from "../../shared/app-error";
import type { AppRepository } from "../data/repository";

/** Short enough to sit in a table or a menu. */
export const DISPLAY_NAME_LIMIT = 40;

export function cleanDisplayName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

async function isTaken(
  repository: AppRepository,
  name: string,
  exceptUserId?: string
): Promise<boolean> {
  const owner = await repository.findUserByDisplayName(name);
  return Boolean(owner) && owner!.userId !== exceptUserId;
}

/** For a name somebody chose: it must not belong to anyone else. */
export async function claimDisplayName(
  repository: AppRepository,
  name: string,
  exceptUserId?: string
): Promise<string> {
  const cleaned = cleanDisplayName(name);
  if (cleaned.length > DISPLAY_NAME_LIMIT) {
    throw badRequest(
      "VALIDATION_FAILED",
      `Display names can be at most ${DISPLAY_NAME_LIMIT} characters`
    );
  }
  if (await isTaken(repository, cleaned, exceptUserId)) {
    throw conflict("DISPLAY_NAME_TAKEN", `The display name '${cleaned}' is already taken`);
  }

  return cleaned;
}

/** For a generated default: add a number until it is unused. */
export async function availableDisplayName(
  repository: AppRepository,
  base: string,
  exceptUserId?: string
): Promise<string> {
  const cleaned = cleanDisplayName(base);
  const shortened = (tail: string) =>
    `${cleaned.slice(0, DISPLAY_NAME_LIMIT - tail.length).trimEnd()}${tail}`;
  let candidate = shortened("");
  for (let suffix = 2; await isTaken(repository, candidate, exceptUserId); suffix += 1) {
    candidate = shortened(` ${suffix}`);
  }

  return candidate;
}
