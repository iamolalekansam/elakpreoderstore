"use server";
import sharp from "sharp";
import { database } from "@/db";
import { getIronSession } from "iron-session";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { compare, hash } from "bcryptjs";
import { setupConfig, verifySetupToken } from "./admin-setup";
import { bank, nextOrderStatuses, canSetShippingFee, type Item } from "./store";
import { reserveOrder } from "./checkout";
import { currentCustomer } from "./customer-session";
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
  return id;
}
async function allowed(action: string) {
  const key =
    action +
    ((await headers()).get("x-vercel-forwarded-for")?.split(",")[0] || "local");
  await pool().query("delete from attempts where expires < now()-interval '1 day'");
  const result = await pool().query(
    "insert into attempts values ($1,1,now()+interval '10 minutes') on conflict(bucket) do update set hits=case when attempts.expires<=now() then 1 else attempts.hits+1 end, expires=case when attempts.expires<=now() then excluded.expires else attempts.expires end returning hits",
    [key],
  );
  return result.rows[0].hits <= 10;
}
export async function activateAdmin(f: FormData) {
  const config = setupConfig();
  if (!config) redirect("/admin/login");
  if (!(await allowed("activate"))) redirect("/admin/setup?error=limit");
  const email = String(f.get("email") || "").trim().toLowerCase();
  const token = String(f.get("code") || "").trim();
  const password = String(f.get("password") || "");
  if (email !== config.email || !verifySetupToken(token, config.digest))
    redirect("/admin/setup?error=invalid");
  if (password.length < 14 || Buffer.byteLength(password) > 72 || password !== f.get("confirm"))
    redirect("/admin/setup?error=password");
  const verifier = await hash(password, 12);
  const client = await pool().connect();
  let adminId: number | undefined;
  try {
    await client.query("BEGIN");
    // Serialize first-account creation: a copied or concurrently submitted
    // activation code cannot create another staff account after the first.
    await client.query("LOCK TABLE admin_users IN SHARE ROW EXCLUSIVE MODE");
    if (config.expires > Date.now()) {
      const saved = await client.query(
        "INSERT INTO admin_users(email,hashed_password) SELECT $1,$2 WHERE NOT EXISTS (SELECT 1 FROM admin_users) RETURNING id",
        [email, verifier],
      );
      adminId = saved.rows[0]?.id;
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  if (!adminId) redirect("/admin/login");
  const s = await session();
  s.id = adminId;
  await s.save();
  redirect("/admin/dashboard");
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
            "update products set name=$1,category=$2,price=$3,stock=$4,description=$5,images=case when $9 and (images[1] like '/api/photo?%' or images[1] like '/products/%') then images else $6::text[] end where id=$7 and stock=$8 returning id,images",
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
    if (saved) await client.query("insert into product_categories(name) values($1) on conflict do nothing", [values[1]]);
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
  const adminId = await requireAdmin();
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
      nextOrderStatuses(order.status, order.payment_status).includes(status)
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
      await client.query("insert into order_tracking_events(order_id,status,staff_id) values($1,$2,$3)", [id,status,adminId]);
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
  let ref: string;
  try {
    const customer = await currentCustomer();
    ref = await reserveOrder(pool(), f, customer?.id ?? null);
  } catch {
    redirect("/checkout?error=order");
  }
  revalidatePath("/", "layout");
  redirect("/order-confirmation?ref=" + ref);
}

export async function submitPaymentReceipt(f: FormData) {
  const ref = field(f, "reference", 36);

  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(ref)) {
    redirect("/");
  }

  const destination = "/order-confirmation?ref=" + ref;
  const customer = await currentCustomer();

  if (!(await allowed("receipt-upload"))) {
    redirect(destination + "&error=limit");
  }

  const file = f.get("receipt");

  if (!(file instanceof File)) {
    redirect(destination + "&error=receipt");
  }

  const { validateReceipt } = await import("./payment-validation");

  let receipt;

  try {
    receipt = await validateReceipt(file);
  } catch {
    redirect(destination + "&error=receipt");
  }

  const client = await pool().connect();
  let accepted = false;

  try {
    await client.query("BEGIN");

    const [order] = (
      await client.query(
        "SELECT id, status, payment_status FROM orders WHERE reference=$1 AND (customer_id IS NULL OR customer_id=$2::uuid) FOR UPDATE",
        [ref, customer?.id ?? null]
      )
    ).rows;

    if (
      order &&
      order.status === "Pending Payment" &&
      ["Unpaid", "Rejected"].includes(order.payment_status)
    ) {
      const [saved] = (
        await client.query(
          `INSERT INTO payment_receipts
           (order_id, file_name, mime_type, file_data, file_size)
           VALUES ($1,$2,$3,$4,$5)
           RETURNING id`,
          [
            order.id,
            receipt.fileName,
            receipt.mimeType,
            receipt.data,
            receipt.fileSize
          ]
        )
      ).rows;

      await client.query(
        "UPDATE orders SET payment_status='Awaiting Approval' WHERE id=$1",
        [order.id]
      );

      await client.query(
        `INSERT INTO payment_audit
         (order_id, receipt_id, action, previous_status, new_status)
         VALUES ($1,$2,$3,$4,$5)`,
        [
          order.id,
          saved.id,
          "Receipt Submitted",
          order.payment_status,
          "Awaiting Approval"
        ]
      );

      accepted = true;
    }

    await client.query("COMMIT");

  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  if (!accepted) {
    redirect(destination + "&error=status");
  }

  revalidatePath("/order-confirmation");
  revalidatePath("/admin/dashboard");

  redirect(destination + "&success=receipt");
}

export async function reviewPaymentReceipt(f: FormData) {
  const adminId = await requireAdmin();

  const receiptId = field(f, "receiptId", 36);
  const decision = field(f, "decision", 20);
  const rawReason = f.get("reason");
  const reason = typeof rawReason === "string"
    ? rawReason.trim()
    : "";

  const destination = "/admin/dashboard";

  if (
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(receiptId) ||
    !["Approved", "Rejected"].includes(decision)
  ) {
    redirect(destination + "?error=invalid-review");
  }

  if (decision === "Rejected" && (!reason || reason.length > 500)) {
    redirect(destination + "?error=reason-required");
  }

  if (
    decision === "Approved" &&
    f.get("bankVerified") !== "yes"
  ) {
    redirect(destination + "?error=bank-verification");
  }

  const client = await pool().connect();
  let reviewed = false;

  try {
    await client.query("BEGIN");

    const [order] = (
      await client.query(
        `SELECT o.id, o.status, o.payment_status
         FROM orders o
         JOIN payment_receipts r ON r.order_id = o.id
         WHERE r.id = $1
         FOR UPDATE OF o`,
        [receiptId]
      )
    ).rows;

    if (
      order &&
      order.status === "Pending Payment" &&
      order.payment_status === "Awaiting Approval"
    ) {
      const result = await client.query(
        `UPDATE payment_receipts
         SET status = $1,
             rejection_reason = $2,
             reviewed_at = now(),
             reviewed_by = $3
         WHERE id = $4
           AND status = 'Awaiting Approval'
         RETURNING id`,
        [
          decision,
          decision === "Rejected" ? reason : null,
          adminId,
          receiptId
        ]
      );

      if (result.rowCount === 1) {
        await client.query(
          `UPDATE orders
           SET payment_status = $1::varchar,
               status = CASE
                 WHEN $1::varchar = 'Approved' THEN 'Paid'
                 ELSE status
               END
           WHERE id = $2`,
          [decision, order.id]
        );

        await client.query(
          `INSERT INTO payment_audit
           (order_id, receipt_id, action,
            previous_status, new_status,
            admin_id, reason)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [
            order.id,
            receiptId,
            "Receipt " + decision,
            "Awaiting Approval",
            decision,
            adminId,
            decision === "Rejected" ? reason : null
          ]
        );

        reviewed = true;
      }
    }

    await client.query("COMMIT");

  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  if (!reviewed) {
    redirect(destination + "?error=already-reviewed");
  }

  revalidatePath("/admin/dashboard");
  revalidatePath("/order-confirmation");

  redirect(destination + "?success=payment-reviewed");
}

export async function archiveProduct(f: FormData) {
  await requireAdmin();
  const id = Number(field(f, "id"));
  const operation = field(f, "operation");
  if (!Number.isInteger(id) || id < 1 || id > 2147483647 || !["archive","restore"].includes(operation))
    redirect("/admin/dashboard?error=input");
  await pool().query(
    "update products set archived_at=case when $2::text='archive' then coalesce(archived_at,now()) else null end where id=$1",
    [id,operation]
  );
  revalidatePath("/", "layout");
  redirect("/admin/dashboard#inventory");
}

export async function createProductCategory(f: FormData) {
  await requireAdmin();
  const name = field(f, "categoryName", 50);
  await pool().query("insert into product_categories(name) values($1) on conflict do nothing", [name]);
  revalidatePath("/admin/dashboard");
  redirect("/admin/dashboard#inventory");
}

export async function setShippingFee(f: FormData) {
  await requireAdmin();
  const id = Number(field(f, "id"));
  const raw = String(f.get("fee") ?? "").trim();
  const fee = Number(raw);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647 || !/^\d+$/.test(raw) || !Number.isInteger(fee) || fee < 0 || fee > 2147483647)
    redirect("/admin/dashboard?error=input");
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const {rows} = await client.query("select status,payment_status from orders where id=$1 for update",[id]);
    if (rows[0] && canSetShippingFee(rows[0].status, rows[0].payment_status)) {
      await client.query("update orders set shipping_fee=$1, shipping_fee_updated_at=now() where id=$2 and shipping_fee is distinct from $1",[fee,id]);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
  revalidatePath("/", "layout");
  redirect("/admin/dashboard");
}
