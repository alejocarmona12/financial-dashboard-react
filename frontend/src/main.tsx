import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { aplicarTema } from "./utils/tema";

// El modo (claro u oscuro) se aplica antes de dibujar, para que no parpadee.
aplicarTema();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
