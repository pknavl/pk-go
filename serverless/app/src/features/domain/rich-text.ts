/*
 * Formatted text as the app's editor writes it. The output is rebuilt from the tags allowed
 * here, so that nothing else in the input can reach a page.
 */
const allowed = new Set(["p", "br", "strong", "em", "a", "ul", "ol", "li"]);
const renamed: Record<string, string> = { b: "strong", i: "em" };
/** Elements whose contents are not text. */
const dropped = new Set(["script", "style"]);

const token =
  /<!--[\s\S]*?(?:-->|$)|<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:[^<>"']|"[^"]*"|'[^']*')*)>|[^<]+|</g;
const attribute = /([^\s"'=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

const escapeAngles = (text: string) => text.replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** Escapes text from HTML, leaving the entities already in it. */
const escapeText = (text: string) =>
  escapeAngles(text.replace(/&(?!(#\d+|#x[\da-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);)/g, "&amp;"));

/** Only web and email addresses, written out, so that no entity can make another kind. */
function linkTo(attributes: string): string | undefined {
  for (const [, name, double, single, bare] of attributes.matchAll(attribute)) {
    if (name!.toLowerCase() === "href") {
      const href = (double ?? single ?? bare ?? "").trim();
      return /^(https?:\/\/|mailto:)/i.test(href)
        ? escapeText(href).replace(/"/g, "&quot;")
        : undefined;
    }
  }
  return undefined;
}

export function sanitizeRichText(html: string): string {
  let out = "";
  const open: string[] = [];
  let skipping: string | undefined;
  for (const [whole, slash, rawName, attributes] of html.matchAll(token)) {
    const name = rawName?.toLowerCase();
    if (skipping) {
      if (slash && name === skipping) {
        skipping = undefined;
      }
    } else if (whole.startsWith("<!--")) {
      continue;
    } else if (!name) {
      out += escapeText(whole);
    } else if (dropped.has(name)) {
      skipping = slash ? undefined : name;
    } else {
      const tag = renamed[name] ?? name;
      if (!allowed.has(tag)) {
        continue;
      }
      if (tag === "br") {
        out += "<br>";
      } else if (slash) {
        const at = open.lastIndexOf(tag);
        while (at >= 0 && open.length > at) {
          out += `</${open.pop()}>`;
        }
      } else if (tag === "a") {
        const href = linkTo(attributes ?? "");
        if (href) {
          open.push(tag);
          out += `<a href="${href}" target="_blank" rel="noreferrer noopener">`;
        }
      } else {
        open.push(tag);
        out += `<${tag}>`;
      }
    }
  }
  while (open.length > 0) {
    out += `</${open.pop()}>`;
  }
  return out;
}

/** Blank lines part paragraphs, and other line breaks are kept. */
function fromPlainText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .trim()
    .split(/\n\s*\n/)
    .map(
      (paragraph) =>
        `<p>${escapeAngles(paragraph.replace(/&/g, "&amp;")).replace(/\n/g, "<br>")}</p>`
    )
    .join("");
}

/**
 * What is stored or published for a formatted field, which may hold HTML or, from before it was
 * formatted, plain text. Nothing at all if there are no words in it.
 */
export function richText(value: string | undefined): string | undefined {
  if (!value?.trim()) {
    return undefined;
  }
  const html = /^\s*<(p|ul|ol)\b[^>]*>/i.test(value)
    ? sanitizeRichText(value)
    : fromPlainText(value);
  // Every "<" left is one of our own tags, so words are whatever follows a ">".
  return />[^<]*[^<\s]/.test(html) ? html : undefined;
}
