import pg from "pg";
import bcrypt from "bcryptjs";
import { readFile } from "node:fs/promises";
import dotenv from "dotenv";
import { seedCatalogue } from "./seed-catalogue.mjs";
dotenv.config({ path: ".env.local", quiet: true });
const { DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (!DATABASE_URL) throw Error("Set DATABASE_URL");
const client = new pg.Client({ connectionString: DATABASE_URL });
await client.connect();
try {
  await client.query(await readFile("schema.sql", "utf8"));
  if (process.argv.includes("--catalogue")) await seedCatalogue(client);
  if (process.argv.includes("--admin")) {
    if (
      !ADMIN_EMAIL?.includes("@") ||
      !ADMIN_PASSWORD ||
      ADMIN_PASSWORD.length < 14 ||
      Buffer.byteLength(ADMIN_PASSWORD) > 72
    )
      throw Error(
        "Set admin email and password (14+ characters, max 72 bytes)",
      );
    await client.query(
      "INSERT INTO admin_users(email,hashed_password) VALUES($1,$2)",
      [ADMIN_EMAIL.trim().toLowerCase(), await bcrypt.hash(ADMIN_PASSWORD, 12)],
    );
  }
} finally {
  await client.end();
}
