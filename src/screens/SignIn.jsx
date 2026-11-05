import React, { useState } from "react";
import { LogIn } from "lucide-react";
import { staffLogin, staffLogout, can, ROLE_LABEL } from "../api/client.js";

export default function SignIn({ notice, theme, onSignedIn }) {
  const [username, setUsername] = useState("");
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const { user } = await staffLogin(username, pin);
      if (can(user, "dashboard:view")) onSignedIn(user);
      else {
        await staffLogout();
        setErr(`${ROLE_LABEL[user.role] ?? "This"} accounts use the Emergency Response Portal, not the LGU dashboard.`);
      }
    } catch (e2) {
      setErr(e2.code === "bad_credentials" ? "Wrong username or PIN."
        : e2.code === "too_many_attempts" ? `Too many failed attempts. Try again in ${Math.max(1, Math.ceil((e2.retryAfterSec ?? 300) / 60))} min.`
        : "Could not reach the UGAT server. Is the API running?");
    }
    setPin("");
    setBusy(false);
  }

  return (
    <main className="signin">
      <form className="panel signincard" onSubmit={submit} aria-labelledby="signin-title">
        <img className="signinlogo" src={theme === "dark" ? "/ugat-logo-dark.png" : "/ugat-logo.png"} alt="UGAT" />
        <h1 id="signin-title">LGU dashboard sign-in</h1>
        <p className="note">For authorized LGU staff. Residents report problems through the UGAT Telegram bot.</p>
        {notice && <p className="badge info signinmsg" role="status">{notice}</p>}
        {err && <p className="errrow" role="alert">{err}</p>}
        <label className="signinfield">Username
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" required />
        </label>
        <label className="signinfield">PIN
          <input type="password" value={pin} onChange={(e) => setPin(e.target.value)} autoComplete="current-password" required />
        </label>
        <button className="btn" type="submit" disabled={busy}><LogIn size={15} aria-hidden="true" /> {busy ? "Signing in..." : "Sign in"}</button>
      </form>
    </main>
  );
}
