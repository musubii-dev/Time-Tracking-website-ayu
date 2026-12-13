import type { NextConfig } from "next";

// Every page is signed-in, per-request data (database + Google Sheet), so
// pages render at request time rather than being prerendered.
const nextConfig: NextConfig = {
};

export default nextConfig;
