import type { NextConfig } from "next";

// Every page here depends on the signed-in user or a secret link, so pages render per request (no Cache Components).
const nextConfig: NextConfig = {};

export default nextConfig;
