import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";
L.Icon.Default.mergeOptions({ iconUrl: markerIcon, iconRetinaUrl: markerIcon2x, shadowUrl: markerShadow });

const stationIcon = L.divIcon({
  className: "",
  html: '<div style="background:#4F7F22;width:14px;height:14px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 2px #4F7F2255"></div>',
  iconSize: [14, 14],
  iconAnchor: [7, 7],
});

export default function Map({ incident, station }) {
  const ref = useRef(null);
  const mapRef = useRef(null);

  useEffect(() => {
    if (!ref.current || incident?.lat == null) return;
    if (mapRef.current) { mapRef.current.remove(); mapRef.current = null; }
    const map = L.map(ref.current, { zoomControl: true }).setView([incident.lat, incident.lng], 15);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);
    L.marker([incident.lat, incident.lng]).addTo(map)
      .bindPopup(`<b>${incident.ref}</b><br>${incident.address ?? ""}`).openPopup();
    if (station?.lat != null) {
      L.marker([station.lat, station.lng], { icon: stationIcon }).addTo(map).bindPopup(station.name);
      map.fitBounds(L.latLngBounds([[incident.lat, incident.lng], [station.lat, station.lng]]).pad(0.3));
    }
    mapRef.current = map;
    return () => { map.remove(); mapRef.current = null; };
  }, [incident?.id]);

  if (incident?.lat == null) {
    return <div className="empty">No GPS coordinates were reported for this incident.</div>;
  }
  return <div className="map" ref={ref} role="application" aria-label="Incident location map" />;
}
