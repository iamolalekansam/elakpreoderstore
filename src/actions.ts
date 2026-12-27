"use server";
import sharp from "sharp";
import { database } from "@/db";
import { getIronSession } from "iron-session";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { compare, hash } from "bcryptjs";
import { setupConfig, verifySetupToken } from "./admin-setup";
import { bank, nextOrderStatuses, canSetShippingFee, availabilityOptions, preorderNext, milestones, paymentTypes, type PaymentType, type Item } from "./store";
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
  const availability = String(f.get("availability") ?? "In Stock");
  const months = Number(f.get("arrivalMonths") ?? 3);
  if (
    !availabilityOptions.some(a => a === availability) || !Number.isInteger(months) || months < 1 || months > 24 ||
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
            "update products set name=$1,category=$2,price=$3,stock=$4,description=$5,images=case when $9 and (images[1] like '/api/photo?%' or images[1] like '/products/%') then images else $6::text[] end,availability=$10,arrival_months=$11 where id=$7 and stock=$8 returning id,images",
            [
              ...values,
              f.get("id"),
              f.get("previous"),
              !url && !f.has("remove"), availability, months,
            ],
          )
        : await client.query(
            "insert into products(name,category,price,stock,description,images,availability,arrival_months) values($1,$2,$3,$4,$5,$6,$7,$8) returning id,images",
            [...values,availability,months],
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
    const payments = order?.order_type === "preorder" ? (await client.query("select payment_type,amount,status from order_payments where order_id=$1",[id])).rows : [];
    if (
      order &&
      (order.order_type === "preorder" ? preorderNext(order.status,payments) : nextOrderStatuses(order.status, order.payment_status)).includes(status)
    ) {
      if (status === "Cancelled" && order.order_type !== "preorder")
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
  const group = f.get("group");
  const suffix = group === "regular" || group === "preorder" ? "&group="+group : "";
  if (!bank()) redirect("/checkout?error=bank"+suffix);
  if (!(await allowed("checkout"))) redirect("/checkout?error=limit"+suffix);
  let ref: string;
  try {
    const customer = await currentCustomer();
    ref = await reserveOrder(pool(), f, customer?.id ?? null);
  } catch {
    redirect("/checkout?error=order"+suffix);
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
  const type = String(f.get("paymentType") ?? "product") as PaymentType;
  if (!paymentTypes.includes(type)) redirect(destination + "&error=status");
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

    const [order] = (await client.query(
      "SELECT id,status,order_type FROM orders WHERE reference=$1 AND (customer_id IS NULL OR customer_id=$2::uuid) FOR UPDATE",
      [ref, customer?.id ?? null]
    )).rows;
    if (order && order.status !== "Cancelled" && (order.order_type === "preorder" || (type === "product" && order.status === "Pending Payment"))) {
      const [payment] = (await client.query("select amount,status from order_payments where order_id=$1 and payment_type=$2 for update",[order.id,type])).rows;
      if (payment && payment.amount !== null && payment.amount > 0 && ["Unpaid","Rejected"].includes(payment.status)) {
        // A single transfer must not be reused as evidence for another obligation.
        const duplicate = await client.query("select id from payment_receipts where order_id=$1 and payment_type<>$2 and file_data=$3 and status in ('Awaiting Approval','Approved')",[order.id,type,receipt.data]);
        if (!duplicate.rowCount) {
          const [saved] = (await client.query(
            "insert into payment_receipts(order_id,payment_type,file_name,mime_type,file_data,file_size,expected_amount) values($1,$2,$3,$4,$5,$6,$7) returning id",
            [order.id,type,receipt.fileName,receipt.mimeType,receipt.data,receipt.fileSize,payment.amount]
          )).rows;
          if (type === "product") await client.query("update orders set payment_status='Awaiting Approval' where id=$1",[order.id]);
          else await client.query("update order_payments set status='Awaiting Approval',updated_at=now() where order_id=$1 and payment_type=$2",[order.id,type]);
          await client.query("insert into payment_audit(order_id,receipt_id,payment_type,action,previous_status,new_status) values($1,$2,$3,'Receipt Submitted',$4,'Awaiting Approval')",[order.id,saved.id,type,payment.status]);
          accepted = true;
        }
      }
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

    const [order] = (await client.query(
      "select o.id,o.status,o.order_type,r.payment_type,r.expected_amount from orders o join payment_receipts r on r.order_id=o.id where r.id=$1 for update of o",[receiptId]
    )).rows;
    if (order && order.status !== "Cancelled" && (order.order_type === "preorder" || order.status === "Pending Payment")) {
      const type = order.payment_type as PaymentType;
      const [payment] = (await client.query("select amount,status from order_payments where order_id=$1 and payment_type=$2 for update",[order.id,type])).rows;
      if (payment && payment.amount > 0 && (order.expected_amount === null || order.expected_amount === payment.amount) && payment.status === "Awaiting Approval") {
        const result = await client.query("update payment_receipts set status=$1,rejection_reason=$2,reviewed_at=now(),reviewed_by=$3 where id=$4 and status='Awaiting Approval' returning id",[decision,decision === "Rejected" ? reason : null,adminId,receiptId]);
        if (result.rowCount === 1) {
          if (type === "product") {
            const next = decision === "Approved" ? (order.order_type === "preorder" ? milestones[1] : "Paid") : order.status;
            await client.query("update orders set payment_status=$1,status=$2 where id=$3",[decision,next,order.id]);
            if (decision === "Approved" && order.order_type === "preorder")
              await client.query("insert into order_tracking_events(order_id,status,staff_id) values($1,$2,$3)",[order.id,next,adminId]);
          } else {
            await client.query("update order_payments set status=$1,updated_at=now() where order_id=$2 and payment_type=$3",[decision,order.id,type]);
          }
          await client.query("insert into payment_audit(order_id,receipt_id,payment_type,action,previous_status,new_status,admin_id,reason) values($1,$2,$3,$4,'Awaiting Approval',$5,$6,$7)",[order.id,receiptId,type,"Receipt "+decision,decision,adminId,decision === "Rejected" ? reason : null]);
          reviewed = true;
        }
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
    const {rows} = await client.query("select status,payment_status,order_type from orders where id=$1 for update",[id]);
    if (rows[0]?.order_type === "regular" && canSetShippingFee(rows[0].status, rows[0].payment_status)) {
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

// Announce fees only at the corresponding milestone, never modify a fee with
// a pending or approved receipt. Explicit zero is a waived, audited fee.
export async function setPreorderFee(f: FormData) {
  const adminId = await requireAdmin();
  const id = Number(field(f,"id"));
  const type = field(f,"paymentType");
  const raw = String(f.get("fee") ?? "").trim();
  const amount = Number(raw);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647 || !["international_shipping","local_delivery"].includes(type) || !/^\d+$/.test(raw) || !Number.isInteger(amount) || amount > 2147483647)
    redirect("/admin/dashboard?error=input");
  const client = await pool().connect();
  let saved = false;
  try {
    await client.query("BEGIN");
    const [order] = (await client.query("select status,order_type,payment_status from orders where id=$1 for update",[id])).rows;
    const before = type === "international_shipping" ? milestones[3] : milestones[6];
    const after = type === "international_shipping" ? milestones[4] : milestones[7];
    if (order?.order_type === "preorder" && order.payment_status === "Approved" && [before,after].includes(order.status)) {
      const [payment] = (await client.query("select amount,status from order_payments where order_id=$1 and payment_type=$2 for update",[id,type])).rows;
      if (payment && ["Awaiting Fee","Unpaid","Rejected"].includes(payment.status)) {
        const next = amount === 0 ? "Approved" : "Unpaid";
        await client.query("update order_payments set amount=$1,status=$2,updated_at=now() where order_id=$3 and payment_type=$4",[amount,next,id,type]);
        await client.query("insert into payment_audit(order_id,payment_type,action,previous_status,new_status,admin_id,reason) values($1,$2,'Fee Communicated',$3,$4,$5,$6)",[id,type,payment.status,next,adminId,"Amount: "+(payment.amount === null ? "unannounced" : payment.amount)+" → "+amount+(amount === 0 ? " (waived)" : "")]);
        if (order.status !== after) {
          await client.query("update orders set status=$1 where id=$2",[after,id]);
          await client.query("insert into order_tracking_events(order_id,status,staff_id) values($1,$2,$3)",[id,after,adminId]);
        }
        saved = true;
      }
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
  revalidatePath("/","layout");
  redirect("/admin/dashboard?" + (saved ? "success=fee" : "error=fee"));
}
