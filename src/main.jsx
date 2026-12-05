import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { initializeSupabaseSync } from "./lib/supabaseClient.js";
import "./styles.css";

const root = createRoot(document.getElementById("root"));
root.render(<App />);
void initializeSupabaseSync();
