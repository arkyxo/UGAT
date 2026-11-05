import React from "react";
import PageHeader from "../components/PageHeader.jsx";
import AskUgat from "../components/AskUgat.jsx";

export default function Assistant({ chat, demo }) {
  return (
    <>
      <PageHeader title="UGAT Assistant">
        Ask about the loaded report data — answers stay grounded in the records and cite source report
        IDs — or ask how UGAT works: flagging, the Telegram bot, emergency dispatch, escalation.
        It won't reveal keys, tokens, or private data.
      </PageHeader>
      <AskUgat chat={chat} demo={demo} />
    </>
  );
}
