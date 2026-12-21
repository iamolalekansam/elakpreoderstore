import { database } from "@/db";
import { sql } from "drizzle-orm";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const db = database();
    await db.execute(sql`select reference, customer_id, shipping_fee from orders limit 0`);
    await db.execute(sql`select archived_at from products limit 0`);
    await db.execute(sql`select id from customer_accounts limit 0`);
    await db.execute(sql`select name from product_categories limit 0`);
    await db.execute(sql`select id from order_tracking_events limit 0`);
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  }
}
