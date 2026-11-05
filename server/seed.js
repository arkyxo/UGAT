import { createHash } from "crypto";
import { collection } from "./db.js";

const pinDigest = (p) => createHash("sha256").update(String(p)).digest("hex");

export const PLACE_COORDS = {
  "Mabini St. near public market": { lat: 14.601, lng: 120.984 },
  "Rizal Ave. near covered court": { lat: 14.6025, lng: 120.982 },
  "Quezon Blvd. at Del Pilar": { lat: 14.598, lng: 120.986 },
  "Purok 5 by barangay hall": { lat: 14.6, lng: 120.983 },
  "Purok 3 drainage": { lat: 14.597, lng: 120.981 },
};

export const SEED_STATIONS = [
  { name: "BFP Central Fire Station", lat: 14.6005, lng: 120.985, contact: "(043) 555-0117", active: true },
  { name: "BFP North Sub-Station", lat: 14.6045, lng: 120.9815, contact: "(043) 555-0128", active: true },
  { name: "BFP South Sub-Station", lat: 14.5955, lng: 120.987, contact: "(043) 555-0139", active: true },
];

export const DEPARTMENTS = {
  infrastructure: "Engineering & Infrastructure",
  sanitation: "Sanitation & Environment",
  peace_order: "Peace & Order (BPSO)",
  public_safety: "Public Safety",
  admin: "Office of the Mayor",
};

export function seedUsers(stations) {
  const pinHash = pinDigest(process.env.DEMO_PIN || "ugat-demo");
  const dept = (id, name, d, rank) => ({ username: id, pinHash, name, role: "dept", dept: d, rank });
  return [
    { username: "admin", pinHash, name: "System Administrator", role: "admin" },
    { username: "operator", pinHash, name: "Emergency Operator", role: "operator" },
    ...stations.map((s) => ({
      username: `bfp-${s.id}`, pinHash, name: `${s.name} Duty Officer`, role: "station", stationId: s.id,
    })),
    dept("infra-sup", "Infrastructure Supervisor", "infrastructure", "supervisor"),
    dept("infra-head", "Infrastructure Head", "infrastructure", "head"),
    dept("san-sup", "Sanitation Supervisor", "sanitation", "supervisor"),
    dept("san-head", "Sanitation Head", "sanitation", "head"),
    dept("peace-sup", "Peace & Order Supervisor", "peace_order", "supervisor"),
    dept("peace-head", "Peace & Order Head", "peace_order", "head"),
    dept("safety-head", "Public Safety Head", "public_safety", "head"),
    { username: "mayor", pinHash, name: "City Administrator", role: "executive" },
  ];
}

const stations = collection("stations", { nextId: 0, items: [] });
const users = collection("users", { nextId: 0, items: [] });

export const stationStore = stations;
export const userStore = users;

export async function ensureSeed() {
  const have = await stations.all();
  if (!have.length) {
    for (const s of SEED_STATIONS) await stations.add(s);
  }
  const roster = await users.all();
  if (!roster.length) {
    for (const u of seedUsers(await stations.all())) await users.add(u);
  }
  return { stations: await stations.all(), users: (await users.all()).map(({ pin, pinHash, ...u }) => u) };
}
