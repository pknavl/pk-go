/*
 * The redirects screen's rows, and the checks it makes before saving. The API makes the same
 * checks (serverless/app/src/features/domain/redirects.ts), so change the two together.
 */
export interface Redirect {
  from: string;
  to: string;
  temporary: boolean;
}

const ownPages =
  /^\/(|about|be-a-presenter|sponsors|organizers|events|index\.html|logo\.svg|(assets|images)\/.*)$/;
const source = /^(\/[A-Za-z0-9._~%-]+)+$/;
const target =
  /^(https?:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([/?#][!-~]*)?|mailto:[!-~]+@[!-~]+\.[!-~]+|\/(?![/\\])[!-~]*)$/i;

const withoutTrailingSlash = (path: string) => path.replace(/(?!^)\/+$/, "");

export const isBlank = ({ from, to }: Redirect) => !from.trim() && !to.trim();

function fromProblem(from: string): string | undefined {
  if (!from) {
    return "Enter the address to redirect";
  }
  if (!source.test(from) || from.length > 200) {
    return "Use a path such as /apply, without spaces, ?, & or #";
  }
  return ownPages.test(from) ? "That is a page of the website" : undefined;
}

function toProblem(from: string, to: string): string | undefined {
  if (!to) {
    return "Enter where it goes";
  }
  if (!target.test(to) || to.length > 900) {
    return "Use https://…, mailto:… or a page such as /about";
  }
  return withoutTrailingSlash(to) === from ? "It leads to itself" : undefined;
}

/** What is wrong with each row's two fields. Blank rows have nothing wrong with them. */
export function redirectProblems(rows: Redirect[]): { from?: string; to?: string }[] {
  const seen = new Set<string>();
  return rows.map((row) => {
    if (isBlank(row)) {
      return {};
    }
    const from = withoutTrailingSlash(row.from.trim());
    const repeated = seen.has(from) ? "This address is already listed above" : undefined;
    seen.add(from);
    return { from: fromProblem(from) ?? repeated, to: toProblem(from, row.to.trim()) };
  });
}

/** Reads the saved list, which has one `/from -> to 301` to a line. */
export function fromMappings(mappings: string): Redirect[] {
  return mappings.split("\n").flatMap((line) => {
    const match = /^\s*(\S+)\s*->\s*(\S+)\s+(301|302)\s*$/.exec(line);
    return match ? [{ from: match[1]!, to: match[2]!, temporary: match[3] === "302" }] : [];
  });
}

export function toMappings(rows: Redirect[]): string {
  return rows
    .filter((row) => !isBlank(row))
    .map(({ from, to, temporary }) => `${from.trim()} -> ${to.trim()} ${temporary ? "302" : "301"}`)
    .join("\n");
}
