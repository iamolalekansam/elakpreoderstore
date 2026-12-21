import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { supabaseConnection } from "./supabase-tls.mjs";
const cache = globalThis as typeof globalThis & { elak?: Pool };
export function database() {
  const connectionString = process.env.VERCEL_ENV === "production"
    ? (process.env.ELAK_STORE_POSTGRES_URL || process.env.DATABASE_URL)
    : process.env.DATABASE_URL;
  if (!connectionString) throw Error("Missing database configuration");
  if (!cache.elak) {
    cache.elak = new Pool({
      ...(process.env.VERCEL_ENV === "production" && process.env.ELAK_STORE_POSTGRES_URL
        ? supabaseConnection(connectionString) : { connectionString }),
      max: process.env.ELAK_TEST === "1" ? 1 : 3,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 10000,
    });
    // Managed databases may close an idle connection; let pg discard it without
    // terminating the server process or logging the connection's credentials.
    cache.elak.on("error", () => console.error("Idle database connection closed"));
  }
  return drizzle(cache.elak);
}
