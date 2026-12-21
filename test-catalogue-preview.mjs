import assert from "node:assert/strict";
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
const catalogue = JSON.parse(await readFile("catalogue.json","utf8"));
const origin = "http://127.0.0.1:3330";
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next","start","-p","3330","-H","127.0.0.1"], {
  stdio:"inherit", env:{...process.env, VERCEL_ENV:"preview", DATABASE_URL:"", BANK_NAME:"", BANK_ACCOUNT_NAME:"", BANK_ACCOUNT_NUMBER:""}
});
let browser;
try {
  for(let i=0;i<60;i++){
    if(await fetch(origin).then(r=>r.ok).catch(()=>false)) break;
    await new Promise(r=>setTimeout(r,250));
  }
  browser=await chromium.launch(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH}: {});
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.goto(origin, {waitUntil:"networkidle"});
  assert.equal(await page.getByRole("button",{name:"Preorders closed",exact:true}).count(),4);
  const firstCardTop = await page.locator(".product-card").first().evaluate(el=>el.getBoundingClientRect().top);
  assert.ok(firstCardTop < 600, "Catalogue must begin within the initial mobile viewport");
  await page.goto(origin+"/category", {waitUntil:"networkidle"});
  assert.equal(await page.getByRole("button",{name:"Preorders closed",exact:true}).count(),4);
  for(const item of catalogue){
    const card=page.locator("article").filter({has:page.getByRole("heading",{name:item.name,exact:true})});
    assert.equal(await card.count(),1);
    assert.ok(await card.getByRole("button",{name:"Preorders closed"}).isDisabled());
    assert.ok((await card.innerText()).includes(new Intl.NumberFormat("en-NG",{style:"currency",currency:"NGN",maximumFractionDigits:0}).format(item.price)));
    await card.scrollIntoViewIfNeeded();
    await card.getByRole("img",{name:item.name}).evaluate(img=>img.decode());
  }
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(process.env.ELAK_SCREENSHOT_DIR) await page.screenshot({path:process.env.ELAK_SCREENSHOT_DIR+"/opening-catalogue-mobile.png",fullPage:true});
  await page.setViewportSize({width:1366,height:900});
  if(process.env.ELAK_SCREENSHOT_DIR) await page.screenshot({path:process.env.ELAK_SCREENSHOT_DIR+"/opening-catalogue-desktop.png",fullPage:true});
  await page.getByRole("heading",{name:catalogue[2].name,exact:true}).click();
  await page.waitForURL("**/product?id=*");
  await page.getByText("Contact us to confirm delivery timeline").waitFor();
  assert.ok(await page.getByRole("button",{name:"Preorders closed"}).isDisabled());
  await page.goto(origin+"/contact");
  await page.getByRole("link",{name:"Call Elak"}).waitFor();
  assert.ok(await page.getByRole("link",{name:"Call Elak"}).getAttribute("href"));
  console.log("PASS preview catalogue, actual photos, correct prices, disabled orders, product detail and contact page");
} finally { await browser?.close(); server.kill(); }
