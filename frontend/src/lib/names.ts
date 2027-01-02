/*
 * Reads a first and last name out of a display name, only where it is plainly two names. The same
 * as serverless/app/src/features/domain/person-names.ts, so change the two together.
 */

/** Capitalized, allowing O'Brien, Smith-Jones and McDonald. Initials and ALL CAPS don't count. */
const namePattern = /^\p{Lu}\p{Ll}*(?:['’-]?\p{Lu}\p{Ll}+)*$/u;

/** Titles, suffixes and the words of stage and group names. */
const notNames = new Set(
  (
    "mr mrs ms mx miss dr rev fr sr jr sir dame prof st saint the and dj mc lil big " +
    "ii iii iv phd md mbe esq inc llc co band club team crew group collective studio studios " +
    "project company arts art design music family unnamed"
  ).split(" ")
);

export function splitDisplayName(
  displayName: string
): { firstName: string; lastName: string } | undefined {
  const words = displayName.trim().split(/\s+/);
  const named = (word: string) =>
    [...word].length > 1 && namePattern.test(word) && !notNames.has(word.toLowerCase());

  return words.length === 2 && words.every(named)
    ? { firstName: words[0]!, lastName: words[1]! }
    : undefined;
}
