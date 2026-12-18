import type { NextConfig } from "next";

// Every page depends on who is signed in, so cacheComponents stays off.
const nextConfig: NextConfig = {
  distDir: process.env.HIREDESK_DIST ?? ".next", // browser tests build into their own folder
  experimental: { serverActions: { bodySizeLimit: "6mb" } }, // CVs are up to 5 MB
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
};

export default nextConfig;
