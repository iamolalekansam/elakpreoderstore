import { createHash, timingSafeEqual } from "node:crypto";
import { database } from "@/db";

export function setupConfig() {
  if (process.env.VERCEL_ENV !== "production" && process.env.ELAK_TEST !== "1") return null;
  const email = process.env.ELAK_ADMIN_SETUP_EMAIL?.trim().toLowerCase();
  const digest = process.env.ELAK_ADMIN_SETUP_TOKEN_HASH;
  const expires = Date.parse(process.env.ELAK_ADMIN_SETUP_EXPIRES_AT || "");
  if (!email || email.length > 254 || !email.includes("@") ||
      !digest || !/^[a-f0-9]{64}$/.test(digest) ||
      !Number.isFinite(expires) || expires <= Date.now()) return null;
  return { email, digest, expires };
}

export function verifySetupToken(token: string, digest: string) {
  if (!/^[A-Za-z0-9_-]{32}$/.test(token)) return false;
  return timingSafeEqual(createHash("sha256").update(token).digest(), Buffer.from(digest, "hex"));
}

export async function activationAvailable() {
  if (!setupConfig()) return false;
  const result = await database().$client.query("SELECT EXISTS (SELECT 1 FROM admin_users) AS exists");
  return !result.rows[0].exists;
}
