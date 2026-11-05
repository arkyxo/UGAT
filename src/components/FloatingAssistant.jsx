import React, { useEffect, useState } from "react";
import { MessageCircle, Minus, X } from "lucide-react";
import AskUgat from "./AskUgat.jsx";

export default function FloatingAssistant({ chat, demo }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      {open && (
        <div className="chatpanel" role="dialog" aria-label="UGAT Assistant">
          <div className="chathead">
            <MessageCircle size={16} aria-hidden="true" />
            <span className="chattitle">UGAT Assistant</span>
            <button className="iconbtn" onClick={() => setOpen(false)} aria-label="Minimize assistant"><Minus size={15} aria-hidden="true" /></button>
            <button className="iconbtn" onClick={() => setOpen(false)} aria-label="Close assistant"><X size={15} aria-hidden="true" /></button>
          </div>
          <AskUgat chat={chat} demo={demo} compact />
        </div>
      )}
      <button
        className="fab"
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? "Close UGAT Assistant" : "Ask UGAT Assistant"}
        aria-expanded={open}
        title="Ask UGAT Assistant"
      >
        <span className="fabicon" key={open ? "open" : "closed"} aria-hidden="true">
          {open ? <X size={22} /> : <MessageCircle size={22} />}
        </span>
        {!open && <span className="fabdot" aria-hidden="true" />}
      </button>
    </>
  );
}
