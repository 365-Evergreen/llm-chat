import { Navigate, Route, Routes } from "react-router-dom";
import AppShell from "./layouts/AppShell";
import Home from "./pages/Home/Home";
import KnowledgeSources from "./pages/KnowledgeSources/KnowledgeSources";
import Library from "./pages/Library/Library";
import PageEditor from "./pages/PageEditor";
import SearchResults from "./pages/SearchResults/SearchResults";
import Workflows from "./pages/Workflows/Workflows";

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<Home />} />
        <Route path="workflow" element={<Workflows />} />
        <Route path="page-editor" element={<PageEditor />} />
        <Route path="page-editor/:id" element={<PageEditor />} />
        <Route path="library" element={<Library />} />
        <Route path="search" element={<SearchResults />} />
        <Route path="knowledge" element={<KnowledgeSources />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
