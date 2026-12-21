import { randomBytes } from "node:crypto";
import pg from "pg";
import { seedCatalogue } from "./seed-catalogue.mjs";
if (
  process.env.VERCEL_ENV === "preview" &&
  ["development", "codex/storefront-dashboard-redesign"].includes(process.env.VERCEL_GIT_COMMIT_REF) &&
  process.env.DATABASE_URL
) {
  await import("./setup.mjs");
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await seedCatalogue(client);
    await client.query(
      "CREATE TABLE IF NOT EXISTS preview_sessions(id integer PRIMARY KEY CHECK(id=1),secret text NOT NULL)",
    );
    await client.query(
      "INSERT INTO preview_sessions VALUES (1,$1) ON CONFLICT DO NOTHING",
      [randomBytes(48).toString("base64url")],
    );
    const verifier = process.env.PREVIEW_ADMIN_VERIFIER;
    if (verifier) {
      const hash = Buffer.from(verifier, "base64url").toString();
      if (!/^\$2[aby]\$12\$[./A-Za-z0-9]{53}$/.test(hash))
        throw Error("Invalid preview setup");
      await client.query(
        "INSERT INTO admin_users(email,hashed_password) SELECT 'admin@elak.invalid',$1 WHERE NOT EXISTS (SELECT 1 FROM admin_users) ON CONFLICT DO NOTHING",
        [hash],
      );
    }
  } finally {
    await client.end();
  }
}
