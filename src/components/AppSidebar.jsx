import React from "react";
import { LayoutDashboard, AlertCircle, FileUp, Inbox, LogOut } from "lucide-react";
import ThemeToggle from "./ThemeToggle.jsx";
import { ROLE_LABEL } from "../api/client.js";

const NAV = [
  { id: "dashboard", label: "Overview", icon: LayoutDashboard },
  { id: "issues", label: "Recurring Issues", icon: AlertCircle },
  { id: "inbox", label: "Live Inbox", icon: Inbox },
  { id: "import", label: "Import Data", icon: FileUp },
];

export default function AppSidebar({ screen, onNavigate, theme, onToggleTheme, user, onSignOut }) {
  return (
    <nav className="sidebar" aria-label="Main navigation">
      <div className="brand">
        <img className="brandlogo" src={theme === "dark" ? "/ugat-logo-dark.png" : "/ugat-logo.png"} alt="UGAT" />
        <span className="brandsub">Persistent-problem intelligence</span>
      </div>
      <div className="navlist">
        {NAV.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            className="navitem"
            aria-label={label}
            aria-current={screen === id ? "page" : undefined}
            onClick={() => onNavigate(id)}
          >
            <Icon size={18} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </div>
      <div className="sidefoot">
        {user && <span className="userchip sideuser"><b>{user.name}</b>{ROLE_LABEL[user.role] ?? user.role}</span>}
        {user && (
          <button className="btn ghost sm" onClick={onSignOut} aria-label="Sign out" title="Sign out">
            <LogOut size={14} aria-hidden="true" />
          </button>
        )}
        <ThemeToggle theme={theme} onToggle={onToggleTheme} />
      </div>
    </nav>
  );
}
