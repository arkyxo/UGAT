export const BRGY_CENTER = { lat: 14.0849, lng: 121.0987 };

const KNOWN = {
  "Mabini St. near public market": [14.0889, 121.0998],
  "Rizal Ave. near covered court": [14.0856, 121.1040],
  "Quezon Blvd. at Del Pilar": [14.0880, 121.0951],
  "Purok 5 by barangay hall": [14.0838, 121.0970],
  "Purok 3 drainage": [14.0906, 121.1021],
  "Aguinaldo St.": [14.0858, 121.0982],
  "Bonifacio St.": [14.0843, 121.1005],
  "Luna St.": [14.0865, 121.0973],
  "Burgos St.": [14.0831, 121.0991],
  "Jacinto St.": [14.0870, 121.0995],
};

const hash = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return h >>> 0; };

export function placeCoords(place) {
  const k = KNOWN[place];
  if (k) return { lat: k[0], lng: k[1] };
  const h = hash(place || "?");
  const lat = BRGY_CENTER.lat + (((h % 1000) / 1000) - 0.5) * 0.016;
  const lng = BRGY_CENTER.lng + ((((h >> 10) % 1000) / 1000) - 0.5) * 0.016;
  return { lat, lng };
}

export const isApprox = (place) => !(place in KNOWN);
