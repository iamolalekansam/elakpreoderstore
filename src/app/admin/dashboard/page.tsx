import { logout, requireAdmin, saveProduct, transition } from "@/actions";
import { database } from "@/db";
import { orders, products } from "@/db/schema";
import { desc } from "drizzle-orm";
import { money, type Item } from "@/store";
export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; page?: string }>;
}) {
  await requireAdmin();
  const { error, page } = await searchParams;
  const n = Math.max(1, parseInt(page || "1") || 1);
  const db = database();
  const list = await db.select().from(products).orderBy(products.name);
  const sales = await db
    .select()
    .from(orders)
    .orderBy(desc(orders.id))
    .limit(25)
    .offset((n - 1) * 25);
  return (
    <main>
      <form action={logout}>
        <button>Sign out</button>
      </form>
      <h1>Orders</h1>
      <p>
        Mark paid only after matching the reference and amount in your bank
        statement. Cancelling releases stock.
      </p>
      {sales.map((o) => (
        <article key={o.id}>
          <b>
            {o.status} · {money(o.total)}
          </b>
          <p>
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
      {n > 1 && <a href={"?page=" + (n - 1)}>Newer orders </a>}
      {sales.length === 25 && <a href={"?page=" + (n + 1)}>Older orders</a>}
      <h1>Inventory</h1>
      {error && (
        <p role="alert">
          Refresh and check stock, price and image URL before retrying.
        </p>
      )}
      {[undefined, ...list].map((p) => (
        <details key={p?.id || 0}>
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
            <label>
              Image URL
              <input
                type="url"
                name="image"
                pattern="https://.+"
                defaultValue={p?.images?.[0]}
              />
            </label>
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
    </main>
  );
}
