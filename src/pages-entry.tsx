import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { StaticSoundsApp } from "./components/sounds/static-app";

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <StaticSoundsApp />
    </StrictMode>,
  );
}
