import crypto from "crypto";
import { mkdir, writeFile, readFile, rm } from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import jpeg from "jpeg-js";
import { callVision, hasKey } from "./llm.js";
import { photoCheckPrompt } from "./prompts.js";
import { CONCEPTS } from "../src/engine/lexicon.js";

export const PHOTO_DIR = path.join(process.env.UGAT_DATA_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), "data"), "photos");
export const CAPTURE_TTL_MS = 5 * 60 * 1000;
export const MAX_PHOTO_BYTES = 6 * 1024 * 1024;
const DUPLICATE_BITS = 6;

export const publicUrl = () => (process.env.PUBLIC_URL || "").trim().replace(/\/+$/, "");
export const photosEnabled = () => /^https:\/\//.test(publicUrl()) && Boolean(process.env.TELEGRAM_BOT_TOKEN);

const captures = new Map();

export function createCapture({ itemId, userId, chatId, now = Date.now() }) {
  const token = crypto.randomBytes(16).toString("hex");
  captures.set(token, { itemId, userId, chatId, messageId: null, exp: now + CAPTURE_TTL_MS, used: false });
  return token;
}

export const getCapture = (token) => captures.get(String(token || ""));
export const dropCapture = (token) => captures.delete(String(token || ""));

export function checkCapture(token, now = Date.now()) {
  const c = getCapture(token);
  if (!c) return { error: "unknown_link" };
  if (c.skipped) return { error: "skipped" };
  if (c.used) return { error: "already_used" };
  if (now > c.exp) return { error: "expired" };
  return { capture: c };
}

export function verifyInitData(initData, botToken, maxAgeSec = 3600, nowSec = Math.floor(Date.now() / 1000)) {
  if (!initData || !botToken) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;
  params.delete("hash");
  const check = [...params.entries()].map(([k, v]) => `${k}=${v}`).sort().join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const expected = crypto.createHmac("sha256", secret).update(check).digest("hex");
  if (expected.length !== hash.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(hash))) return null;
  const authDate = Number(params.get("auth_date"));
  if (!authDate || nowSec - authDate > maxAgeSec) return null;
  try {
    return JSON.parse(params.get("user") || "null");
  } catch {
    return null;
  }
}

export function dHash({ width, height, data }) {
  const W = 9, H = 8;
  const g = new Float64Array(W * H);
  for (let y = 0; y < H; y++) {
    const y0 = Math.floor((y * height) / H), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * height) / H));
    for (let x = 0; x < W; x++) {
      const x0 = Math.floor((x * width) / W), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * width) / W));
      let sum = 0, n = 0;
      const step = Math.max(1, Math.floor(Math.min(x1 - x0, y1 - y0) / 16));
      for (let yy = y0; yy < y1; yy += step) {
        for (let xx = x0; xx < x1; xx += step) {
          const i = (yy * width + xx) * 4;
          sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          n++;
        }
      }
      g[y * W + x] = sum / n;
    }
  }
  let bits = 0n;
  for (let y = 0; y < H; y++) for (let x = 0; x < W - 1; x++) bits = (bits << 1n) | (g[y * W + x] > g[y * W + x + 1] ? 1n : 0n);
  return bits.toString(16).padStart(16, "0");
}

export function hamming(a, b) {
  let x = BigInt("0x" + a) ^ BigInt("0x" + b), n = 0;
  while (x) { n += Number(x & 1n); x >>= 1n; }
  return n;
}

export function findDuplicate(photo, items, selfId) {
  let best = null;
  for (const it of items) {
    if (it.id === selfId || !it.photo?.dhash) continue;
    const d = it.photo.sha256 === photo.sha256 ? 0 : hamming(it.photo.dhash, photo.dhash);
    if (d <= DUPLICATE_BITS && (!best || d < best.distance)) best = { id: it.id, distance: d };
  }
  return best;
}

export function distanceMeters(a, b) {
  const R = 6371000, rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

const NOMINATIM = "https://nominatim.openstreetmap.org";
const osm = (url) => fetch(url, { headers: { "user-agent": "UGAT-report-intake/0.1", "accept-language": "en" }, signal: AbortSignal.timeout(10000) }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`OpenStreetMap ${r.status}`))));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

export async function gpsCheck(gps, typedPlace) {
  if (!gps) return { status: "no_gps" };
  const out = { status: "no_place" };
  try {
    const rev = await osm(`${NOMINATIM}/reverse?format=jsonv2&zoom=17&lat=${gps.lat}&lon=${gps.lng}`);
    out.near = rev?.display_name?.split(",").slice(0, 3).join(",").trim() || null;
    if (!typedPlace || typedPlace === "Unknown") return out;
    await pause(1100);
    const d = 0.05;
    const box = [gps.lng - d, gps.lat + d, gps.lng + d, gps.lat - d].join(",");
    const hits = await osm(`${NOMINATIM}/search?format=jsonv2&limit=1&bounded=1&viewbox=${box}&q=${encodeURIComponent(typedPlace)}`);
    if (!hits?.length) return { ...out, status: "not_found" };
    const meters = distanceMeters(gps, { lat: Number(hits[0].lat), lng: Number(hits[0].lon) });
    return { ...out, status: meters <= 500 ? "near" : "far", meters, matched: hits[0].display_name?.split(",").slice(0, 2).join(",").trim() };
  } catch (e) {
    return { ...out, status: "error", detail: e.message };
  }
}

export function parsePhotoCheck(text) {
  const start = text.indexOf("{"), end = text.lastIndexOf("}");
  if (start < 0 || end < 0) throw new Error("No JSON object in reply");
  const o = JSON.parse(text.slice(start, end + 1));
  const tri = (v) => (["yes", "no", "unclear"].includes(String(v).toLowerCase()) ? String(v).toLowerCase() : "unclear");
  return { status: "done", matches: tri(o.matches), screen: tri(o.screen), generated: tri(o.generated), note: typeof o.note === "string" ? o.note.slice(0, 160) : "" };
}

export function shrinkJpeg(img, maxSide = 768, quality = 80) {
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale)), h = Math.max(1, Math.round(img.height * scale));
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y / scale), y1 = Math.min(img.height, Math.max(y0 + 1, Math.floor((y + 1) / scale)));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x / scale), x1 = Math.min(img.width, Math.max(x0 + 1, Math.floor((x + 1) / scale)));
      let r = 0, g = 0, b = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
        const i = (yy * img.width + xx) * 4;
        r += img.data[i]; g += img.data[i + 1]; b += img.data[i + 2]; n++;
      }
      const o = (y * w + x) * 4;
      out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
    }
  }
  return Buffer.from(jpeg.encode({ width: w, height: h, data: out }, quality).data);
}

export async function aiCheck(small, item) {
  if (!hasKey()) return { status: "unavailable" };
  try {
    const problem = item.c ? CONCEPTS[item.c] : "unclassified problem";
    const text = await callVision(photoCheckPrompt({ problem, report: item.text, place: item.a }), small.toString("base64"), 200);
    return parsePhotoCheck(text);
  } catch (e) {
    console.error(`Photo AI check failed: ${e.message}`);
    return { status: "unavailable" };
  }
}

export const photoPath = (itemId) => path.join(PHOTO_DIR, `${Number(itemId)}.jpg`);

export function inspectJpeg(buf) {
  if (buf.length < 1000 || buf.length > MAX_PHOTO_BYTES) throw new Error("bad_size");
  if (buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) throw new Error("not_jpeg");
  const img = jpeg.decode(buf, { useTArray: true, maxResolutionInMP: 30, maxMemoryUsageInMB: 256 });
  const info = {
    width: img.width,
    height: img.height,
    bytes: buf.length,
    sha256: crypto.createHash("sha256").update(buf).digest("hex"),
    dhash: dHash(img),
  };
  return { info, img };
}

export async function savePhotoFile(itemId, buf) {
  await mkdir(PHOTO_DIR, { recursive: true });
  await writeFile(photoPath(itemId), buf);
}

export const readPhotoFile = (itemId) => readFile(photoPath(itemId));
export const clearPhotoFiles = () => rm(PHOTO_DIR, { recursive: true, force: true });
