import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
const cache = globalThis as typeof globalThis & { elak?: Pool };
export function database() {
  const connectionString = process.env.VERCEL_ENV === "production"
    ? (process.env.ELAK_STORE_POSTGRES_URL || process.env.DATABASE_URL)
    : process.env.DATABASE_URL;
  if (!connectionString) throw Error("Missing database configuration");
  const pool = (cache.elak ??= new Pool({
    connectionString,
    max: process.env.ELAK_TEST === "1" ? 1 : 3,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 10000,
  }));
  return drizzle(pool);
}
