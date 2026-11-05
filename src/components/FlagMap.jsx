import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { placeCoords } from "../data/places.js";
import { fmt } from "../engine/format.js";

const TILE_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIB = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export default function FlagMap({ reports, height = 220 }) {
  const ref = useRef(null);
  const mapRef = useRef(null);

  useEffect(() => {
    if (!ref.current || mapRef.current) return;
    const { lat, lng } = placeCoords(reports[0]?.a);
    const map = L.map(ref.current, { zoomControl: false, attributionControl: true, scrollWheelZoom: false, dragging: true }).setView([lat, lng], 15);
    L.tileLayer(TILE_URL, { attribution: ATTRIB, maxZoom: 19 }).addTo(map);
    const icon = L.divIcon({ className: "flagpin", iconSize: [14, 14], iconAnchor: [7, 7] });
    for (const r of reports) {
      const c = placeCoords(r.a);
      L.marker([c.lat, c.lng], { icon })
        .addTo(map)
        .bindTooltip(`#${r.id} — ${fmt(r.date)}${r.resolvedAt ? ` (resolved ${fmt(r.resolvedAt)})` : ""}`);
    }
    mapRef.current = map;
    return () => { map.remove(); mapRef.current = null; };
  }, [reports]);

  return <div className="mapview flagmap" ref={ref} style={{ height }} role="img" aria-label="Map of report locations" />;
}
