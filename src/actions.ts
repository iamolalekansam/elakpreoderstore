"use server";
import sharp from "sharp";
import { database } from "@/db";
import { getIronSession } from "iron-session";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { compare } from "bcryptjs";
import { bank, type Item } from "./store";
const pool = () => database().$client;
function field(f: FormData, key: string, max = 100) {
  const v = String(f.get(key) ?? "").trim();
  if (!v || v.length > max) throw Error("Invalid field");
  return v;
}
async function session() {
  let secret = process.env.SESSION_SECRET;
  if (!secret && process.env.VERCEL_ENV === "preview") {
    const result = await pool().query(
      "select secret from preview_sessions where id=1",
    );
    secret = result.rows[0]?.secret;
  }
  return getIronSession<{ id?: number }>(await cookies(), {
    cookieName: "elak-admin",
    password: secret || "",
    ttl: 28800,
    cookieOptions: {
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      httpOnly: true,
    },
  });
}
export async function requireAdmin() {
  const { id } = await session();
  if (
    !id ||
    !(await pool().query("select id from admin_users where id=$1", [id]))
      .rowCount
  )
    redirect("/admin/login");
}
async function allowed(action: string) {
  const key =
    action +
    ((await headers()).get("x-vercel-forwarded-for")?.split(",")[0] || "local");
  await pool().query("delete from attempts where expires < now()");
  const result = await pool().query(
    "insert into attempts values ($1,1,now()+interval '10 minutes') on conflict(bucket) do update set hits=attempts.hits+1 returning hits",
    [key],
  );
  return result.rows[0].hits <= 10;
}
export async function login(f: FormData) {
  if (!(await allowed("login"))) redirect("/admin/login?error=limit");
  const [u] = (
    await pool().query("select * from admin_users where email=$1", [
      field(f, "email", 254).toLowerCase(),
    ])
  ).rows;
  const pass = String(f.get("password") || "");
  if (
    !u ||
    Buffer.byteLength(pass) > 72 ||
    !(await compare(pass, u.hashed_password))
  )
    redirect("/admin/login?error=invalid");
  const s = await session();
  s.id = u.id;
  await s.save();
  redirect("/admin/dashboard");
}
export async function logout() {
  (await session()).destroy();
  redirect("/");
}
export async function saveProduct(f: FormData) {
  await requireAdmin();
  const price = Number(field(f, "price")),
    stock = Number(field(f, "stock"));
  const image = String(f.get("image") || "").trim();
  if (
    !Number.isInteger(price) ||
    price < 1 ||
    price > 2147483647 ||
    !Number.isInteger(stock) ||
    stock < 0 ||
    stock > 1000000 ||
    (image && (!/^https:\/\/[^\s]+$/.test(image) || image.length > 1500))
  )
    redirect("/admin/dashboard?error=input");
  const file = f.get("photo");
  let data: Buffer | undefined;
  const version = crypto.randomUUID();
  if (file && typeof file !== "string" && file.size) {
    try {
      if (file.size > 3145728) throw Error();
      const img = sharp(Buffer.from(await file.arrayBuffer()), {
        limitInputPixels: 30000000,
      });
      const meta = await img.metadata();
      if (
        !["jpeg", "png", "webp"].includes(meta.format) ||
        (meta.pages || 1) > 1
      )
        throw Error();
      data = await img
        .rotate()
        .resize(1200, 1200, { fit: "inside", withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer();
    } catch {
      redirect("/admin/dashboard?error=photo");
    }
  }
  const url = data ? "/api/photo?v=" + version : image;
  const values = [
    field(f, "name"),
    field(f, "category", 50),
    price,
    stock,
    String(f.get("description") || "").slice(0, 1500),
    url ? [url] : [],
  ];
  const client = await pool().connect();
  let stale = false;
  try {
    await client.query("BEGIN");
    const [saved] = (
      f.get("id")
        ? await client.query(
            "update products set name=$1,category=$2,price=$3,stock=$4,description=$5,images=case when $9 and images[1] like '/api/photo?%' then images else $6::text[] end where id=$7 and stock=$8 returning id,images",
            [
              ...values,
              f.get("id"),
              f.get("previous"),
              !url && !f.has("remove"),
            ],
          )
        : await client.query(
            "insert into products(name,category,price,stock,description,images) values($1,$2,$3,$4,$5,$6) returning id,images",
            values,
          )
    ).rows;
    if (!saved) stale = true;
    else if (data)
      await client.query(
        "insert into product_photos(product_id,version,data) values($1,$2,$3) on conflict(product_id) do update set version=excluded.version,data=excluded.data",
        [saved.id, version, data],
      );
    else if (!saved.images?.[0]?.startsWith("/api/photo?"))
      await client.query("delete from product_photos where product_id=$1", [
        saved.id,
      ]);
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
  if (stale) redirect("/admin/dashboard?error=stale");
  revalidatePath("/", "layout");
  redirect("/admin/dashboard");
}
export async function transition(f: FormData) {
  await requireAdmin();
  const id = Number(field(f, "id")),
    status = field(f, "status");
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const [order] = (
      await client.query("select * from orders where id=$1 for update", [id])
    ).rows;
    if (
      order &&
      (order.status === "Pending Payment"
        ? ["Paid", "Cancelled"]
        : order.status === "Paid"
          ? ["Dispatched"]
          : order.status === "Dispatched"
            ? ["Delivered"]
            : []
      ).includes(status)
    ) {
      if (status === "Cancelled")
        for (const i of order.items as Item[])
          await client.query("update products set stock=stock+$1 where id=$2", [
            i.quantity,
            i.id,
          ]);
      await client.query("update orders set status=$1 where id=$2", [
        status,
        id,
      ]);
    }
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
  revalidatePath("/", "layout");
}
export async function checkout(f: FormData) {
  if (!bank()) redirect("/checkout?error=bank");
  if (!(await allowed("checkout"))) redirect("/checkout?error=limit");
  const client = await pool().connect();
  let ref = "";
  try {
    const name = field(f, "name"),
      phone = field(f, "phone", 20),
      address = field(f, "address", 500);
    ref = field(f, "reference", 36);
    if (
      !/^[\d +()-]{7,20}$/.test(phone) ||
      phone.replace(/\D/g, "").length < 7 ||
      address.length < 5 ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
        ref,
      )
    )
      throw Error();
    const cart = JSON.parse(field(f, "items", 50000));
    if (!Array.isArray(cart) || !cart.length || cart.length > 50) throw Error();
    await client.query("BEGIN");
    const items: Item[] = [];
    let total = 0;
    for (const { id, quantity, price } of cart.sort((a, b) => a.id - b.id)) {
      if (
        !Number.isInteger(id) ||
        !Number.isInteger(quantity) ||
        quantity < 1 ||
        quantity > 99 ||
        items.some((i) => i.id === id)
      )
        throw Error();
      const [p] = (
        await client.query(
          "update products set stock=stock-$1 where id=$2 and stock>=$1 returning name,price",
          [quantity, id],
        )
      ).rows;
      if (!p || price !== p.price || price <= 0) throw Error();
      total += p.price * quantity;
      items.push({ id, name: p.name, price: p.price, quantity });
    }
    await client.query(
      "insert into orders(customer_name,customer_phone,delivery_address,items,total,reference) values($1,$2,$3,$4,$5,$6)",
      [name, phone, address, JSON.stringify(items), total, ref],
    );
    await client.query("COMMIT");
  } catch {
    await client.query("ROLLBACK");
    redirect("/checkout?error=order");
  } finally {
    client.release();
  }
  redirect("/order-confirmation?ref=" + ref);
}
