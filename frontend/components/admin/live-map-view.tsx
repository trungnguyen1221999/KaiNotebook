"use client";

import { useEffect, useMemo } from "react";
import { CircleMarker, MapContainer, Popup, TileLayer, useMap } from "react-leaflet";
import { latLngBounds } from "leaflet";
import "leaflet/dist/leaflet.css";

import type { LiveLocation } from "@/lib/admin/types";

type Plotted = LiveLocation & { latitude: number; longitude: number };

/** Moves the map to show every visitor, but only when the set of places changes, so a refresh does not undo the admin's own panning. */
function FitToPlaces({ places }: { places: Plotted[] }) {
  const map = useMap();
  const key = places.map((p) => `${p.latitude},${p.longitude}`).join("|");

  useEffect(() => {
    if (places.length === 0) return;
    const bounds = latLngBounds(places.map((p) => [p.latitude, p.longitude] as [number, number]));
    map.fitBounds(bounds, { padding: [48, 48], maxZoom: 6 });
    // `key` stands for `places`: the places themselves are new objects on every refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map]);

  return null;
}

/** A dot for each place visitors are at, bigger for more visitors. Tiles are OpenStreetMap's, which asks for the attribution shown. */
export default function LiveMapView({ locations }: { locations: LiveLocation[] }) {
  const places = useMemo(() => locations.filter((l): l is Plotted => l.latitude !== null && l.longitude !== null), [locations]);

  return (
    <MapContainer center={[30, 10]} zoom={2} minZoom={2} scrollWheelZoom className="z-0 h-96 w-full rounded-lg" worldCopyJump>
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <FitToPlaces places={places} />
      {places.map((p) => (
        <CircleMarker
          key={`${p.countryCode}-${p.city}-${p.latitude}-${p.longitude}`}
          center={[p.latitude, p.longitude]}
          radius={Math.min(8 + p.visitors * 2, 24)}
          pathOptions={{ color: "#0284c7", fillColor: "#0ea5e9", fillOpacity: 0.7, weight: 2 }}
        >
          <Popup>
            <strong>{p.city ?? p.country}</strong>
            <br />
            {p.city && <>{p.country}<br /></>}
            Visitors: {p.visitors}
          </Popup>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
