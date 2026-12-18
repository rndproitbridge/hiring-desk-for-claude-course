import type { NextConfig } from "next";

// Every page depends on who is signed in, so cacheComponents stays off.
const nextConfig: NextConfig = {
  distDir: process.env.HIREDESK_DIST ?? ".next", // browser tests build into their own folder
  // `npm run build` also makes a small self-contained server in .next/standalone, which the Docker image runs
  output: "standalone",
  // Files the server reads from disk at runtime, so they are copied into the standalone build
  outputFileTracingIncludes: { "/**": ["./src/agents/*/prompt.md", "./ml/report.json"] },
  experimental: { serverActions: { bodySizeLimit: "6mb" } }, // CVs are up to 5 MB
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
};

export default nextConfig;
