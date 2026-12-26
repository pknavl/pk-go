import { faBold, faItalic, faLink, faLinkSlash } from "@fortawesome/free-solid-svg-icons";
import Link from "@tiptap/extension-link";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useState } from "react";
import { sanitizeBioHtml } from "../lib/sanitize";
import { Button } from "./catalyst/button";
import { Field, Label } from "./catalyst/fieldset";
import { Input } from "./catalyst/input";
import { Text } from "./catalyst/text";
import { FormDialog, Icon } from "./ui";

interface BioEditorProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
}

export function BioEditor({ label, value, onChange }: BioEditorProps) {
  const [href, setHref] = useState<string | null>(null);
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
        HTMLAttributes: { rel: "noreferrer noopener", target: "_blank" }
      })
    ],
    content: value,
    editorProps: { attributes: { "aria-label": label, role: "textbox" } },
    immediatelyRender: false,
    onUpdate({ editor: currentEditor }) {
      onChange(currentEditor.getHTML());
    }
  });

  function applyLink() {
    if (href) {
      editor?.chain().focus().extendMarkRange("link").setLink({ href }).run();
    }
    setHref(null);
  }

  return (
    <div>
      <p className="text-base/6 font-medium sm:text-sm/6">{label}</p>
      <div className="mt-2 rounded-lg border border-zinc-950/10 dark:border-white/10">
        <div className="flex flex-wrap gap-1 border-b border-zinc-950/10 p-1 dark:border-white/10">
          <Button
            plain
            aria-label="Bold"
            onClick={() => editor?.chain().focus().toggleBold().run()}
          >
            <Icon icon={faBold} />
          </Button>
          <Button
            plain
            aria-label="Italic"
            onClick={() => editor?.chain().focus().toggleItalic().run()}
          >
            <Icon icon={faItalic} />
          </Button>
          <Button plain aria-label="Add link" onClick={() => setHref("")}>
            <Icon icon={faLink} />
          </Button>
          <Button
            plain
            aria-label="Remove link"
            onClick={() => editor?.chain().focus().unsetLink().run()}
          >
            <Icon icon={faLinkSlash} />
          </Button>
        </div>
        <EditorContent editor={editor} className="rich-text p-3 text-sm/6" />
      </div>
      <Text className="mt-4">Preview</Text>
      <div
        className="rich-text rounded-lg bg-zinc-950/2.5 p-3 text-sm/6 dark:bg-white/5"
        dangerouslySetInnerHTML={{ __html: sanitizeBioHtml(value) }}
      />
      <FormDialog
        open={href !== null}
        onClose={() => setHref(null)}
        title="Add link"
        submitLabel="Add link"
        busy={false}
        onSubmit={applyLink}
      >
        <Field>
          <Label>Link URL</Label>
          <Input type="url" required value={href ?? ""} onChange={(e) => setHref(e.target.value)} />
        </Field>
      </FormDialog>
    </div>
  );
}
