import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: { root: process.cwd() },
  cacheComponents: true,
  partialPrefetching: true,
  webpack(config, { dev }) {
    // Keep local development usable when the system drive has limited space.
    if (dev) config.cache = { type: "memory" };
    return config;
  },
};

export default nextConfig;
