import type { NextConfig } from "next";

// Dev proxy for ADR-007: everything under /api goes to the API, the rest is ours.
// Use 127.0.0.1, not localhost: the API listens on IPv4 loopback only.
// API_PROXY_TARGET is not a secret; it only picks the API origin.
const API_PROXY_TARGET = process.env.API_PROXY_TARGET ?? "http://127.0.0.1:8787";

const nextConfig: NextConfig = {
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_PROXY_TARGET}/api/:path*` }];
  },
};

export default nextConfig;
