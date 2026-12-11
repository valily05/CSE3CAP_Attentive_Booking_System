
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// The Go API. Server-side only, so it is never sent to the browser.
const apiURL = (process.env.API_URL ?? "http://localhost:8080").replace(/\/+$/, "");
// This value is baked into standalone rewrites. Internal DNS need not resolve at build time.
const apiEndpoint = new URL(apiURL);
if (!["http:", "https:"].includes(apiEndpoint.protocol) || apiEndpoint.username || apiEndpoint.password || apiEndpoint.pathname !== "/" || apiEndpoint.search || apiEndpoint.hash) {
  throw new Error("API_URL must be an HTTP(S) origin without credentials, a path, or a query");
}

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  allowedDevOrigins: ["127.0.0.1"],
  async rewrites() {
    // Same origin for the browser, so the HttpOnly session cookie just works.
    return [{ source: "/api/:path*", destination: `${apiURL}/api/:path*` }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      ...["/admin/urgent-requests", "/urgent-booking/verify"].map((source) => ({
        source,
        headers: [{ key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" }],
      })),
    ];
  },
};

export default createNextIntlPlugin()(nextConfig);
