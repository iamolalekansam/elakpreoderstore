import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import pg from "pg";
import { reserveOrder } from "./src/checkout.ts";

const db = await PGlite.create();
const socket = new PGLiteSocketServer({ db, port: 55439, host: "127.0.0.1" });
let pool;
const form = (reference, lines, name = "Test customer") => {
  const f = new FormData();
  for (const [k, v] of Object.entries({
    reference, name, phone: "08000000000", address: "Test address",
    items: JSON.stringify(lines),
  })) f.set(k, v);
  return f;
};
try {
  await db.exec(await readFile("schema.sql", "utf8"));
  await db.exec("insert into products(name,category,price,stock) values ('Sample A','Test',1000,1),('Sample B','Test',2000,2)");
  await socket.start();
  pool = new pg.Pool({ connectionString: "postgresql://postgres@127.0.0.1:55439/postgres", max: 1 });
  const stock = async () => (await pool.query("select stock from products order by id")).rows.map(r=>r.stock);
  const reference = randomUUID();
  const items = [{id:1,quantity:1,price:1000}];
  assert.equal(await reserveOrder(pool, form(reference, items)), reference);
  assert.deepEqual(await stock(), [0,2]);
  assert.equal(await reserveOrder(pool, form(reference, items)), reference);
  assert.deepEqual(await stock(), [0,2]);
  assert.equal((await pool.query("select count(*)::int as n from orders")).rows[0].n, 1);
  console.log("PASS exact checkout retry returns the same receipt without deducting stock twice");
  await assert.rejects(reserveOrder(pool, form(reference, items, "Different customer")));
  await assert.rejects(reserveOrder(pool, form(reference, [{id:1,quantity:1,price:1}])));
  assert.deepEqual(await stock(), [0,2]);
  console.log("PASS mismatched receipt replay rejected");
  await assert.rejects(reserveOrder(pool, form(randomUUID(), items)));
  assert.deepEqual(await stock(), [0,2]);
  console.log("PASS sold-out item cannot be reserved");
  await pool.query("update products set stock=1 where id=1");
  await assert.rejects(reserveOrder(pool, form(randomUUID(), [
    {id:1,quantity:1,price:1000},{id:2,quantity:1,price:1}
  ])));
  assert.deepEqual(await stock(), [1,2]);
  await assert.rejects(reserveOrder(pool, form(randomUUID(), [items[0],items[0]])));
  assert.deepEqual(await stock(), [1,2]);
  console.log("PASS rollback across multiple items and duplicate line validation");

  await pool.query("update products set archived_at=now() where id=1");
  await assert.rejects(reserveOrder(pool, form(randomUUID(), items)));
  assert.deepEqual(await stock(),[1,2]);
  await pool.query("update products set archived_at=null where id=1");
  const account = (await pool.query("insert into customer_accounts(username,display_name,hashed_password) values('qa_customer','Test','fake-test-hash') returning id")).rows[0].id;
  const ownedRef = randomUUID();
  assert.equal(await reserveOrder(pool,form(ownedRef,items),account),ownedRef);
  await assert.rejects(reserveOrder(pool,form(ownedRef,items)));
  await assert.rejects(reserveOrder(pool,form(ownedRef,items),randomUUID()));
  assert.equal(await reserveOrder(pool,form(ownedRef,items),account),ownedRef);
  assert.deepEqual(await stock(),[0,2]);
  console.log("PASS archived product sale blocked and account order retry ownership enforced");
} finally {
  await pool?.end();
  await socket.stop();
  await db.close();
}
