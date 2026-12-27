import type { Pool } from "pg";
import type { Item } from "./store";
import { effectiveAvailability, preorderTerms, preorderTermsVersion } from "./store.ts";

const MAX_INT = 2147483647;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
type CartLine = Pick<Item, "id" | "quantity" | "price">;
function required(form: FormData, key: string, max: number) {
  const raw = form.get(key);
  if (typeof raw !== "string" || !raw.trim() || raw.trim().length > max)
    throw Error("Invalid order field");
  return raw.trim();
}
function cartLines(value: unknown): CartLine[] {
  if (!Array.isArray(value) || !value.length || value.length > 50)
    throw Error("Invalid cart");
  const lines: CartLine[] = [];
  for (const line of value) {
    if (!line || typeof line !== "object") throw Error("Invalid item");
    const { id, quantity, price } = line;
    if (
      !Number.isInteger(id) || id < 1 || id > MAX_INT ||
      !Number.isInteger(quantity) || quantity < 1 || quantity > 99 ||
      !Number.isInteger(price) || price < 1 || price > MAX_INT ||
      lines.some((i) => i.id === id)
    ) throw Error("Invalid item");
    lines.push({ id, quantity, price });
  }
  return lines.sort((a, b) => a.id - b.id);
}
export async function reserveOrder(pool: Pool, form: FormData, customerId: string | null = null): Promise<string> {
  const name = required(form, "name", 100);
  const phone = required(form, "phone", 20);
  const address = required(form, "address", 500);
  const reference = required(form, "reference", 36);
  if (!/^[\d +()-]{7,20}$/.test(phone) || phone.replace(/\D/g, "").length < 7 ||
    address.length < 5 || !UUID.test(reference)) throw Error("Invalid order");
  const cart = cartLines(JSON.parse(required(form, "items", 50000)));
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Serialize identical receipt references; the unique index is a second safeguard.
    await client.query("select pg_advisory_xact_lock(hashtextextended($1,0))", [reference]);
    const [existing] = (await client.query(
      "select customer_name,customer_phone,delivery_address,items,customer_id from orders where reference=$1",
      [reference],
    )).rows;
    if (existing) {
      const sameOrder = existing.customer_id === customerId && existing.customer_name === name &&
        existing.customer_phone === phone && existing.delivery_address === address &&
        JSON.stringify(cartLines(existing.items)) === JSON.stringify(cart);
      if (!sameOrder) throw Error("Order reference already used");
      await client.query("COMMIT");
      return reference;
    }
    const items: Item[] = [];
    let total = 0;
    let type: "regular" | "preorder" | undefined;
    let months = 0;
    for (const { id, quantity, price } of cart) {
      const [p] = (await client.query(
        "select name,price,stock,availability,arrival_months from products where id=$1 and archived_at is null for update", [id]
      )).rows;
      if (!p || price !== p.price) throw Error("Stock or price changed");
      const availability = effectiveAvailability(p.stock,p.availability);
      if (availability === "Out of Stock") throw Error("Product unavailable");
      const itemType = availability === "Available for Pre-order" ? "preorder" : "regular";
      if (type && type !== itemType) throw Error("Mixed cart: check out separately");
      type = itemType;
      if (itemType === "regular") {
        if (p.stock < quantity) throw Error("Stock changed");
        await client.query("update products set stock=stock-$1 where id=$2",[quantity,id]);
      } else {
        months = Math.max(months,p.arrival_months);
      }
      total += p.price * quantity;
      if (total > MAX_INT) throw Error("Order total too large");
      items.push({ id, name: p.name, price: p.price, quantity, availability, ...(itemType === "preorder" ? {arrivalMonths:p.arrival_months} : {}) });
    }
    const preorder = type === "preorder";
    if (preorder && (form.get("preorderAgreement") !== "yes" || form.get("termsVersion") !== preorderTermsVersion || Number(form.get("arrivalMonths")) !== months))
      throw Error("Pre-order agreement required or arrival estimate changed");
    if (!preorder && form.get("preorderAgreement") === "yes") throw Error("Availability changed");
    await client.query(
      "insert into orders(customer_name,customer_phone,delivery_address,items,total,reference,customer_id,order_type,status,arrival_months,terms_accepted_at,terms_version,terms_text) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,case when $8='preorder' then now() else null end,$11,$12)",
      [name, phone, address, JSON.stringify(items), total, reference, customerId, type, preorder ? "Pre-order placed" : "Pending Payment", preorder ? months : null, preorder ? preorderTermsVersion : null, preorder ? preorderTerms(months) : null],
    );
    await client.query("COMMIT");
    return reference;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
