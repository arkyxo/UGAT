import React from "react";
import DatasetNotice from "./DatasetNotice.jsx";
import { LogOut } from "lucide-react";
import ThemeToggle from "./ThemeToggle.jsx";
import { ROLE_LABEL } from "../api/client.js";

export default function TopBar({ datasetName, hasImported, onSwitch, theme, onToggleTheme, user, onSignOut }) {
  const showingImported = !!datasetName;
  return (
    <header className="topbar">
      <img className="toplogo" src={theme === "dark" ? "/ugat-logo-dark.png" : "/ugat-logo.png"} alt="UGAT" />
      <span className="topbar-actions">
        {hasImported && (
          <button className="btn ghost sm" onClick={() => onSwitch(showingImported ? "demo" : "imported")}>
            {showingImported ? "Switch to demo data" : "Switch to imported data"}
          </button>
        )}
        <DatasetNotice name={datasetName} />
        <ThemeToggle theme={theme} onToggle={onToggleTheme} />
        {user && <span className="userchip"><b>{user.name}</b>{ROLE_LABEL[user.role] ?? user.role}</span>}
        {user && (
          <button className="btn ghost sm" onClick={onSignOut}>
            <LogOut size={14} aria-hidden="true" /> Sign out
          </button>
        )}
      </span>
    </header>
  );
}
