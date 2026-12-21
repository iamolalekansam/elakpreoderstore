import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { prepareProduction } from './production.mjs';
const db = await PGlite.create();
try {
  await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role; ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;');
  const adapter = { query: (q, params) => params ? db.query(q, params) : db.exec(q).then(r => r.at(-1)) };
  await prepareProduction(adapter);
  await prepareProduction(adapter);
  const { rows } = await db.query('select name, stock from products order by name');
  assert.equal(rows.length, 4);
  assert.ok(rows.every(r=>r.stock===0));
  const { rows: policies } = await db.query("select relname,relrowsecurity from pg_class where relname in ('products','orders','admin_users','attempts','product_photos')");
  assert.equal(policies.length,5);
  assert.ok(policies.every(r=>r.relrowsecurity));
  const { rows: grants } = await db.query("select table_name,grantee from information_schema.role_table_grants where grantee in ('anon','authenticated','service_role') and table_name in ('products','orders','admin_users','attempts','product_photos')");
  assert.equal(grants.length,0);
  await db.query("update products set stock=1 where catalog_key='food-chopper'");
  await assert.rejects(prepareProduction(adapter), /Existing active inventory/);
  assert.equal((await db.query("select stock from products where catalog_key='food-chopper'")).rows[0].stock,1);
  console.log('PASS production schema, catalogue, security and stock protection');
} finally { await db.close(); }
