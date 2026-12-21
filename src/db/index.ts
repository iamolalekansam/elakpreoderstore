import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
const cache = globalThis as typeof globalThis & { elak?: Pool };
export function database() {
  if (!process.env.DATABASE_URL) throw Error("Missing database configuration");
  const pool = (cache.elak ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    max: process.env.ELAK_TEST === "1" ? 1 : 3,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 10000,
  }));
  return drizzle(pool);
}
