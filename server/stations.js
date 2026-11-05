import { stationStore } from "./seed.js";

export function haversineKm(a, b) {
  const R = 6371, rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export async function stationsByDistance(coords) {
  const all = (await stationStore.all())
    .map((s) => ({ ...s, distanceKm: coords ? haversineKm(coords, s) : null }))
    .sort((x, y) => (x.distanceKm ?? Infinity) - (y.distanceKm ?? Infinity));
  return all;
}

export async function nearestEligible(coords, excludeIds = []) {
  const excl = new Set(excludeIds);
  const list = await stationsByDistance(coords);
  return list.find((s) => s.active && !excl.has(s.id)) ?? null;
}

export const listStations = () => stationStore.all();

export function setStationActive(id, active) {
  return stationStore.update(id, { active: Boolean(active) });
}
