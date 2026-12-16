import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The Docker image sets this to ship a small self-contained server. It is off elsewhere: building a standalone output on Windows can fail on symlinks.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  // Allow dev-only resources (HMR websocket, /_next/*) through Cloudflare quick tunnels.
  allowedDevOrigins: ["*.trycloudflare.com"],
};

export default nextConfig;
