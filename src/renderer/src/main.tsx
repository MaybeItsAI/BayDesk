import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/noto-sans-sc";
import "@fontsource-variable/noto-serif-sc";
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import { applyUiPreferencesToDocument, loadUiPreferences } from "./lib/preferences";
import { applyThemeToDocument, loadThemePreference } from "./lib/theme";

// Apply persisted theme and UI palette synchronously before first paint
applyThemeToDocument(loadThemePreference());
applyUiPreferencesToDocument(loadUiPreferences());

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
