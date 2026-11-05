import React, { useEffect } from "react";
import { MessageCircle, Cpu, Building2, Eye, RotateCcw, Sparkles, History, Siren, Send, Scale, Users, LogIn } from "lucide-react";
import "./landing.css";

const BOT = import.meta.env.VITE_TELEGRAM_BOT || "UGATHACKATHONBOT";
const BOT_URL = `https://t.me/${BOT}`;

const STEPS = [
  { icon: MessageCircle, title: "Citizens report", text: "Residents send community concerns to the UGAT bot on Telegram, with an optional live-camera photo and location." },
  { icon: Cpu, title: "UGAT analyzes", text: "Each report is classified by problem type and place, then compared with earlier reports to find problems that keep coming back." },
  { icon: Building2, title: "LGUs respond", text: "Authorized staff confirm reports, review the evidence and escalate recurring problems to the responsible department." },
  { icon: Eye, title: "Visibility over time", text: "Government teams see each problem's report and resolution history, so a fix that did not hold is visible." },
];

const FEATURES = [
  { icon: RotateCcw, title: "Recurrence detection", text: "Flags problems that are reported again after being marked resolved, with an explainable matching trail.", status: "now" },
  { icon: Sparkles, title: "AI-assisted analysis", text: "Helps read and sort citizen reports. AI output is a suggestion that staff review, not a decision.", status: "now" },
  { icon: History, title: "Evidence timeline", text: "Shows every related report and resolution in order, so reviewers can see the full history at a glance.", status: "now" },
  { icon: Siren, title: "Emergency coordination", text: "Verified emergencies are sent to the nearest active station, with handoffs recorded.", status: "now" },
  { icon: Send, title: "Department escalation", text: "Routes recurring problems to the responsible department and tracks each status change.", status: "now" },
  { icon: Scale, title: "Accountability page", text: "Summaries of how often resolved problems return, by place and by department.", status: "planned" },
];

const AUDIENCES = [
  { title: "Residents", text: "Report community problems through Telegram. No app to install and no account to create." },
  { title: "LGU personnel", text: "Review, confirm and manage reports, and escalate recurring problems to departments." },
  { title: "Government leadership", text: "Monitor recurring issues and how departments respond, without access to reporters' personal details." },
];

const PROBLEMS = [
  ["Repeated complaints", "The same flooded street or broken streetlight gets reported again and again, each time as a new ticket."],
  ["Resolved, then back", "A complaint is closed, but the problem returns weeks later and nobody connects the two."],
  ["Scattered feedback", "Reports arrive through many channels, so patterns across places and months are hard to see."],
  ["Short-term fixes", "Without history, it is hard to tell a lasting solution from a patch."],
];

function useReveal() {
  useEffect(() => {
    const els = document.querySelectorAll(".lp-reveal");
    if (!("IntersectionObserver" in window)) { els.forEach((e) => e.classList.add("lp-in")); return; }
    const io = new IntersectionObserver((entries) => entries.forEach((en) => {
      if (en.isIntersecting) { en.target.classList.add("lp-in"); io.unobserve(en.target); }
    }), { threshold: 0.12 });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);
}

export default function Landing() {
  useReveal();
  useEffect(() => { document.title = "UGAT: persistent-problem intelligence for local governments"; }, []);
  return (
    <div className="lp">
      <header className="lp-nav">
        <a href="/" className="lp-brand" aria-label="UGAT home"><img src="/ugat-logo.png" alt="UGAT" /></a>
        <nav aria-label="Sections">
          <a href="#about">About</a>
          <a href="#how">How it works</a>
          <a href="#features">Features</a>
          <a href="#contact">Contact</a>
        </nav>
        <a className="lp-btn lp-ghost lp-navcta" href="/dashboard"><LogIn size={15} aria-hidden="true" /> LGU sign in</a>
      </header>

      <main>
        <section className="lp-hero">
          <div className="lp-herotext lp-reveal">
            <p className="lp-kicker">Persistent-problem intelligence</p>
            <h1>Problems don't disappear just because they're marked resolved.</h1>
            <p className="lp-lead">UGAT helps local governments understand recurring community issues and turn citizen reports into meaningful action.</p>
            <div className="lp-ctas">
              <a className="lp-btn" href="#how">Explore UGAT</a>
              <a className="lp-btn lp-ghost" href={BOT_URL} target="_blank" rel="noreferrer"><MessageCircle size={16} aria-hidden="true" /> Report a problem</a>
            </div>
            <p className="lp-tag">Built for communities. Designed for accountability.</p>
          </div>
          <div className="lp-heroart lp-reveal" aria-hidden="true">
            <img src="/ugat-logo.png" alt="" />
          </div>
        </section>

        <section id="about" className="lp-section">
          <h2 className="lp-reveal">Why complaint lists are not enough</h2>
          <p className="lp-sub lp-reveal">Most systems count tickets. UGAT looks for the root: problems that keep returning after they were closed.</p>
          <div className="lp-grid4">
            {PROBLEMS.map(([t, d]) => (
              <article key={t} className="lp-card lp-reveal"><h3>{t}</h3><p>{d}</p></article>
            ))}
          </div>
        </section>

        <section id="how" className="lp-section lp-band">
          <h2 className="lp-reveal">How UGAT works</h2>
          <ol className="lp-steps">
            {STEPS.map(({ icon: I, title, text }, n) => (
              <li key={title} className="lp-step lp-reveal">
                <span className="lp-num">{String(n + 1).padStart(2, "0")}</span>
                <I size={22} aria-hidden="true" className="lp-icon" />
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="features" className="lp-section">
          <h2 className="lp-reveal">Core features</h2>
          <p className="lp-sub lp-reveal">Each feature is marked as working now or planned.</p>
          <div className="lp-grid3">
            {FEATURES.map(({ icon: I, title, text, status }) => (
              <article key={title} className="lp-card lp-reveal">
                <div className="lp-cardhead">
                  <I size={20} aria-hidden="true" className="lp-icon" />
                  <span className={`lp-pill ${status === "now" ? "lp-now" : "lp-plan"}`}>{status === "now" ? "Working now" : "Planned"}</span>
                </div>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="lp-section lp-band">
          <h2 className="lp-reveal">Who uses UGAT?</h2>
          <div className="lp-grid3">
            {AUDIENCES.map(({ title, text }) => (
              <article key={title} className="lp-card lp-reveal"><Users size={20} aria-hidden="true" className="lp-icon" /><h3>{title}</h3><p>{text}</p></article>
            ))}
          </div>
        </section>

        <section id="contact" className="lp-section lp-final">
          <h2 className="lp-reveal">Get started</h2>
          <div className="lp-grid2">
            <article className="lp-card lp-cta lp-reveal">
              <MessageCircle size={24} aria-hidden="true" className="lp-icon" />
              <h3>Report a community problem</h3>
              <p>Open the UGAT bot in Telegram and describe what you see. Emergencies go to the response desk for verification.</p>
              <a className="lp-btn" href={BOT_URL} target="_blank" rel="noreferrer">Open @{BOT} on Telegram</a>
            </article>
            <article className="lp-card lp-cta lp-reveal">
              <LogIn size={24} aria-hidden="true" className="lp-icon" />
              <h3>LGU personnel sign in</h3>
              <p>For authorized staff only. Accounts are issued by your LGU administrator.</p>
              <a className="lp-btn lp-ghost" href="/dashboard">Go to the LGU dashboard</a>
            </article>
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <img src="/ugat-logo.png" alt="UGAT" />
        <p>UGAT is a hackathon project. It is not an official government service, and no government partnership or endorsement is implied.</p>
      </footer>
    </div>
  );
}
