import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Toaster } from "@pheralb/toast";
import { registerServiceWorker } from "@/lib/pwa";
import "@/styles/globals.css";
import App from "./App.tsx";

registerServiceWorker();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
    <Toaster
      toastOptions={{
        defaultCloseContent: "Cerrar",
      }}
    />
  </StrictMode>
);
