import "@fontsource/cinzel/600.css";
import "@fontsource/cinzel/700.css";
import "@fontsource-variable/nunito";
import "./styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createApi } from "./api";
import { App } from "./ui/App";

const api = createApi(localStorage, sessionStorage);
createRoot(document.getElementById("root")!).render(<StrictMode><App api={api} /></StrictMode>);
