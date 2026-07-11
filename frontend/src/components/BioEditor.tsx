import DOMPurify from "dompurify";
import Link from "@tiptap/extension-link";
import StarterKit from "@tiptap/starter-kit";
import { EditorContent, useEditor } from "@tiptap/react";

interface BioEditorProps {
  value: string;
  onChange: (value: string) => void;
}

export function sanitizeBioHtml(value: string): string {
  return DOMPurify.sanitize(value, {
    ALLOWED_TAGS: ["p", "br", "strong", "em", "a", "ul", "ol", "li"],
    ALLOWED_ATTR: ["href", "target", "rel"]
  });
}

export function BioEditor({ value, onChange }: BioEditorProps) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: false,
        blockquote: false,
        code: false,
        codeBlock: false,
        horizontalRule: false,
        link: false
      }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          rel: "noreferrer noopener",
          target: "_blank"
        }
      })
    ],
    content: value,
    immediatelyRender: false,
    onUpdate({ editor: currentEditor }) {
      onChange(currentEditor.getHTML());
    }
  });

  return (
    <div className="bio-editor stack">
      <div className="row">
        <button
          type="button"
          className="secondary"
          onClick={() => editor?.chain().focus().toggleBold().run()}
        >
          Bold
        </button>
        <button
          type="button"
          className="secondary"
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        >
          Italic
        </button>
        <button
          type="button"
          className="secondary"
          onClick={() => {
            const href = window.prompt("Link URL");
            if (!href) {
              return;
            }

            editor?.chain().focus().extendMarkRange("link").setLink({ href }).run();
          }}
        >
          Link
        </button>
        <button
          type="button"
          className="secondary"
          onClick={() => editor?.chain().focus().unsetLink().run()}
        >
          Clear Link
        </button>
      </div>
      <EditorContent editor={editor} className="rich-editor-surface" />
      <div className="meta-block">
        <p className="meta">Preview</p>
        <div
          className="rich-preview"
          dangerouslySetInnerHTML={{ __html: sanitizeBioHtml(value) }}
        />
      </div>
    </div>
  );
}
