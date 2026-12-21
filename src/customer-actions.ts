"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { compare, hash } from "bcryptjs";
import { database } from "@/db";
import { customerSession } from "./customer-session";

const usernamePattern = /^[a-z0-9][a-z0-9_.-]{2,49}$/;
function credentials(f: FormData) {
  const username = String(f.get("username") || "").trim().toLowerCase();
  const password = String(f.get("password") || "");
  return { username, password };
}

// Rate-limit both IP and username, including failures for nonexistent users.
async function attempt(action: string, username: string) {
  const ip = (await headers()).get("x-vercel-forwarded-for")?.split(",")[0]?.trim() || "local";
  const pool = database().$client;
  await pool.query("delete from attempts where expires < now()-interval '1 day'");
  const keys = [`customer:${action}:ip:${ip.slice(0,100)}`, `customer:${action}:user:${username}`];
  const { rows } = await pool.query(
    "insert into attempts(bucket,hits,expires) select unnest($1::text[]),1,now()+interval '10 minutes' on conflict(bucket) do update set hits=case when attempts.expires<=now() then 1 else attempts.hits+1 end, expires=case when attempts.expires<=now() then excluded.expires else attempts.expires end returning hits",
    [keys]
  );
  return rows.every(r => r.hits <= 10);
}

export async function registerCustomer(f: FormData) {
  const {username, password} = credentials(f);
  const name = String(f.get("name") || "").trim();
  if (!usernamePattern.test(username) || !name || name.length > 100 ||
      password.length < 12 || Buffer.byteLength(password) > 72 || password !== f.get("confirm"))
    redirect("/account/register?error=invalid");
  if (!(await attempt("register", username))) redirect("/account/register?error=limit");
  const session = await customerSession();
  const { rows } = await database().$client.query<{ id: string }>(
    "insert into customer_accounts(username,display_name,hashed_password) values($1,$2,$3) on conflict(username) do nothing returning id",
    [username, name, await hash(password, 12)]
  );
  if (!rows[0]) redirect("/account/register?error=unavailable");
  session.customerId = rows[0].id;
  await session.save();
  redirect("/account");
}

// Valid fixed bcrypt work factor keeps nonexistent usernames on a similar timing path.
const DUMMY_HASH = "$2b$12$C6UzMDM.H6dfI/f/IKcEe.3wUBQuqhW1ZlB0VnwLYTYzWjQmRK8d6";
export async function loginCustomer(f: FormData) {
  const {username, password} = credentials(f);
  if (!usernamePattern.test(username) || !password || Buffer.byteLength(password) > 72)
    redirect("/account/login?error=invalid");
  if (!(await attempt("login", username))) redirect("/account/login?error=limit");
  const {rows} = await database().$client.query<{id: string; hashed_password: string}>(
    "select id, hashed_password from customer_accounts where username=$1", [username]
  );
  const valid = await compare(password, rows[0]?.hashed_password || DUMMY_HASH);
  if (!rows[0] || !valid) redirect("/account/login?error=invalid");
  const session = await customerSession();
  session.customerId = rows[0].id;
  await session.save();
  redirect("/account");
}

export async function logoutCustomer() {
  (await customerSession()).destroy();
  redirect("/account/login");
}
