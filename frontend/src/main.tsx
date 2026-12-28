import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router";
import { App } from "./App";
import { initAppearance } from "./lib/appearance";
import { installPreloadRecovery } from "./lib/preloadRecovery";
import "./styles.css";

installPreloadRecovery();
initAppearance();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);
