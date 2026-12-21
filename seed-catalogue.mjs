import { readFile } from "node:fs/promises";

export async function seedCatalogue(client, { transaction = true } = {}) {
  const products = JSON.parse(await readFile(new URL("./catalogue.json", import.meta.url), "utf8"));
  if (transaction) await client.query("BEGIN");
  try {
    // Catalogue entries start closed. Never overwrite a staff price, photo or stock edit.
    for (const product of products) {
      await client.query(
        "insert into products(catalog_key,name,price,category,description,images,stock) select $1,$2,$3,$4,$5,$6,0 where not exists (select 1 from products where name=$2) on conflict (catalog_key) do nothing",
        [product.key, product.name, product.price, product.category, product.description, [product.image]],
      );
    }
    if (transaction) await client.query("COMMIT");
  } catch (error) {
    if (transaction) await client.query("ROLLBACK");
    throw error;
  }
}
