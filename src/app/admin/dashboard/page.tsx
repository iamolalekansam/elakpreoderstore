import Photo from "./photo";
import { logout, requireAdmin, saveProduct, transition, reviewPaymentReceipt, archiveProduct, createProductCategory, setShippingFee } from "@/actions";
import { database } from "@/db";
import { orders, products } from "@/db/schema";
import { desc, sql } from "drizzle-orm";
import { money, nextOrderStatuses, canSetShippingFee, type Item } from "@/store";
export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; page?: string; success?: string }>;
}) {
  await requireAdmin();
  const { error, page, success } = await searchParams;
  const n = Math.min(100000, Math.max(1, parseInt(page || "1", 10) || 1));
  const db = database();
  const list = await db.select().from(products).orderBy(products.name);
  const {rows: categoryRows} = await db.$client.query<{name:string}>("select name from product_categories union select category from products order by name");
  const [{ total, pending }] = (await db.execute<{total: number; pending: number}>(sql`select count(*)::int as total, count(*) filter (where status = 'Pending Payment')::int as pending from orders`)).rows;
  const sales = await db
    .select()
    .from(orders)
    .orderBy(desc(orders.id))
    .limit(25)
    .offset((n - 1) * 25);

  const orderIds = sales.map(o => o.id);

  const paymentRows = (
    await db.$client.query(
      `SELECT id, payment_status, shipping_fee
       FROM orders
       WHERE id = ANY($1::int[])`,
      [orderIds]
    )
  ).rows;

  const paymentStatuses = new Map<number, string>(
    paymentRows.map(r => [r.id, r.payment_status])
  );

  const shippingFees = new Map<number, number | null>(paymentRows.map(r => [r.id, r.shipping_fee]));

  const receipts = (
    await db.$client.query(
      `SELECT id, order_id, status, rejection_reason,
              uploaded_at, reviewed_at, reviewed_by
       FROM payment_receipts
       WHERE order_id = ANY($1::int[])
       ORDER BY uploaded_at DESC`,
      [orderIds]
    )
  ).rows;

  const audit = (
    await db.$client.query(
      `SELECT id, order_id, action, previous_status,
              new_status, admin_id, reason, created_at
       FROM payment_audit
       WHERE order_id = ANY($1::int[])
       ORDER BY created_at DESC`,
      [orderIds]
    )
  ).rows;

  return (
    <main className="admin-main">
      <div className="admin-heading">
        <div><p className="eyebrow">ELAK STORE · ADMIN</p><h1>Store dashboard</h1><p>Manage products, payments and fulfilment.</p></div>
        <form action={logout}><button>Sign out</button></form>
      </div>
      <div className="admin-stats">
        <div className="stat"><p>Total orders</p><strong>{total}</strong></div>
        <div className="stat"><p>Awaiting payment</p><strong>{pending}</strong></div>
        <div className="stat"><p>Products in catalogue</p><strong>{list.filter(p => !p.archivedAt).length}</strong></div>
      </div>
      <nav className="admin-nav" aria-label="Dashboard sections"><a href="#orders">Orders</a><a href="#inventory">Inventory</a></nav>
      <div className="admin-columns">
      <section className="admin-panel" id="orders">
      <div className="panel-title"><h2>Orders</h2></div>
      <p>
        Approve receipts only after matching the reference and amount in your bank
        statement. Cancelling releases stock.
      </p>
      {sales.length === 0 && <div className="admin-empty">No orders on this page.</div>}
      {success === "payment-reviewed" && (
        <p role="status" style={{ color: "#166534" }}>
          Payment review saved successfully.
        </p>
      )}

      {error && [
        "invalid-review",
        "reason-required",
        "bank-verification",
        "already-reviewed"
      ].includes(error) && (
        <p role="alert" style={{ color: "#b91c1c" }}>
          {error === "reason-required"
            ? "Enter a rejection reason."
            : error === "bank-verification"
              ? "Confirm the actual bank transfer before approving."
              : "This receipt cannot be reviewed. Refresh and try again."}
        </p>
      )}

      {sales.map((o) => (
        <article className="order-card" key={o.id}>
          <div className="order-top"><b className={"status-pill " + (o.status === "Pending Payment" ? "pending" : o.status === "Cancelled" ? "cancelled" : "")}>{o.status} · {money(o.total)}</b></div>
          <p className="order-ref">
            {o.reference} · {o.createdAt?.toISOString()}
          </p>
          <p>
            {o.customerName} · {o.customerPhone} · {o.deliveryAddress}
          </p>
          {(o.items as Item[]).map((i) => (
            <p key={i.id}>
              {i.quantity} × {i.name} · {money(i.price)}
            </p>
          ))}
          <section style={{
            padding: 12,
            margin: "12px 0",
            border: "1px solid #d1d5db",
            borderRadius: 8
          }}>
            <h3>Payment verification</h3>

            <p>
              Payment status: <strong>
                {paymentStatuses.get(o.id)}
              </strong>
            </p>

            {receipts.filter(r => r.order_id === o.id).map(r => (
              <div key={r.id} style={{
                padding: 10,
                marginBottom: 10,
                borderBottom: "1px solid #ddd"
              }}>
                <p>Receipt status: <strong>{r.status}</strong></p>
                <p>
                  Uploaded: {new Date(r.uploaded_at).toLocaleString()}
                </p>

                <a href={"/api/admin/receipts/" + r.id}>
                  Download payment receipt
                </a>

                {r.rejection_reason && (
                  <p>Rejection reason: {r.rejection_reason}</p>
                )}

                {r.reviewed_at && (
                  <p>
                    Reviewed by admin #{r.reviewed_by} ·{" "}
                    {new Date(r.reviewed_at).toLocaleString()}
                  </p>
                )}

                {r.status === "Awaiting Approval" &&
                 o.status === "Pending Payment" && (
                  <>
                    <form action={reviewPaymentReceipt}>
                      <input type="hidden" name="receiptId" value={r.id} />
                      <input type="hidden" name="decision" value="Approved" />

                      <label>
                        <input
                          type="checkbox"
                          name="bankVerified"
                          value="yes"
                          required
                        />
                        I have confirmed the payment in our bank account.
                      </label>

                      <button type="submit">
                        Approve payment
                      </button>
                    </form>

                    <form action={reviewPaymentReceipt}>
                      <input type="hidden" name="receiptId" value={r.id} />
                      <input type="hidden" name="decision" value="Rejected" />

                      <label>
                        Rejection reason
                        <textarea
                          name="reason"
                          required
                          maxLength={500}
                          placeholder="Explain why the receipt was rejected"
                        />
                      </label>

                      <button type="submit">
                        Reject payment
                      </button>
                    </form>
                  </>
                )}
              </div>
            ))}

            <details>
              <summary>Payment audit history</summary>

              {audit.filter(a => a.order_id === o.id).map(a => (
                <div key={a.id}>
                  <p>
                    {a.action} · {a.previous_status} → {a.new_status}
                  </p>
                  <p>
                    {new Date(a.created_at).toLocaleString()}
                    {a.admin_id ? " · Admin #" + a.admin_id : " · Customer"}
                  </p>
                  {a.reason && <p>Reason: {a.reason}</p>}
                </div>
              ))}
            </details>
          </section>

          <form action={transition}>
            <input type="hidden" name="id" value={o.id} />
            {nextOrderStatuses(o.status, paymentStatuses.get(o.id) || "").map((s) => (
              <button key={s} name="status" value={s}>
                Mark {s}
              </button>
            ))}
          </form>
          {canSetShippingFee(o.status, paymentStatuses.get(o.id) || "") && (
            <form action={setShippingFee}>
              <input type="hidden" name="id" value={o.id} />
              <label>Shipping fee in naira (not part of the product payment)
                <input type="number" name="fee" min="0" max="2147483647" step="1" required defaultValue={shippingFees.get(o.id) ?? ""} />
              </label>
              <button>Save and notify customer</button>
            </form>
          )}
        </article>
      ))}
      <div className="pagination">
      {n > 1 && <a href={"?page=" + (n - 1)}>Newer orders </a>}
      {sales.length === 25 && <a href={"?page=" + (n + 1)}>Older orders</a>}
      </div>
      </section>
      <section className="admin-panel" id="inventory"><div className="panel-title"><h2>Inventory</h2></div>
      <p>Upload product photos, manage prices and update available preorder units.</p>
      {error && (
        <p role="alert">
          {error === "photo"
            ? "Choose a valid JPG, PNG or WebP up to 3 MB and 30 megapixels."
            : "Refresh and check stock, price and image URL before retrying."}
        </p>
      )}
      <form action={createProductCategory}>
        <label>New product type / category<input name="categoryName" maxLength={50} required /></label>
        <button>Create product type</button>
      </form>
      <p>Product types: {categoryRows.map(c => c.name).join(", ") || "No categories yet"}</p>
      <datalist id="product-categories">{categoryRows.map(c => <option key={c.name} value={c.name} />)}</datalist>
      {[undefined, ...list].map((p) => (
        <details className="inventory-item" key={p?.id || 0}>
          <summary>
            {p ? p.name + " · " + p.stock + " available" + (p.archivedAt ? " · Archived" : "") : "＋ Add product"}
          </summary>
          <form action={saveProduct}>
            <input type="hidden" name="id" value={p?.id || ""} />
            <input type="hidden" name="previous" value={p?.stock ?? 0} />
            <label>
              Name
              <input
                name="name"
                required
                maxLength={100}
                defaultValue={p?.name}
              />
            </label>
            <label>
              Category
              <input
                name="category"
                list="product-categories"
                required
                maxLength={50}
                defaultValue={p?.category}
              />
            </label>
            <label>
              Price in naira
              <input
                type="number"
                min="1"
                required
                name="price"
                defaultValue={p?.price}
              />
            </label>
            <label>
              Available units
              <input
                type="number"
                min="0"
                required
                name="stock"
                defaultValue={p?.stock}
              />
            </label>
            <Photo current={p?.images?.[0]} />{" "}
            <label>
              Description
              <textarea
                name="description"
                defaultValue={p?.description || ""}
              />
            </label>
            <button>Save product</button>
          </form>
          {p && <form action={archiveProduct}>
            <input type="hidden" name="id" value={p.id} />
            <p>{p.archivedAt ? "This product is hidden from the store." : "Archiving removes this product from the store while preserving stock and order history."}</p>
            <button name="operation" value={p.archivedAt ? "restore" : "archive"}>{p.archivedAt ? "Restore product" : "Archive product"}</button>
          </form>}
        </details>
      ))}
      </section>
      </div>
    </main>
  );
}
export const dynamic = "force-dynamic";
