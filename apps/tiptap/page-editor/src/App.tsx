import { PageEditor } from "./PageEditor";
import "./App.css";

export default function App() {
  return (
    <main className="editor-app">
      <h1>Content editor</h1>
      <p>Edit a rich-text document. The front door supplies the save handler.</p>
      <PageEditor />
    </main>
  );
}
