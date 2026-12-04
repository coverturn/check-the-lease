// Fails the build if dist/public/_headers is missing or lacks a required security header.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] ?? path.resolve(__dirname, "../dist/public/_headers");

export const REQUIRED_HEADERS = [
  "Strict-Transport-Security: max-age=31536000; includeSubDomains",
  "X-Content-Type-Options: nosniff",
  "Referrer-Policy: strict-origin-when-cross-origin",
  "X-Frame-Options: DENY",
  "Permissions-Policy: camera=(), microphone=(), geolocation=()",
  "Cross-Origin-Opener-Policy: same-origin",
  "Content-Security-Policy: default-src 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
];

export function checkHeaders(text) {
  const missing = [];
  if (!/^\/\*$/m.test(text)) missing.push("/* path rule");
  for (const h of REQUIRED_HEADERS) if (!text.includes(h)) missing.push(h);
  return missing;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!fs.existsSync(file)) {
    console.error(`check-headers: ${file} does not exist`);
    process.exit(1);
  }
  const missing = checkHeaders(fs.readFileSync(file, "utf8"));
  if (missing.length) {
    console.error(`check-headers: missing ${missing.join(" | ")}`);
    process.exit(1);
  }
  console.log("check-headers: all security headers present.");
}
