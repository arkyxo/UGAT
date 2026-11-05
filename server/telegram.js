import { ingestQuick, refineReport } from "./intake.js";
import { lastUpdateId, setLastUpdateId } from "./store.js";
import { CONCEPTS } from "../src/engine/lexicon.js";
import { photosEnabled, publicUrl, createCapture, getCapture, dropCapture, CAPTURE_TTL_MS } from "./photo.js";
import {
  createIncident, attachToIncident, latestOpenIncidentBy, emergencyTypeByKeywords,
} from "./emergency.js";
import { parseCoords } from "./geo.js";

const TOKEN = () => process.env.TELEGRAM_BOT_TOKEN;
const API = () => `https://api.telegram.org/bot${TOKEN()}`;

let botUser = null;
export const botInfo = () => botUser;

async function tg(method, params = {}) {
  const res = await fetch(`${API()}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal: AbortSignal.timeout(40000),
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) throw new Error(`Telegram ${method} failed (${res.status}): ${JSON.stringify(data).slice(0, 200)}`);
  return data.result;
}

const send = (chatId, text, extra = {}) => tg("sendMessage", { chat_id: chatId, text, ...extra });
export const sendMessage = send;
const clearButtons = (chatId, messageId) =>
  tg("editMessageReplyMarkup", { chat_id: chatId, message_id: messageId, reply_markup: { inline_keyboard: [] } }).catch(() => {});

export function closeCapture(token, { skipped = false } = {}) {
  const c = getCapture(token);
  if (!c) return;
  c.used = true;
  if (skipped) c.skipped = true;
  if (c.messageId && !c.buttonsCleared) {
    c.buttonsCleared = true;
    clearButtons(c.chatId, c.messageId);
  }
}

const GALLERY_REFUSED = "Photos from your gallery or files are not accepted. Send your report as text first, then tap \"Take photo\" on my reply so the picture comes straight from your camera.";
const PHOTOS_OFF = "Photos are not accepted here. Please describe the problem and where it is in a text message.";

const HELP = [
  "Hello! This is UGAT.",
  "Just send a message describing the problem and where it is.",
  "",
  "Example: sunog sa mabini st",
  "",
  "For EMERGENCIES (fire, medical, accident, flood, crime): describe what is happening, then share your live location using the paperclip > Location button so responders can find you fast.",
  "",
  "You can also add your name or an exact place with labels:",
  "",
  "Name: (optional)",
  "Location: street, landmark or sitio",
  "<describe the problem here>",
  "",
  "I will tag it low, medium or high priority, and UGAT will track whether the problem keeps coming back. Send /cancel anytime to start over.",
].join("\n");

const displayName = (from) => [from?.first_name, from?.last_name].filter(Boolean).join(" ") || from?.username || "resident";
const isSkip = (t) => t === "-" || /^skip$/i.test(t);

const sessions = new Map();

export function parseMessage(text) {
  const out = { name: undefined, location: null, problem: "" };
  for (const line of text.split("\n")) {
    const m = line.match(/^\s*(name|location|problem)\s*:\s*(.*)$/i);
    if (m) {
      const k = m[1].toLowerCase(), v = m[2].trim();
      if (k === "name") out.name = v === "" || isSkip(v) ? null : v;
      else if (k === "location") out.location = v || out.location;
      else out.problem = out.problem ? out.problem + " " + v : v;
    } else if (line.trim()) {
      out.problem = out.problem ? out.problem + " " + line.trim() : line.trim();
    }
  }
  return out;
}

function replyText(item) {
  const what = item.c ? CONCEPTS[item.c] : "Unclassified problem";
  const checking = item.via === "pending";
  return [
    "Report received, salamat!",
    `Problem: ${what} at ${item.a}`,
    `Priority: ${item.priority.toUpperCase()}${checking ? " (AI is double-checking...)" : item.reason ? ` (${item.reason})` : ""}`,
    item.real === "no" ? "Note: this may not be a real report. Staff will review it before acting." : null,
    "UGAT now watches this area for repeat problems.",
  ].filter(Boolean).join("\n");
}

function emergencyReply(incident, hasCoords) {
  return [
    `EMERGENCY REPORT RECEIVED — ${incident.ref}`,
    `Type: ${incident.type}${incident.severity ? ` (${incident.severity})` : ""}`,
    "An operator has been alerted and is verifying your report now.",
    hasCoords
      ? "We have your location. Stay safe and keep this chat open."
      : "Please share your LIVE LOCATION now (paperclip > Location) so responders can find you fast.",
  ].join("\n");
}

const PHOTO_PROMPT = `Optional: tap "Take photo" to add a picture from your camera (within ${CAPTURE_TTL_MS / 60000} minutes). Gallery photos are not accepted.`;

async function finish(chatId, draft, msg) {
  const item = await ingestQuick({
    text: draft.problem,
    from: draft.name || displayName(msg.from),
    location: draft.location,
    source: "telegram",
  });

  const emergency = emergencyTypeByKeywords(`${draft.location ?? ""} ${draft.problem}`);
  if (emergency) {
    const coords = draft.lat != null ? { lat: draft.lat, lng: draft.lng } : parseCoords(draft.location);
    const incident = await createIncident({
      text: draft.problem,
      from: draft.name || displayName(msg.from),
      location: draft.location,
      lat: coords?.lat ?? null,
      lng: coords?.lng ?? null,
      source: "telegram",
    });
    await send(chatId, emergencyReply(incident, Boolean(coords)));
  }

  const withPhoto = photosEnabled() && msg.chat.type === "private" && msg.from?.id;
  const token = withPhoto ? createCapture({ itemId: item.id, userId: msg.from.id, chatId }) : null;
  const buttons = () => {
    const c = token && getCapture(token);
    return c && !c.used ? {
      inline_keyboard: [[
        { text: "Take photo", web_app: { url: `${publicUrl()}/camera?t=${token}` } },
        { text: "Skip", callback_data: `skip:${token}` },
      ]],
    } : undefined;
  };
  const textFor = (it) => (buttons() ? `${replyText(it)}\n\n${PHOTO_PROMPT}` : replyText(it));
  const sent = await send(chatId, textFor(item), buttons() ? { reply_markup: buttons() } : {});
  if (token) {
    getCapture(token).messageId = sent.message_id;
    setTimeout(() => { closeCapture(token); dropCapture(token); }, CAPTURE_TTL_MS).unref();
  }
  if (item.via !== "pending") return;
  const refined = await refineReport(item).catch((e) => (console.error(`AI refine failed: ${e.message}`), null));
  if (!refined) return;
  const markup = buttons();
  await tg("editMessageText", { chat_id: chatId, message_id: sent.message_id, text: textFor(refined), ...(markup ? { reply_markup: markup } : {}) })
    .catch((e) => console.error(`Could not update the reply: ${e.message}`));
}

async function handleCallback(q) {
  const [action, token] = String(q.data || "").split(":");
  if (action === "skip") {
    const c = getCapture(token);
    if (c && !c.used && c.userId === q.from?.id) closeCapture(token, { skipped: true });
    await tg("answerCallbackQuery", { callback_query_id: q.id, text: "Okay, no photo. Your report is saved." });
    return;
  }
  await tg("answerCallbackQuery", { callback_query_id: q.id });
}

async function handleLocation(chatId, msg) {
  const { latitude: lat, longitude: lng } = msg.location;
  const from = displayName(msg.from);
  const open = await latestOpenIncidentBy(from);
  if (open) {
    await attachToIncident(open.id, { lat, lng });
    await send(chatId, `Location attached to ${open.ref}. Responders can now see exactly where you are.`);
    return;
  }
  const draft = sessions.get(chatId) ?? {};
  draft.lat = lat; draft.lng = lng;
  sessions.set(chatId, draft);
  await send(chatId, "Got your location. Now describe the problem or emergency.");
}

async function handle(update) {
  if (update.callback_query) return handleCallback(update.callback_query);
  const msg = update.message;
  if (!msg?.chat) return;
  const chatId = msg.chat.id;

  if (msg.location) return handleLocation(chatId, msg);

  const text = (msg.text || "").trim();
  if (msg.photo || msg.video || msg.video_note || /^(image|video)\//.test(msg.document?.mime_type || "")) {
    await send(chatId, photosEnabled() ? GALLERY_REFUSED : PHOTOS_OFF);
    return;
  }
  if (!text) {
    await send(chatId, "Please send your report as a plain text message, or share your location.");
    return;
  }
  if (/^\/(start|report|help)/.test(text)) {
    sessions.delete(chatId);
    await send(chatId, HELP);
    return;
  }
  if (text === "/cancel") {
    sessions.delete(chatId);
    await send(chatId, "Report cancelled. Send a new message anytime to start again.");
    return;
  }

  const draft = sessions.get(chatId) ?? {};
  const p = parseMessage(text);
  if (p.name !== undefined) draft.name = p.name;
  if (p.location) draft.location = p.location;
  if (p.problem) draft.problem = draft.problem ? draft.problem + " " + p.problem : p.problem;

  if (!draft.problem) {
    sessions.set(chatId, draft);
    await send(chatId, "Now describe the problem, e.g. \"sunog sa mabini st\".");
    return;
  }
  sessions.delete(chatId);
  return finish(chatId, draft, msg);
}

export async function startTelegramBot() {
  if (!TOKEN()) return false;
  try {
    botUser = await tg("getMe");
  } catch (e) {
    console.error(`Telegram bot token rejected: ${e.message}`);
    return false;
  }
  console.log(`Telegram bot @${botUser.username} is listening (long polling)`);
  if (!photosEnabled()) console.log("Telegram photos are OFF: replies will have no Take photo button until PUBLIC_URL is set to your https tunnel link.");
  let conflictWarned = false;
  let offset = await lastUpdateId();
  for (;;) {
    try {
      const updates = await tg("getUpdates", { offset: offset + 1, timeout: 25, allowed_updates: ["message", "callback_query"] });
      for (const u of updates) {
        offset = Math.max(offset, u.update_id);
        try {
          await handle(u);
        } catch (e) {
          console.error(`Telegram update failed: ${e.message}`);
        }
      }
      if (updates.length) await setLastUpdateId(offset);
    } catch (e) {
      if (/\(409\)/.test(e.message)) {
        if (!conflictWarned) console.error("Telegram: ANOTHER COPY OF UGAT IS RUNNING WITH THIS BOT TOKEN (another terminal, folder or teammate's laptop). Each message goes to only one of them, so replies will be duplicated or missing the Take photo button. Stop the other copy.");
        conflictWarned = true;
      } else console.error(`Telegram polling: ${e.message}`);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}
