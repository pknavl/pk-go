import { faBold, faItalic, faLink, faLinkSlash } from "@fortawesome/free-solid-svg-icons";
import Link from "@tiptap/extension-link";
import { Markdown } from "@tiptap/markdown";
import { InputRule } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useRef, useState } from "react";
import { sanitizeBioHtml } from "../lib/sanitize";
import { Field, Label } from "./catalyst/fieldset";
import { Input } from "./catalyst/input";
import { Text } from "./catalyst/text";
import { FormDialog, Icon, IconButton } from "./ui";

/** Turns a typed [text](https://address) into a link. */
const MarkdownLink = Link.extend({
  addInputRules() {
    return [
      new InputRule({
        find: /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/,
        handler: ({ state, range, match }) => {
          const [, text, href] = match;
          state.tr.replaceWith(
            range.from,
            range.to,
            state.schema.text(text!, [this.type.create({ href })])
          );
        }
      })
    ];
  }
});

interface BioEditorProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Read only, as a disabled fieldset does not reach an editable box. */
  disabled?: boolean;
}

export function BioEditor({ label, value, onChange, disabled = false }: BioEditorProps) {
  const [href, setHref] = useState<string | null>(null);
  const pasteMarkdown = useRef<(text: string) => void>(undefined);
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: false,
        blockquote: false,
        code: false,
        codeBlock: false,
        horizontalRule: false,
        // Not among the tags shown or stored.
        strike: false,
        underline: false,
        link: false
      }),
      Markdown,
      MarkdownLink.configure({
        openOnClick: false,
        HTMLAttributes: { rel: "noreferrer noopener", target: "_blank" }
      })
    ],
    content: value,
    editorProps: {
      attributes: { "aria-label": label, role: "textbox" },
      // Plain text is read as Markdown; anything with formatting of its own is left alone.
      handlePaste: (_view, event) => {
        const data = event.clipboardData;
        const text = data?.getData("text/plain");
        if (!text || data?.types.includes("text/html")) {
          return false;
        }
        pasteMarkdown.current?.(text);
        return true;
      }
    },
    immediatelyRender: false,
    onUpdate({ editor: currentEditor }) {
      onChange(currentEditor.getHTML());
    }
  });

  // New data, or a discarded draft, changes what is in the box; typing already matches it.
  useEffect(() => {
    const blank = (html: string) => (html === "<p></p>" ? "" : html);
    if (editor && blank(editor.getHTML()) !== blank(value)) {
      editor.commands.setContent(value, { emitUpdate: false });
    }
  }, [editor, value]);

  useEffect(() => {
    editor?.setEditable(!disabled, false);
  }, [editor, disabled]);

  pasteMarkdown.current = (text) =>
    editor?.commands.insertContent(text, { contentType: "markdown" });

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
          <IconButton aria-label="Bold" onClick={() => editor?.chain().focus().toggleBold().run()}>
            <Icon icon={faBold} />
          </IconButton>
          <IconButton
            aria-label="Italic"
            onClick={() => editor?.chain().focus().toggleItalic().run()}
          >
            <Icon icon={faItalic} />
          </IconButton>
          <IconButton aria-label="Add link" onClick={() => setHref("")}>
            <Icon icon={faLink} />
          </IconButton>
          <IconButton
            aria-label="Remove link"
            onClick={() => editor?.chain().focus().unsetLink().run()}
          >
            <Icon icon={faLinkSlash} />
          </IconButton>
        </div>
        <EditorContent editor={editor} className="rich-text p-3 text-sm/6" />
      </div>
      <Text className="mt-2">Markdown supported</Text>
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
