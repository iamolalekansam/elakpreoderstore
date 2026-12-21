import { readFile } from "node:fs/promises";
import pg from "pg";
import { seedCatalogue } from "./seed-catalogue.mjs";
import { supabaseConnection } from "./src/db/supabase-tls.mjs";

// Production setup is opt-in and uses the store's dedicated production database.
// It never reads preview credentials or creates a default administrator.
export async function prepareProduction(client) {
  const ddl = (await readFile(new URL("./schema.sql", import.meta.url), "utf8"))
    .replace(/^\s*BEGIN;\s*/i, "").replace(/COMMIT;\s*$/i, "");
  await client.query("BEGIN");
  try {
    await client.query("SELECT pg_advisory_xact_lock(20261221, 1)");
    await client.query(ddl);
    // Supabase's Data API roles must not be able to read or write store data.
    // The server connects as the database owner and uses parameterized SQL.
    const tables = ["products", "orders", "admin_users", "attempts", "product_photos"];
    for (const table of tables) {
      await client.query(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY`);
      await client.query(`REVOKE ALL PRIVILEGES ON TABLE public.${table} FROM PUBLIC`);
    }
    const roles = (await client.query("SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role')")).rows;
    for (const {rolname} of roles) {
      // Names are restricted by the SQL allowlist above.
      await client.query(`REVOKE ALL PRIVILEGES ON TABLE ${tables.map(t => `public.${t}`).join(", ")} FROM ${rolname}`);
      await client.query(`REVOKE ALL PRIVILEGES ON SEQUENCE public.products_id_seq, public.orders_id_seq, public.admin_users_id_seq FROM ${rolname}`);
    }
    await seedCatalogue(client, { transaction: false });
    const active = (await client.query("SELECT count(*)::int AS count FROM products WHERE stock > 0")).rows[0].count;
    if (active) throw Error("Existing active inventory requires owner review before catalogue-only production launch");
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

if (process.env.VERCEL_ENV === "production" && process.env.ELAK_PRODUCTION_SETUP === "1") {
  const { ELAK_STORE_POSTGRES_URL, SESSION_SECRET, BANK_NAME, BANK_ACCOUNT_NAME, BANK_ACCOUNT_NUMBER } = process.env;
  if (!ELAK_STORE_POSTGRES_URL || !SESSION_SECRET || SESSION_SECRET.length < 32 || !BANK_NAME || !BANK_ACCOUNT_NAME || !/^\d{10}$/.test(BANK_ACCOUNT_NUMBER || "")) {
    throw Error("Missing required production-only settings");
  }
  const client = new pg.Client({ ...supabaseConnection(ELAK_STORE_POSTGRES_URL), connectionTimeoutMillis: 10000 });
  try {
    await client.connect();
    await prepareProduction(client);
    console.log("Production catalogue setup complete");
  } catch (error) {
    console.error("Production database setup failed", error?.code || "configuration or connectivity");
    process.exitCode = 1;
  } finally {
    await client.end();
  }
}
