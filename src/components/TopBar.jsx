import React from "react";
import DatasetNotice from "./DatasetNotice.jsx";
import ThemeToggle from "./ThemeToggle.jsx";

export default function TopBar({ datasetName, hasImported, onSwitch, theme, onToggleTheme }) {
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
      </span>
    </header>
  );
}
