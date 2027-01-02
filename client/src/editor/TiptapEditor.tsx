import styles from "./TiptapEditor.module.css";

import { TaskItem, TaskList } from "@tiptap/extension-list";
import { TextStyleKit } from "@tiptap/extension-text-style";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { MenuBar } from "./Menubar";
import CodeBlock from "@tiptap/extension-code-block";
import Audio from "@tiptap/extension-audio";
import Image from "@tiptap/extension-image";

const extensions = [
  TextStyleKit,
  StarterKit,
  TaskItem.configure({ nested: true }),
  TaskList.configure({}),
  CodeBlock.configure({
    languageClassPrefix: "language-",
    defaultLanguage: "plaintext",
  }),
  Audio.configure({
    controls: true,
  }),
  Image.configure({
    resize: {
      enabled: true,
      directions: ["top", "bottom", "left", "right"], // can be any direction or diagonal combination
      minWidth: 50,
      minHeight: 50,
      alwaysPreserveAspectRatio: true,
    },
  }),
];

export default () => {
  const editor = useEditor({
    extensions,
    content: `
<h2>
  Hi there,
</h2>
<p>
  this is a <em>basic</em> example of <strong>Tiptap</strong>. Sure, there are all kind of basic text styles you'd probably expect from a text editor. But wait until you see the lists:
</p>
<ul>
  <li>
    That's a bullet list with one …
  </li>
  <li>
    … or two list items.
  </li>
</ul>
<p>
  Isn't that great? And all of that is editable. But wait, there's more. Let's try a code block:
</p>
<pre><code class="language-css">body {
  display: none;
}</code></pre>
<p>
  I know, I know, this is impressive. It's only the tip of the iceberg though. Give it a try and click a little bit around. Don't forget to check the other examples too.
</p>
<blockquote>
  Wow, that's amazing. Good work, boy! 👏
  <br />
  — Mom
</blockquote>
`,
  });

  return (
    <>
      <MenuBar editor={editor} />
      <EditorContent className={styles.tiptap} editor={editor} />
    </>
  );
};
