import type { MetadataRoute } from "next";

/** Web app manifest: lets browsers install the app (served at /manifest.webmanifest). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/dashboard",
    name: "Kai NoteBook",
    short_name: "Kai NoteBook",
    description: "AI-powered notebooks for notes, research and ideas.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#031527",
    theme_color: "#031527",
    categories: ["productivity", "education"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Scheduled tasks", url: "/dashboard/scheduled" },
      { name: "Settings", url: "/dashboard/settings/profile" },
    ],
  };
}
