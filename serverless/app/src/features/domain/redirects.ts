/*
 * Redirects are written as SquareSpace's URL mappings are, one to a line:
 *
 *   /apply -> https://example.org/form 301
 *   /tickets -> https://example.org/tickets 302
 *
 * CloudFront answers them, from a key-value store, with infra/terraform/main/redirects.js.
 * That function reads what storeEntries writes, so change the two together.
 */

export interface RedirectRule {
  from: string;
  to: string;
  status: 301 | 302;
}

/** Pages the website serves itself, which a redirect never takes over. */
const ownPages =
  /^\/(|about|be-a-presenter|sponsors|organizers|events|index\.html|logo\.svg|(assets|images)\/.*)$/;

const mapping = /^(\S+)\s*->\s*(\S+)\s+(301|302)$/;
const source = /^(\/[A-Za-z0-9._~%-]+)+$/;
/** A web or email address, or another page of this site, in printable ASCII. */
const target =
  /^(https?:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([/?#][!-~]*)?|mailto:[!-~]+@[!-~]+\.[!-~]+|\/(?![/\\])[!-~]*)$/i;

/** CloudFront takes values of up to 1 KB, and keys of up to 512 bytes. */
const TARGET_LIMIT = 900;
const SOURCE_LIMIT = 200;
export const MAPPINGS_LIMIT = 100_000;

const withoutTrailingSlash = (path: string) => path.replace(/(?!^)\/+$/, "");

function problemWith(from: string, to: string): string | undefined {
  if (!source.test(from) || from.length > SOURCE_LIMIT) {
    return "the old address must be a path such as /apply, without ?, & or #";
  }
  if (ownPages.test(from)) {
    return `${from} is a page of the website`;
  }
  if (!target.test(to) || to.length > TARGET_LIMIT) {
    return "the new address must be https://…, mailto:… or a page such as /about";
  }
  return withoutTrailingSlash(to) === from ? "it leads to itself" : undefined;
}

/** Reads the list, skipping blank lines and # comments. */
export function parseRedirects(text: string): { rules: RedirectRule[]; errors: string[] } {
  const rules: RedirectRule[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  text.split("\n").forEach((raw, index) => {
    const entry = raw.trim();
    if (!entry || entry.startsWith("#")) {
      return;
    }
    const line = index + 1;
    const match = mapping.exec(entry);
    if (!match) {
      errors.push(`Line ${line}: write it as /old -> /new 301 (or 302)`);
      return;
    }
    const from = withoutTrailingSlash(match[1]!);
    const to = match[2]!;
    const repeated = seen.has(from) ? `${from} is listed twice` : undefined;
    seen.add(from);
    const problem = problemWith(from, to) ?? repeated;
    if (problem) {
      errors.push(`Line ${line}: ${problem}`);
      return;
    }
    rules.push({ from, to, status: Number(match[3]) as 301 | 302 });
  });
  return { rules, errors };
}

/** What the key-value store holds: "status target" under each address. */
export function storeEntries(rules: RedirectRule[]): Map<string, string> {
  return new Map(rules.map(({ from, to, status }) => [from, `${status} ${to}`]));
}
