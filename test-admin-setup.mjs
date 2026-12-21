import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import bcrypt from "bcryptjs";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { chromium } from "playwright";
import { seedCatalogue } from "./seed-catalogue.mjs";

const db = await PGlite.create();
await db.exec(await readFile("schema.sql", "utf8"));
await seedCatalogue(db);
const socket = new PGLiteSocketServer({db, host: "127.0.0.1", port: 55440});
await socket.start();
const origin = "http://localhost:3331";
const token = randomBytes(24).toString("base64url");
const password = randomBytes(24).toString("base64url");
const email = "owner@example.test";
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", "3331", "-H", "127.0.0.1"], {
  stdio: "inherit", env: {...process.env, VERCEL_ENV:"test", ELAK_TEST:"1",
    DATABASE_URL:"postgresql://postgres@127.0.0.1:55440/postgres",
    SESSION_SECRET:randomBytes(48).toString("base64url"),
    ELAK_ADMIN_SETUP_EMAIL:email,
    ELAK_ADMIN_SETUP_TOKEN_HASH:createHash("sha256").update(token).digest("hex"),
    ELAK_ADMIN_SETUP_EXPIRES_AT:new Date(Date.now()+3600000).toISOString(),
  }
});
let browser;
try {
  for(let i=0;i<60;i++){
    if(await fetch(origin+"/api/health").then(r=>r.ok).catch(()=>false)) break;
    await new Promise(r=>setTimeout(r,250));
  }
  browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {});
  const page = await browser.newPage({viewport:{width:390,height:844}});
  await page.goto(origin+"/admin/dashboard");
  assert.match(page.url(),/\/admin\/login/);
  const submit=async(code, confirm=password, accountEmail=email)=>{
    await page.goto(origin+"/admin/setup");
    await page.locator("[name=email]").fill(accountEmail);
    await page.locator("[name=code]").fill(code);
    await page.locator("[name=password]").fill(password);
    await page.locator("[name=confirm]").fill(confirm);
    await page.getByRole("button",{name:"Activate account"}).click();
  };
  await submit(randomBytes(24).toString("base64url"));
  await page.getByRole("alert").waitFor();
  assert.equal((await db.query("select count(*)::int as n from admin_users")).rows[0].n,0);
  await submit(token,password,"other@example.test");
  await page.getByRole("alert").waitFor();
  assert.equal((await db.query("select count(*)::int as n from admin_users")).rows[0].n,0);
  await submit(token,password+"x");
  await page.getByRole("alert").waitFor();
  assert.equal((await db.query("select count(*)::int as n from admin_users")).rows[0].n,0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  console.log("PASS invalid activation code, wrong email, mismatched password and mobile layout");
  await submit(token);
  await page.waitForURL("**/admin/dashboard");
  await page.getByRole("heading",{name:"Store dashboard"}).waitFor();
  const admins=(await db.query("select email,hashed_password from admin_users")).rows;
  assert.equal(admins.length,1);
  assert.equal(admins[0].email,email);
  assert.ok(await bcrypt.compare(password,admins[0].hashed_password));
  assert.equal((await db.query("select count(*)::int as n from products where stock>0")).rows[0].n,0);
  console.log("PASS owner activation, password hashing, dashboard access, and stock remains closed");
  await page.getByRole("button",{name:"Sign out"}).click();
  await page.waitForURL(origin+"/");
  await page.goto(origin+"/admin/setup");
  assert.match(page.url(),/\/admin\/login/);
  await page.locator("[name=email]").fill(email);
  await page.locator("[name=password]").fill(password);
  await page.getByRole("button",{name:"Sign in"}).click();
  await page.waitForURL("**/admin/dashboard");
  assert.equal((await db.query("select count(*)::int as n from admin_users")).rows[0].n,1);
  console.log("PASS activation permanently closes once an admin exists, and ordinary staff login works");
} finally {
  await browser?.close();
  server.kill();
  await socket.stop();
  await db.close();
}
