import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import sharp from "sharp";
import { seedCatalogue } from "./seed-catalogue.mjs";

const db = await PGlite.create();
try {
  await db.exec(await readFile("schema.sql", "utf8"));
  await seedCatalogue(db);
  await seedCatalogue(db);
  const rows = (await db.query("select catalog_key,price,stock,images from products order by catalog_key")).rows;
  assert.deepEqual(rows.map(r => [r.catalog_key,r.price,r.stock]), [
    ["food-chopper",6200,0], ["kids-tricycle",50000,0], ["plate-rack-90cm",65000,0], ["water-bottle-950ml",7500,0],
  ]);
  for (const row of rows) {
    const photo = await sharp("public" + row.images[0]).metadata();
    assert.equal(photo.format, "webp");
    assert.ok(photo.width > 100 && photo.height > 100);
  }
  console.log("PASS four exact products, prices, valid supplied images and no initial stock");
  await db.query("update products set name='Edited chopper',price=6300,stock=3 where catalog_key='food-chopper'");
  await seedCatalogue(db);
  const [updated] = (await db.query("select name,price,stock from products where catalog_key='food-chopper'")).rows;
  assert.deepEqual(updated, { name:"Edited chopper", price:6300, stock:3 });
  assert.equal((await db.query("select count(*)::int as n from products")).rows[0].n,4);
  console.log("PASS catalogue seed replay preserves staff edits");
} finally { await db.close(); }
