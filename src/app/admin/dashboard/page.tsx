import Photo from "./photo";
import { logout, requireAdmin, saveProduct, transition } from "@/actions";
import { database } from "@/db";
import { orders, products } from "@/db/schema";
import { desc, sql } from "drizzle-orm";
import { money, type Item } from "@/store";
export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; page?: string }>;
}) {
  await requireAdmin();
  const { error, page } = await searchParams;
  const n = Math.min(100000, Math.max(1, parseInt(page || "1", 10) || 1));
  const db = database();
  const list = await db.select().from(products).orderBy(products.name);
  const [{ total, pending }] = (await db.execute<{total: number; pending: number}>(sql`select count(*)::int as total, count(*) filter (where status = 'Pending Payment')::int as pending from orders`)).rows;
  const sales = await db
    .select()
    .from(orders)
    .orderBy(desc(orders.id))
    .limit(25)
    .offset((n - 1) * 25);
  return (
    <main className="admin-main">
      <div className="admin-heading">
        <div><p className="eyebrow">ELAK STORE · ADMIN</p><h1>Store dashboard</h1><p>Manage products, payments and fulfilment.</p></div>
        <form action={logout}><button>Sign out</button></form>
      </div>
      <div className="admin-stats">
        <div className="stat"><p>Total orders</p><strong>{total}</strong></div>
        <div className="stat"><p>Awaiting payment</p><strong>{pending}</strong></div>
        <div className="stat"><p>Products in catalogue</p><strong>{list.length}</strong></div>
      </div>
      <nav className="admin-nav" aria-label="Dashboard sections"><a href="#orders">Orders</a><a href="#inventory">Inventory</a></nav>
      <div className="admin-columns">
      <section className="admin-panel" id="orders">
      <div className="panel-title"><h2>Orders</h2></div>
      <p>
        Mark paid only after matching the reference and amount in your bank
        statement. Cancelling releases stock.
      </p>
      {sales.length === 0 && <div className="admin-empty">No orders on this page.</div>}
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
          <form action={transition}>
            <input type="hidden" name="id" value={o.id} />
            {(o.status === "Pending Payment"
              ? ["Paid", "Cancelled"]
              : o.status === "Paid"
                ? ["Dispatched"]
                : o.status === "Dispatched"
                  ? ["Delivered"]
                  : []
            ).map((s) => (
              <button key={s} name="status" value={s}>
                Mark {s}
              </button>
            ))}
          </form>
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
      {[undefined, ...list].map((p) => (
        <details className="inventory-item" key={p?.id || 0}>
          <summary>
            {p ? p.name + " · " + p.stock + " available" : "＋ Add product"}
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
        </details>
      ))}
      </section>
      </div>
    </main>
  );
}
export const dynamic = "force-dynamic";
