import React, { Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import Landing from "./landing/Landing.jsx";
import "./styles.css";

const App = lazy(() => import("./App.jsx"));
const dashboard = /^\/dashboard(\/|$)/.test(window.location.pathname);

createRoot(document.getElementById("root")).render(dashboard ? <Suspense fallback={null}><App /></Suspense> : <Landing />);
