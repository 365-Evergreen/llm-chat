import { useEffect } from "react";
import type { Content, JSONContent } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import "./PageEditor.css";

export type EditorContent = Content;

export interface PageEditorProps {
  content?: EditorContent;
  onSave?: (content: JSONContent) => void | Promise<void>;
  saving?: boolean;
}

const emptyDocument: JSONContent = {
  type: "doc",
  content: [{ type: "paragraph" }],
};

export function PageEditor({
  content: initialContent,
  onSave,
  saving = false,
}: PageEditorProps) {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [StarterKit],
    content: initialContent ?? emptyDocument,
  });

  useEffect(() => {
    if (editor && initialContent !== undefined) {
      editor.commands.setContent(initialContent);
    }
  }, [editor, initialContent]);

  const save = () => {
    if (editor && onSave) {
      void onSave(editor.getJSON());
    }
  };

  return (
    <div className="page-editor">
      <div className="page-editor__toolbar" role="toolbar" aria-label="Text formatting">
        <button
          type="button"
          aria-pressed={editor?.isActive("bold") ?? false}
          disabled={!editor}
          onClick={() => editor?.chain().focus().toggleBold().run()}
        >
          Bold
        </button>
        <button
          type="button"
          aria-pressed={editor?.isActive("italic") ?? false}
          disabled={!editor}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        >
          Italic
        </button>
        <button
          type="button"
          aria-pressed={editor?.isActive("heading", { level: 1 }) ?? false}
          disabled={!editor}
          onClick={() => editor?.chain().focus().toggleHeading({ level: 1 }).run()}
        >
          Heading 1
        </button>
        <button
          type="button"
          aria-pressed={editor?.isActive("heading", { level: 2 }) ?? false}
          disabled={!editor}
          onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
        >
          Heading 2
        </button>
        <button
          type="button"
          aria-pressed={editor?.isActive("bulletList") ?? false}
          disabled={!editor}
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
        >
          Bullet list
        </button>
        <button
          type="button"
          aria-pressed={editor?.isActive("orderedList") ?? false}
          disabled={!editor}
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
        >
          Ordered list
        </button>
      </div>
      <EditorContent editor={editor} className="page-editor__content" />
      {onSave && (
        <button
          type="button"
          className="page-editor__save"
          disabled={!editor || saving}
          onClick={save}
        >
          {saving ? "Saving..." : "Save page"}
        </button>
      )}
    </div>
  );
}
