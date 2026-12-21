import { createHmac } from "node:crypto";
import { getIronSession } from "iron-session";
import { cookies } from "next/headers";
import { database } from "@/db";

const COOKIE = "elak-customer";
export async function customerSession() {
  let secret = process.env.SESSION_SECRET;
  if (!secret && process.env.VERCEL_ENV === "preview") {
    const result = await database().$client.query("select secret from preview_sessions where id=1");
    secret = result.rows[0]?.secret;
  }
  if (!secret || secret.length < 32) throw Error("Missing customer session configuration");
  return getIronSession<{ customerId?: string }>(await cookies(), {
    cookieName: COOKIE,
    // Domain separation prevents an admin cookie being accepted as a customer session.
    password: createHmac("sha256", secret).update("elak/customer/session/v1").digest("hex"),
    ttl: 86400,
    cookieOptions: { secure: process.env.NODE_ENV === "production", httpOnly: true, sameSite: "lax", path: "/" },
  });
}

export async function currentCustomer() {
  if (!(await cookies()).has(COOKIE)) return null;
  const { customerId } = await customerSession();
  if (!customerId) return null;
  const { rows } = await database().$client.query<{ id: string; username: string; display_name: string }>(
    "select id, username, display_name from customer_accounts where id=$1", [customerId]
  );
  return rows[0] || null;
}
