import React from "react";
import { Moon, Sun } from "lucide-react";

export default function ThemeToggle({ theme, onToggle }) {
  const dark = theme === "dark";
  return (
    <button
      type="button"
      className="themetoggle"
      onClick={onToggle}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      title={dark ? "Light mode" : "Dark mode"}
    >
      <span className="tticon" key={dark ? "dark" : "light"} aria-hidden="true">
        {dark ? <Sun size={16} /> : <Moon size={16} />}
      </span>
    </button>
  );
}
