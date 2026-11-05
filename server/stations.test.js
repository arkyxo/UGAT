import { describe, it, expect } from "vitest";
import { haversineKm, nearestEligible, stationsByDistance } from "./stations.js";
import { ensureSeed } from "./seed.js";
import { parseCoords, coordsFor } from "./geo.js";

describe("haversineKm", () => {
  it("computes a plausible distance", () => {
    const d = haversineKm({ lat: 14.5995, lng: 120.9842 }, { lat: 14.676, lng: 121.0437 });
    expect(d).toBeGreaterThan(7);
    expect(d).toBeLessThan(11);
  });

  it("is zero for identical points", () => {
    expect(haversineKm({ lat: 14.6, lng: 120.98 }, { lat: 14.6, lng: 120.98 })).toBe(0);
  });
});

describe("geo helpers", () => {
  it("parses raw coordinates", () => {
    expect(parseCoords("14.601, 120.984")).toEqual({ lat: 14.601, lng: 120.984 });
    expect(parseCoords("mabini st")).toBeNull();
  });

  it("resolves canonical place names to seeded coords", () => {
    expect(coordsFor("Purok 5 by barangay hall")).toEqual({ lat: 14.6, lng: 120.983 });
  });
});

describe("station matching (seeded)", () => {
  it("dispatches to the nearest active station", async () => {
    await ensureSeed();
    const near = await nearestEligible({ lat: 14.6, lng: 120.983 });
    expect(near.name).toBe("BFP Central Fire Station");
  });

  it("skips excluded stations", async () => {
    await ensureSeed();
    const near = await nearestEligible({ lat: 14.6, lng: 120.983 }, [1]);
    expect(near.id).not.toBe(1);
  });

  it("orders all stations by distance", async () => {
    await ensureSeed();
    const list = await stationsByDistance({ lat: 14.6, lng: 120.983 });
    expect(list.length).toBe(3);
    expect(list[0].distanceKm).toBeLessThan(list[2].distanceKm);
  });
});
