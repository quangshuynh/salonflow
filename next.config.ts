import type { NextConfig } from "next";

import { emailProvider } from "./src/features/notifications/provider";
import { checkSupabaseEnv } from "./src/lib/db/env";

// Whatever is set up wrongly should stop the deployment, not a page of it.
checkSupabaseEnv();
emailProvider();

const inDevelopment = process.env.NODE_ENV === "development";

/**
 * What a page may load, and what it may ask or send in the background: only
 * here. The browser never talks to Supabase directly.
 *
 * Scripts written into the page itself are allowed, because pages that are
 * built ahead of time can't carry a new nonce each. One that got in could
 * therefore still send the browser elsewhere, which nothing here prevents.
 * What stricter would take is in docs/launch-checklist.md.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${inDevelopment ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  // Another site could otherwise show a page of ours and borrow the clicks.
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
