import DOMPurify from "dompurify";

export function sanitizeBioHtml(value: string): string {
  return DOMPurify.sanitize(value, {
    ALLOWED_TAGS: ["p", "br", "strong", "em", "a", "ul", "ol", "li"],
    ALLOWED_ATTR: ["href", "target", "rel"]
  });
}
