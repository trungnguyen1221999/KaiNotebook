import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Allow dev-only resources (HMR websocket, /_next/*) through Cloudflare quick tunnels.
  allowedDevOrigins: ["*.trycloudflare.com"],
  // The agent's cloud browser connects over CDP with Playwright, which must not be bundled.
  serverExternalPackages: ["playwright-core"],
  // The service worker must never be stale, or installed apps would miss updates.
  headers: async () => [
    { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] },
  ],
  // Lets the agent panel label its models after the server's AI provider.
  env: { NEXT_PUBLIC_AI_PROVIDER: process.env.AI_PROVIDER?.trim().toLowerCase() || "gemini" },
  // The agent reads its Markdown skill files at runtime; ship them with the route.
  outputFileTracingIncludes: {
    "/api/agent": ["./lib/agent/skills/**/*.md"],
    // Users' own backends get this app's schema applied at runtime (lib/data/store.ts).
    // playwright-core loads browsers.json through a computed path, so the tracer
    // misses it and Vercel ships the package without it.
    "/**": [
      "./drizzle/**/*",
      "./node_modules/playwright-core/browsers.json",
      "./node_modules/playwright-core/package.json",
    ],
  },
};

export default nextConfig;
