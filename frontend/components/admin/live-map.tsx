"use client";

import dynamic from "next/dynamic";

import { Skeleton } from "@/components/ui/skeleton";
import type { LiveLocation } from "@/lib/admin/types";

// Leaflet needs the browser (it reads `window`), so the map is only loaded there.
const LiveMapView = dynamic(() => import("@/components/admin/live-map-view"), {
  ssr: false,
  loading: () => <Skeleton className="h-96 w-full rounded-lg" />,
});

export function LiveMap({ locations }: { locations: LiveLocation[] }) {
  return <LiveMapView locations={locations} />;
}
