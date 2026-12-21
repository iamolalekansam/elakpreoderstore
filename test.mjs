import sharp from "sharp";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
const db = await PGlite.create();
const schema = await readFile("schema.sql", "utf8");
await db.exec(schema);
await db.exec(schema);
const pass = randomUUID();
await db.query(
  "insert into admin_users(email,hashed_password) values('staff@example.org',$1)",
  [await bcrypt.hash(pass, 10)],
);
const socket = new PGLiteSocketServer({ db, port: 55438, host: "127.0.0.1" });
await socket.start();
const origin = "http://localhost:3329";
const server = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-p", "3329", "-H", "127.0.0.1"],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      ELAK_TEST: "1",
      DATABASE_URL: "postgresql://postgres@127.0.0.1:55438/postgres",
      SESSION_SECRET: randomUUID() + randomUUID(),
      BANK_NAME: "Example Bank",
      BANK_ACCOUNT_NAME: "TEST ONLY",
      BANK_ACCOUNT_NUMBER: "0000000000",
    },
  },
);
let browser;
try {
  for (let i = 0; i < 50; i++) {
    if (
      await fetch(origin + "/api/health")
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await new Promise((r) => setTimeout(r, 300));
  }
  assert.equal((await fetch(origin + "/api/health")).status, 200);
  console.log("PASS schema replay and readiness");
  browser = await chromium.launch(
    process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
  );
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(10000);
  p.on("pageerror", (e) => console.error(e.message));
  const checkLayout = async (name) => {
    for (const width of [390, 1366]) {
      await p.setViewportSize({width, height: 844});
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + " overflows at width " + width);
      if (process.env.ELAK_SCREENSHOT_DIR)
        await p.screenshot({path: process.env.ELAK_SCREENSHOT_DIR + "/" + name + "-" + width + ".png", fullPage: true});
    }
    await p.setViewportSize({width: 390, height: 844});
  };
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const fill = (key, val) => p.locator('[name="' + key + '"]').fill(val);
  const visit = (path) => p.goto(origin + path, { waitUntil: "networkidle" });
  await visit("/admin/dashboard");
  assert.match(p.url(), /login/);
  await fill("email", "staff@example.org");
  await fill("password", pass);
  await click("Sign in");
  await p.locator("summary").first().click();
  for (const [k, v] of Object.entries({
    name: "Test bag",
    category: "Travel",
    price: "5000",
    stock: "2",
  }))
    await fill(k, v);
  await p.locator("[name=photo]").setInputFiles({
    name: "photo.png",
    mimeType: "image/png",
    buffer: await sharp({
      create: { width: 80, height: 60, channels: 3, background: "green" },
    })
      .png()
      .toBuffer(),
  });
  await click("Save product");
  await p.getByText(/Test bag · 2/).waitFor();
  await checkLayout("dashboard");
  console.log("PASS staff login, protected dashboard, product creation and responsive layout");
  await click("Sign out");
  await p.waitForURL(origin + "/");
  await visit("/category?category=Travel");
  const photo = p.getByRole("img", { name: "Test bag" });
  await photo.waitFor();
  assert.equal(await photo.evaluate((i) => i.naturalWidth), 80);
  await checkLayout("storefront");
  console.log("PASS image upload, database storage, public rendering and responsive layout");
  await p.getByText("Test bag").click();
  await p.waitForURL("**/product?id=*");
  await click("Add to cart");
  await p.getByText(/View cart/).click();
  await click("+");
  await p.getByText(/Total.*10,000/).waitFor();
  await p.getByText(/Checkout →/).click();
  const details = async () => {
    await fill("name", "QA Customer");
    await fill("phone", "08000000000");
    await fill("address", "Test address");
    await click("Place order");
  };
  await p.getByText("Place order").waitFor();
  await p.evaluate(() => {
    const x = document.querySelector('[name="items"]');
    const items = JSON.parse(x.value);
    items[0].price = 1;
    x.value = JSON.stringify(items);
  });
  await details();
  await p.getByRole("alert").waitFor();
  assert.equal((await db.query("select stock from products")).rows[0].stock, 2);
  console.log("PASS tampered price rollback");
  await visit("/checkout");
  await details();
  await p.getByText(/Example Bank/).waitFor();
  const receipt = p.url();
  assert.equal(
    (await db.query("select total from orders")).rows[0].total,
    10000,
  );
  assert.equal((await db.query("select stock from products")).rows[0].stock, 0);
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  console.log("PASS mobile cart, checkout, stock and receipt");
  // Reject an invalid receipt.
  await p.locator("[name=receipt]").setInputFiles({
    name: "invalid.png",
    mimeType: "image/png",
    buffer: Buffer.from("This is not a valid image"),
  });

  await p.locator("form").filter({
    has: p.locator("[name=receipt]")
  }).locator("button[type=submit]").click();

  await p.getByText(/Invalid receipt/).waitFor();

  assert.equal(
    (await db.query("SELECT count(*)::int AS count FROM payment_receipts")).rows[0].count,
    0
  );

  console.log("PASS invalid receipt rejected");

  // Generate a valid payment receipt.
  const receiptImage = await sharp({
    create: {
      width: 400,
      height: 300,
      channels: 3,
      background: "white"
    }
  }).png().toBuffer();

  const uploadReceipt = async () => {
    await p.locator("[name=receipt]").setInputFiles({
      name: "payment.png",
      mimeType: "image/png",
      buffer: receiptImage,
    });

    await p.locator("form").filter({
      has: p.locator("[name=receipt]")
    }).locator("button[type=submit]").click();

    await p.getByText(
      "Your payment receipt has been submitted successfully."
    ).waitFor();
  };

  await uploadReceipt();

  assert.equal(
    (await db.query("SELECT payment_status FROM orders")).rows[0].payment_status,
    "Awaiting Approval"
  );

  console.log("PASS valid receipt submission");

  const firstReceipt = (
    await db.query("SELECT id FROM payment_receipts")
  ).rows[0].id;

  // Verify that a customer cannot download private receipts.
  const unauthorized = await p.request.get(
    origin + "/api/admin/receipts/" + firstReceipt,
    { maxRedirects: 0 }
  );

  assert.ok(
    [302, 303, 307, 308, 401, 403].includes(unauthorized.status()),
    "Unauthorized receipt access was not blocked"
  );

  console.log("PASS unauthorized receipt access blocked");

  // Administrator login.
  await visit("/admin/login");
  await fill("email", "staff@example.org");
  await fill("password", pass);
  await click("Sign in");

  await p.getByRole("button", {
    name: "Reject payment",
    exact: true
  }).waitFor();

  // Verify authorized receipt access.
  const authorized = await p.request.get(
    origin + "/api/admin/receipts/" + firstReceipt
  );

  assert.equal(authorized.status(), 200);

  assert.match(
    authorized.headers()["content-disposition"],
    /attachment/
  );

  console.log("PASS authorized private receipt download");

  // Reject the first receipt.
  await p.locator("[name=reason]").fill(
    "Transfer could not be confirmed in the bank account."
  );

  await click("Reject payment");

  await p.getByText(
    "Payment review saved successfully."
  ).waitFor();

  assert.equal(
    (await db.query("SELECT payment_status FROM orders")).rows[0].payment_status,
    "Rejected"
  );

  console.log("PASS administrator rejection");

  // Customer resubmits after rejection.
  await p.goto(receipt);

  await p.getByText(
    /Transfer could not be confirmed/
  ).waitFor();

  await uploadReceipt();

  assert.equal(
    (await db.query("SELECT payment_status FROM orders")).rows[0].payment_status,
    "Awaiting Approval"
  );

  console.log("PASS customer receipt resubmission");

  // Approve the replacement receipt.
  await visit("/admin/dashboard");

  // Attempt approval without bank confirmation.
  await p.locator("[name=bankVerified]").evaluate(
    element => element.removeAttribute("required")
  );

  await click("Approve payment");

  await p.getByText(
    "Confirm the actual bank transfer before approving."
  ).waitFor();

  assert.equal(
    (await db.query(
      "SELECT payment_status FROM orders"
    )).rows[0].payment_status,
    "Awaiting Approval"
  );

  console.log("PASS approval without bank confirmation blocked");

  await visit("/admin/dashboard");

  // Open the same pending receipt in two administrator tabs.
  const secondContext = await p.context().browser().newContext({
    storageState: await p.context().storageState()
  });

  const secondAdmin = await secondContext.newPage();

  await secondAdmin.goto(
    origin + "/admin/dashboard",
    { waitUntil: "networkidle" }
  );

  await p.locator("[name=bankVerified]").check();
  await secondAdmin.locator("[name=bankVerified]").check();

  // Submit both approvals concurrently.
  await Promise.all([
    click("Approve payment"),
    secondAdmin.getByRole("button", {
      name: "Approve payment",
      exact: true
    }).click()
  ]);

  await Promise.all([
    p.waitForURL(/success=payment-reviewed|error=already-reviewed/),
    secondAdmin.waitForURL(/success=payment-reviewed|error=already-reviewed/)
  ]);

  const outcomes = [p.url(), secondAdmin.url()];

  assert.equal(
    outcomes.filter(u => u.includes("success=payment-reviewed")).length,
    1
  );

  assert.equal(
    outcomes.filter(u => u.includes("error=already-reviewed")).length,
    1
  );

  const approvalCount = (
    await db.query(
      "SELECT count(*)::int AS count FROM payment_audit WHERE new_status='Approved'"
    )
  ).rows[0].count;

  assert.equal(approvalCount, 1);

  console.log("PASS concurrent and duplicate payment approval blocked");

  await secondContext.close();

  await visit("/admin/dashboard?success=payment-reviewed");

  await p.getByText(
    "Payment review saved successfully."
  ).waitFor();

  const approvedOrder = (
    await db.query("SELECT status, payment_status FROM orders")
  ).rows[0];

  assert.equal(approvedOrder.status, "Paid");
  assert.equal(approvedOrder.payment_status, "Approved");

  assert.equal(
    await p.getByRole("button", {
      name: "Approve payment",
      exact: true
    }).count(),
    0
  );

  console.log("PASS payment approval and approval button removal");

  // Confirm payment audit history.
  const history = (
    await db.query(
      "SELECT action, new_status, admin_id FROM payment_audit ORDER BY created_at"
    )
  ).rows;

  assert.equal(history.length, 4);

  assert.deepEqual(
    history.map(x => x.new_status),
    ["Awaiting Approval", "Rejected", "Awaiting Approval", "Approved"]
  );

  assert.ok(history[1].admin_id);
  assert.ok(history[3].admin_id);

  console.log("PASS payment audit history");
  await click("Mark Dispatched");
  await click("Mark Delivered");
  await p.getByText(/Delivered ·/).waitFor();
  await p.goto(receipt);
  await p.getByText(/Delivered/).waitFor();
  console.log("PASS manual verification and fulfillment");
  await db.exec("update products set stock=1");
  await visit("/product?id=1");
  await click("Add to cart");
  await visit("/checkout");
  await details();
  await p.getByText(/Example Bank/).waitFor();
  await visit("/admin/dashboard");
  await click("Mark Cancelled");
  await p.getByText(/Cancelled ·/).waitFor();
  assert.equal((await db.query("select stock from products")).rows[0].stock, 1);
  console.log("PASS cancellation restores reserved stock");
} finally {
  await browser?.close();
  server.kill();
  await socket.stop();
  await db.close();
}
