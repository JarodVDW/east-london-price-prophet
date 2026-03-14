import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "dl.airtable.com"
      },
      {
        protocol: "https",
        hostname: "**.airtableusercontent.com"
      }
    ]
  }
};

export default nextConfig;
