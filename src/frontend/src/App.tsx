import React from "react";
import MarbleRaceGame from "./components/MarbleRaceGame";

function App() {
  return (
    <div
      style={{
        width: "100vw",
        height: "100vh",
        overflow: "hidden",
        position: "relative",
      }}
      className="bg-background"
    >
      <MarbleRaceGame />
    </div>
  );
}

export default App;
