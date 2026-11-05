import React, { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { problemName } from "../engine/detect.js";
import { placeCoords, isApprox, BRGY_CENTER } from "../data/places.js";
import { fetchInbox } from "../api/client.js";

const TILE_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIB = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export default function ReportMap({ run, onOpenIssue, theme, height = 480 }) {
  const ref = useRef(null);
  const [live, setLive] = useState([]);

  useEffect(() => {
    let stop = false;
    (async () => {
      try {
        const { items } = await fetchInbox();
        if (!stop) setLive(items ?? []);
      } catch { }
    })();
    return () => { stop = true; };
  }, []);

  const spots = useMemo(() => {
    const flagged = run.flagged.map((f, index) => ({ index, place: f.a, f }));
    const flaggedPlaces = new Set(run.flagged.map((f) => f.a));
    const counts = {};
    for (const r of run.items) if (r.a && r.a !== "Unknown") counts[r.a] = (counts[r.a] || 0) + 1;
    const others = Object.keys(counts).filter((a) => !flaggedPlaces.has(a)).map((a) => ({ place: a, n: counts[a] }));
    const covered = new Set([...flaggedPlaces, ...Object.keys(counts)]);
    const liveSpots = [...new Set(live.map((i) => i.a).filter((a) => a && a !== "Unknown" && !covered.has(a)))];
    return { flagged, others, liveSpots };
  }, [run, live]);

  useEffect(() => {
    const dark = theme === "dark";
    const map = L.map(ref.current, { attributionControl: false }).setView(BRGY_CENTER, 14);
    L.control.attribution({ position: "bottomleft" }).addTo(map);
    L.tileLayer(TILE_URL, { attribution: ATTRIB, maxZoom: 19, subdomains: "abc" }).addTo(map);

    const points = [];
    const acc = dark ? "#F08A24" : "#B34700";
    const warnIcon = (n) => L.divIcon({
      className: "mapicon",
      html: `<svg width="${n}" height="${n}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6 22.4 20.4a1.1 1.1 0 0 1-1 1.6H2.6a1.1 1.1 0 0 1-1-1.6Z" fill="${acc}" stroke="#fff" stroke-width="1.6"/><rect x="11.15" y="9" width="1.7" height="5.6" rx=".85" fill="#fff"/><circle cx="12" cy="17.5" r="1.05" fill="#fff"/></svg>`,
      iconSize: [n, n], iconAnchor: [n / 2, n / 2],
    });
    for (const s of spots.flagged) {
      const pos = placeCoords(s.place);
      L.marker(pos, { icon: warnIcon(26 + s.f.returns.length * 4) })
        .addTo(map)
        .bindTooltip(`${problemName(s.f.c)} — ${s.place} (${s.f.reports.length} reports)`)
        .on("click", () => onOpenIssue({ type: "flag", index: s.index }));
      points.push(pos);
    }
    const mute = dark ? "#C4B4A4" : "#4A3A30";
    const pinIcon = L.divIcon({
      className: "mapicon",
      html: `<svg width="18" height="23" viewBox="0 0 24 30" aria-hidden="true"><path d="M12 1.5c-5.2 0-9.5 4.3-9.5 9.5 0 6.6 9.5 16 9.5 16s9.5-9.4 9.5-16c0-5.2-4.3-9.5-9.5-9.5z" fill="${mute}" stroke="#fff" stroke-width="1.4"/><circle cx="12" cy="11" r="3.2" fill="#fff" opacity=".85"/></svg>`,
      iconSize: [18, 23], iconAnchor: [9, 23],
    });
    for (const s of spots.others) {
      const pos = placeCoords(s.place);
      L.marker(pos, { icon: pinIcon })
        .addTo(map)
        .bindTooltip(`${s.place} (${s.n} report${s.n > 1 ? "s" : ""})`);
      points.push(pos);
    }
    const leaf = dark ? "#7CC133" : "#1F5C0A";
    const leafIcon = L.divIcon({
      className: "mapicon",
      html: `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" fill="${leaf}" stroke="#fff" stroke-width="1.1"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" fill="none" stroke="#fff" stroke-width="1.4"/></svg>`,
      iconSize: [20, 20], iconAnchor: [10, 10],
    });
    for (const place of spots.liveSpots) {
      const pos = placeCoords(place);
      L.marker(pos, { icon: leafIcon })
        .addTo(map)
        .bindTooltip(`${place} — live inbox`);
      points.push(pos);
    }
    if (points.length > 1) map.fitBounds(L.latLngBounds(points).pad(0.15));
    setTimeout(() => map.invalidateSize(), 0);
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(ref.current);
    return () => { ro.disconnect(); map.remove(); };
  }, [run, theme, live]);

  const anyApprox = [...spots.flagged.map((s) => s.place), ...spots.others.map((s) => s.place), ...spots.liveSpots].some(isApprox);

  return (
    <>
      <div ref={ref} className="mapview" style={{ "--maph": `${height}px` }} aria-label="Map of report locations" />
      <p className="note">
        <span className="mapdot acc" aria-hidden="true" /> Recurring problem (bigger = more returns){"  "}
        <span className="mapdot" aria-hidden="true" /> Other place with reports{"  "}
        {spots.liveSpots.length > 0 && <><span className="mapdot live" aria-hidden="true" /> Live inbox</>}
        {anyApprox && " · Places without known coordinates are placed approximately."}
      </p>
    </>
  );
}
