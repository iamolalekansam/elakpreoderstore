import Photo from "./photo";
import ShareProduct from "../../product/share";
import { logout, requireAdmin, saveProduct, transition, reviewPaymentReceipt, archiveProduct, createProductCategory, setShippingFee, setPreorderFee } from "@/actions";
import { database } from "@/db";
import { orders, products } from "@/db/schema";
import { desc, sql, eq } from "drizzle-orm";
import { money, nextOrderStatuses, canSetShippingFee, effectiveAvailability, availabilityOptions, paymentLabels, preorderNext, milestones, outstanding, type PaymentObligation, type PaymentType, type Item } from "@/store";
export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; page?: string; success?: string; type?: string }>;
}) {
  await requireAdmin();
  const { error, page, success, type } = await searchParams;
  const filter = type === "preorder" || type === "regular" ? type : undefined;
  const n = Math.min(100000, Math.max(1, parseInt(page || "1", 10) || 1));
  const db = database();
  const list = await db.select().from(products).orderBy(products.name);
  const {rows: categoryRows} = await db.$client.query<{name:string}>("select name from product_categories union select category from products order by name");
  const [{ total, pending, preorders }] = (await db.execute<{total: number; pending: number; preorders:number}>(sql`select count(*)::int as total, count(*) filter (where status = 'Pending Payment' or status = 'Pre-order placed')::int as pending, count(*) filter (where order_type='preorder')::int as preorders from orders`)).rows;
  const sales = await db
    .select()
    .from(orders)
    .where(filter ? eq(orders.orderType,filter) : undefined)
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

  const {rows: obligations} = await db.$client.query<PaymentObligation & {order_id:number}>("select order_id,payment_type,amount,status from order_payments where order_id=any($1::int[]) order by payment_type",[orderIds]);
  const receipts = (
    await db.$client.query(
      `SELECT id, order_id, payment_type, expected_amount, status, rejection_reason,
              uploaded_at, reviewed_at, reviewed_by
       FROM payment_receipts
       WHERE order_id = ANY($1::int[])
       ORDER BY uploaded_at DESC`,
      [orderIds]
    )
  ).rows;

  const audit = (
    await db.$client.query(
      `SELECT id, order_id, payment_type, action, previous_status,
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
        <div className="stat"><p>Pre-orders</p><strong>{preorders}</strong></div>
        <div className="stat"><p>Products in catalogue</p><strong>{list.filter(p => !p.archivedAt).length}</strong></div>
      </div>
      <nav className="admin-nav" aria-label="Dashboard sections"><a href="#orders">Orders</a><a href="#inventory">Inventory</a></nav>
      <div className="admin-columns">
      <section className="admin-panel" id="orders">
      <div className="panel-title"><h2>{filter === "preorder" ? "Pre-orders" : filter === "regular" ? "Regular orders" : "Orders"}</h2></div>
      <nav className="category-tabs" aria-label="Order filters"><a href="?">All orders</a><a href="?type=regular">Regular orders</a><a href="?type=preorder">Pre-orders</a></nav>
      {success === "fee" && <p role="status">Fee communicated in customer order tracking.</p>}
      {error === "fee" && <p role="alert">This fee cannot be changed at the current stage or with a pending or approved receipt.</p>}
      <p>
        Approve receipts only after matching the reference and amount in your bank
        statement. Cancelling a regular order releases reserved stock.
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

      {sales.map((o) => {
        const payments = obligations.filter(p=>p.order_id===o.id);
        const isPreorder = o.orderType === "preorder";
        const balance = outstanding(payments);
        return (
        <article className="order-card" key={o.id}>
          <div className="order-top"><b className={"status-pill " + (o.status === "Pending Payment" ? "pending" : o.status === "Cancelled" ? "cancelled" : "")}>{o.status} · {money(o.total)}</b>{isPreorder && <span className="stock">Pre-order</span>}</div>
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
          {isPreorder && <div className="payment-stage">
            <p>Estimated arrival in Nigeria: {o.arrivalMonths} months from order date</p>
            <p>Agreement accepted: {o.termsAcceptedAt?.toLocaleString("en-NG",{timeZone:"Africa/Lagos"})} · {o.termsVersion}</p>
            <details><summary>Accepted terms</summary><p>{o.termsText}</p></details>
            <p>Known outstanding balance: <strong>{money(balance.amount)}</strong>{balance.unknown > 0 && " + "+balance.unknown+" unannounced fee(s)"}</p>
            {o.status !== "Cancelled" && <ol className="preorder-milestones">{milestones.map((m,i)=><li key={m}>{i<=milestones.indexOf(o.status as typeof milestones[number]) ? "✓ " : ""}{m}{m===o.status ? " (current)" : ""}</li>)}</ol>}
            {payments.map(p=><div key={p.payment_type} className="payment-stage">
              <strong>{paymentLabels[p.payment_type]}</strong><p>{p.amount === null ? "Fee not yet communicated" : money(p.amount)} · {p.status}</p>
              {p.payment_type !== "product" && ["Awaiting Fee","Unpaid","Rejected"].includes(p.status) &&
                (p.payment_type === "international_shipping" ? [milestones[3],milestones[4]] : [milestones[6],milestones[7]]).some(stage=>stage===o.status) &&
                <form action={setPreorderFee}>
                  <input type="hidden" name="id" value={o.id}/><input type="hidden" name="paymentType" value={p.payment_type}/>
                  <label>Enter fee in naira (0 only if explicitly waived)<input name="fee" type="number" min="0" max="2147483647" step="1" required defaultValue={p.amount ?? ""}/></label><button>Communicate fee</button>
                </form>}
            </div>)}
          </div>}
          <section style={{
            padding: 12,
            margin: "12px 0",
            border: "1px solid #d1d5db",
            borderRadius: 8
          }}>
            <h3>Payment verification</h3>

            <p>
              {isPreorder ? "Product payment status:" : "Payment status:"} <strong>
                {paymentStatuses.get(o.id)}
              </strong>
            </p>

            {receipts.filter(r => r.order_id === o.id).map(r => (
              <div key={r.id} style={{
                padding: 10,
                marginBottom: 10,
                borderBottom: "1px solid #ddd"
              }}>
                <p>{paymentLabels[r.payment_type as PaymentType]} · {money(r.expected_amount ?? payments.find(p=>p.payment_type===r.payment_type)?.amount ?? o.total)}</p>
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
                 (isPreorder ? o.status !== "Cancelled" : o.status === "Pending Payment") && (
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
                    {paymentLabels[a.payment_type as PaymentType]} · {a.action} · {a.previous_status} → {a.new_status}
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
            {(isPreorder ? preorderNext(o.status,payments) : nextOrderStatuses(o.status, paymentStatuses.get(o.id) || "")).map((s) => (
              <button key={s} name="status" value={s}>
                Mark {s}
              </button>
            ))}
          </form>
          {!isPreorder && canSetShippingFee(o.status, paymentStatuses.get(o.id) || "") && (
            <form action={setShippingFee}>
              <input type="hidden" name="id" value={o.id} />
              <label>Shipping fee in naira (not part of the product payment)
                <input type="number" name="fee" min="0" max="2147483647" step="1" required defaultValue={shippingFees.get(o.id) ?? ""} />
              </label>
              <button>Save and notify customer</button>
            </form>
          )}
        </article>
      );})}
      <div className="pagination">
      {n > 1 && <a href={"?page=" + (n - 1)+(filter ? "&type="+filter : "")}>Newer orders </a>}
      {sales.length === 25 && <a href={"?page=" + (n + 1)+(filter ? "&type="+filter : "")}>Older orders</a>}
      </div>
      </section>
      <section className="admin-panel" id="inventory"><div className="panel-title"><h2>Inventory</h2></div>
      <p>Upload product photos, manage prices and manage local inventory and pre-order availability.</p>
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
            {p ? p.name + " · " + p.stock + " available · " + effectiveAvailability(p.stock,p.availability) + (p.archivedAt ? " · Archived" : "") : "＋ Add product"}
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
              Local stock units
              <input
                type="number"
                min="0"
                required
                name="stock"
                defaultValue={p?.stock}
              />
            </label>
            <label>Product availability<select name="availability" defaultValue={p?.availability || "In Stock"}>{availabilityOptions.map(a=><option key={a}>{a}</option>)}</select></label>
            <label>Estimated pre-order arrival in Nigeria (months)<input name="arrivalMonths" type="number" min="1" max="24" step="1" required defaultValue={p?.arrivalMonths ?? 3}/></label>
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
          {p && !p.archivedAt && <ShareProduct path={"/product/"+p.slug} name={p.name} compact/>}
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
