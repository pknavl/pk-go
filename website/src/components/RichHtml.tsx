import clsx from "clsx";
import DOMPurify from "dompurify";

export function RichHtml({ html, className }: { html: string; className?: string }) {
  return (
    <div
      className={clsx("rich-text", className)}
      dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(html) }}
    />
  );
}
