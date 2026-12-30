import React from "react";
import ReactDOM from "react-dom/client";
import { HashRouter } from "react-router-dom";
import App from "./App";
import { initTheme } from "./lib/theme";
import { initMotionOrigin } from "./lib/motionOrigin";
import { ToastProvider } from "./components/Toast";
import "./styles/dasar.css";
import "./styles/esign.css";
import "./styles/alur.css";
import "./styles/tema.css";
import "./styles/lanjutan.css";
import "./styles/mobile.css";
import "@fontsource-variable/inter";
import "./styles/rapi.css";
import "./styles/tokens.css";
import "./styles/gelap.css";
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <HashRouter>
      <ToastProvider>
        <App />
      </ToastProvider>
    </HashRouter>
  </React.StrictMode>,
);

initTheme();
initMotionOrigin();
