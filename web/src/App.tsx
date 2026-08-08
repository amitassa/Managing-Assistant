import { useState } from "react";
import { ProjectList } from "./components/ProjectList";
import { ProjectDetail } from "./components/ProjectDetail";

function App() {
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);

  return (
    <main className="app">
      {selectedProjectId === null ? (
        <ProjectList onSelect={setSelectedProjectId} />
      ) : (
        <ProjectDetail projectId={selectedProjectId} onBack={() => setSelectedProjectId(null)} />
      )}
    </main>
  );
}

export default App;
