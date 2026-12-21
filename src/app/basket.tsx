"use client";
import { useState, useEffect } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { type Item, money, shippingNotice } from "@/store";
import { checkout } from "@/actions";
function read(): Item[] {
  try {
    const data = JSON.parse(localStorage.getItem("cart") || "[]");
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}
function write(items: Item[]) {
  localStorage.setItem("cart", JSON.stringify(items));
  localStorage.setItem("ref", crypto.randomUUID());
}
export function Add({ product, stock }: { product: Item; stock: number }) {
  const [message, set] = useState("");
  return (
    <>
      <button
        disabled={!stock}
        onClick={() => {
          const items = read(),
            i = items.find((a) => a.id === product.id);
          if (i && i.quantity >= Math.min(stock, 99))
            return set("Quantity limit reached");
          if (i) {
            i.quantity++;
            i.price = product.price;
          } else items.push(product);
          write(items);
          set("Added · View cart");
        }}
      >
        {stock ? "Add to cart" : "Preorders closed"}
      </button>{" "}
      <Link aria-live="polite" href="/cart">
        {message}
      </Link>
    </>
  );
}
export function Clear({ reference }: { reference: string }) {
  useEffect(() => {
    if (localStorage.getItem("ref") === reference) write([]);
  }, [reference]);
  return null;
}
function Submit() {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending}>{pending ? "Reserving…" : "Place order"}</button>
  );
}
export default function Basket({ pay = false, customerName }: { pay?: boolean; customerName?: string }) {
  const [items, set] = useState<Item[] | null>(null);
  useEffect(() => {
    Promise.resolve().then(() => set(read()));
  }, []);
  if (!items) return <p>Loading cart…</p>;
  if (!items.length)
    return <Link href="/">Your cart is empty. Browse products →</Link>;
  function change(id: number, delta: number) {
    const next = read()
      .map((i) => (i.id === id ? { ...i, quantity: i.quantity + delta } : i))
      .filter((i) => i.quantity > 0);
    write(next);
    set(next);
  }
  return (
    <>
      {items.map((i) => (
        <article key={i.id}>
          <h2>{i.name}</h2>
          <p>
            {money(i.price)} × {i.quantity}
          </p>
          {!pay && (
            <>
              <button onClick={() => change(i.id, -1)}>−</button>{" "}
              <button
                disabled={i.quantity >= 99}
                onClick={() => change(i.id, 1)}
              >
                +
              </button>{" "}
              <button onClick={() => change(i.id, -i.quantity)}>Remove</button>
            </>
          )}
        </article>
      ))}
      <h2>
        Total {money(items.reduce((s, i) => s + i.quantity * i.price, 0))}
      </h2>
      <p>{shippingNotice}</p>
      {pay ? (
        <form action={checkout}>
          <input type="hidden" name="items" value={JSON.stringify(items)} />
          <input
            type="hidden"
            name="reference"
            value={localStorage.getItem("ref") || ""}
          />
          <label>
            Full name
            <input name="name" defaultValue={customerName} autoComplete="name" maxLength={100} required />
          </label>
          <label>
            Phone number
            <input
              name="phone"
              type="tel"
              autoComplete="tel"
              minLength={7}
              maxLength={20}
              required
            />
          </label>
          <label>
            Delivery address
            <textarea name="address" required minLength={5} maxLength={500} />
          </label>
          <p>
            Pay by bank transfer. Your reference and payment details will appear
            after you place the order.
          </p>
          <Submit />
        </form>
      ) : (
        <Link className="button" href="/checkout">
          Checkout →
        </Link>
      )}
    </>
  );
}
