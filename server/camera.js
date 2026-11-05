import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { CONCEPTS } from "../src/engine/lexicon.js";
import { findItem, updateItem, inboxItems } from "./store.js";
import { sendMessage, closeCapture } from "./telegram.js";
import { checkCapture, verifyInitData, inspectJpeg, shrinkJpeg, savePhotoFile, findDuplicate, gpsCheck, aiCheck } from "./photo.js";

const PAGE = path.join(path.dirname(fileURLToPath(import.meta.url)), "public", "camera.html");

const ERRORS = {
  unknown_link: "This photo link is not valid anymore. Send a new report to get a new one.",
  already_used: "A photo was already sent for this report.",
  skipped: "You chose to skip the photo for this report.",
  expired: "This photo link has expired. Send a new report to get a new one.",
  not_telegram: "Open this page from the Take photo button in the UGAT Telegram bot.",
  wrong_user: "This photo link belongs to another Telegram account.",
  bad_photo: "That photo could not be read. Please try again.",
  not_found: "The report for this photo no longer exists.",
};
const fail = (res, code, status = 400) => res.status(status).json({ error: code, message: ERRORS[code] || code });

function authorize(req, res) {
  const { capture, error } = checkCapture(req.body?.t);
  if (error) return void fail(res, error, error === "unknown_link" ? 404 : 410);
  const user = verifyInitData(req.body?.initData, process.env.TELEGRAM_BOT_TOKEN);
  if (!user) return void fail(res, "not_telegram", 401);
  if (user.id !== capture.userId) return void fail(res, "wrong_user", 403);
  return { capture, user };
}

function cleanGps(g) {
  const lat = Number(g?.lat), lng = Number(g?.lng), accuracy = Number(g?.accuracy);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng, accuracy: Number.isFinite(accuracy) ? Math.round(accuracy) : null };
}

async function runChecks(itemId, img) {
  const item = await findItem(itemId);
  if (!item?.photo) return;
  const save = (key) => (result) => updateItem(itemId, (it) => ({ photo: { ...it.photo, [key]: result } }));
  await Promise.all([
    aiCheck(shrinkJpeg(img), item).then(save("ai")),
    gpsCheck(item.photo.gps, item.location || item.a).then(save("gpsCheck")),
  ]);
}

export function createCameraApp() {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "9mb" }));

  const buckets = new Map();
  app.use((req, res, next) => {
    const key = (req.get("cf-connecting-ip") || req.ip) + " " + req.path;
    const now = Date.now();
    let b = buckets.get(key);
    if (!b || now > b.reset) { b = { n: 0, reset: now + 60_000 }; buckets.set(key, b); }
    if (++b.n > 30) return res.status(429).json({ error: "too_many_requests" });
    next();
  });

  app.get("/camera", (_req, res) => {
    res.set("cache-control", "no-store");
    res.sendFile(PAGE);
  });

  app.post("/api/capture/check", async (req, res) => {
    const ok = authorize(req, res);
    if (!ok) return;
    const item = await findItem(ok.capture.itemId);
    if (!item) return fail(res, "not_found", 404);
    res.json({
      report: { what: item.c ? CONCEPTS[item.c] : "Unclassified problem", place: item.a, text: item.text },
      expiresAt: new Date(ok.capture.exp).toISOString(),
    });
  });

  app.post("/api/photo", async (req, res) => {
    const ok = authorize(req, res);
    if (!ok) return;
    const { capture } = ok;
    let buf, info, img;
    try {
      buf = Buffer.from(String(req.body?.image || "").replace(/^data:image\/jpeg;base64,/, ""), "base64");
      ({ info, img } = inspectJpeg(buf));
    } catch {
      return fail(res, "bad_photo");
    }
    if (!(await findItem(capture.itemId))) return fail(res, "not_found", 404);
    capture.used = true;
    await savePhotoFile(capture.itemId, buf);
    const photo = {
      ...info,
      takenAt: new Date().toISOString(),
      source: "live_camera",
      gps: cleanGps(req.body?.gps),
      telegramUserId: capture.userId,
      gpsCheck: { status: "pending" },
      ai: { status: "pending" },
    };
    photo.duplicateOf = findDuplicate(photo, await inboxItems(), capture.itemId);
    await updateItem(capture.itemId, { photo });
    closeCapture(req.body.t);
    res.json({ ok: true });

    sendMessage(capture.chatId, "Photo received and attached to your report. Salamat!").catch((e) => console.error(e.message));
    runChecks(capture.itemId, img).catch((e) => console.error(`Photo checks failed: ${e.message}`));
  });

  app.use((_req, res) => res.status(404).send("Not found"));
  return app;
}
