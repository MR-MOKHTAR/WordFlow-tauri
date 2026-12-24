import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import "./stores/appearance";
import "./components/i18next/i18n";
import App from "./App";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
