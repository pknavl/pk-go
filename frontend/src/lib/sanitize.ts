import DOMPurify from "dompurify";

/**
 * What the editor opens with. Text saved before it was formatted becomes paragraphs; the API
 * does the same for the website.
 */
export function toEditorHtml(value: string): string {
  if (!value.trim() || /^\s*<(p|ul|ol)\b[^>]*>/i.test(value)) {
    return value;
  }
  const text = value.replace(/\r\n?/g, "\n").trim();
  const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return escaped
    .split(/\n\s*\n/)
    .map((paragraph) => `<p>${paragraph.replace(/\n/g, "<br>")}</p>`)
    .join("");
}

export function sanitizeBioHtml(value: string): string {
  return DOMPurify.sanitize(value, {
    ALLOWED_TAGS: ["p", "br", "strong", "em", "a", "ul", "ol", "li"],
    ALLOWED_ATTR: ["href", "target", "rel"]
  });
}
