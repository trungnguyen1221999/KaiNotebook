import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Allow dev-only resources (HMR websocket, /_next/*) through Cloudflare quick tunnels.
  allowedDevOrigins: ["*.trycloudflare.com"],
};

export default nextConfig;
