import { PLACE_COORDS } from "./seed.js";

export function parseCoords(text) {
  const m = String(text ?? "").match(/(-?\d{1,2}\.\d+)\s*[, ]\s*(-?\d{1,3}\.\d+)/);
  if (!m) return null;
  const lat = Number(m[1]), lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

export function coordsFor(place) {
  if (!place) return null;
  const raw = parseCoords(place);
  if (raw) return raw;
  if (PLACE_COORDS[place]) return PLACE_COORDS[place];
  const t = String(place).toLowerCase();
  for (const [name, c] of Object.entries(PLACE_COORDS)) {
    if (name.toLowerCase().includes(t) || t.includes(name.toLowerCase())) return c;
  }
  return null;
}

export const mapsLink = (lat, lng) =>
  lat == null ? null : `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=18/${lat}/${lng}`;
