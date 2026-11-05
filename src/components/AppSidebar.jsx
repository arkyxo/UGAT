import React from "react";
import { LayoutDashboard, AlertCircle, FileUp, Inbox, LogOut, Siren } from "lucide-react";
import ThemeToggle from "./ThemeToggle.jsx";
import { ROLE_LABEL } from "../api/client.js";

const PORTAL_URL = import.meta.env.VITE_PORTAL_URL || "http://localhost:5174";

export const NAV = [
  { items: [{ id: "dashboard", label: "Overview", icon: LayoutDashboard }] },
  { title: "Citizen Intelligence", items: [
    { id: "inbox", label: "Live Inbox", icon: Inbox },
    { id: "import", label: "Import Data", icon: FileUp },
  ] },
  { title: "Problem Intelligence", items: [{ id: "issues", label: "Recurring Issues", icon: AlertCircle }] },
  { title: "Government Action", items: [
    { href: PORTAL_URL, label: "Emergency Portal", icon: Siren, needs: ["incidents:view", "escalations:view"] },
  ] },
];

const allowed = (item, user) => !item.needs || item.needs.some((p) => user?.permissions?.includes(p));

export default function AppSidebar({ screen, onNavigate, theme, onToggleTheme, user, onSignOut }) {
  return (
    <nav className="sidebar" aria-label="Main navigation">
      <div className="brand">
        <img className="brandlogo" src={theme === "dark" ? "/ugat-logo-dark.png" : "/ugat-logo.png"} alt="UGAT" />
        <span className="brandsub">Persistent-problem intelligence</span>
      </div>
      <div className="navlist">
        {NAV.map((group, g) => {
          const items = group.items.filter((item) => allowed(item, user));
          if (!items.length) return null;
          return (
            <div className="navgroup" key={group.title ?? g} role="group" aria-label={group.title ?? "Overview"}>
              {group.title && <span className="navhead">{group.title}</span>}
              {items.map(({ id, href, label, icon: Icon }) => href ? (
                <a key={label} className="navitem" href={href} target="_blank" rel="noopener noreferrer" aria-label={`${label} (opens in a new tab)`} title={label}>
                  <Icon size={18} aria-hidden="true" />
                  <span>{label}</span>
                </a>
              ) : (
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
          );
        })}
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
