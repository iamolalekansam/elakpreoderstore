"use client";
import { useState, useEffect } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { type Item, money, shippingNotice, preorderTerms, preorderTermsVersion } from "@/store";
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
  localStorage.removeItem("ref_regular");
  localStorage.removeItem("ref_preorder");
}
export function Add({ product, stock }: { product: Item; stock: number }) {
  const [message, set] = useState("");
  const preorder = product.availability === "Available for Pre-order";
  const available = preorder || (product.availability !== "Out of Stock" && stock > 0);
  const limit = preorder ? 99 : Math.min(stock,99);
  return (
    <>
      <button
        disabled={!available}
        onClick={() => {
          const items = read(),
            i = items.find((a) => a.id === product.id);
          if (i && i.quantity >= limit)
            return set("Quantity limit reached");
          if (i) {
            i.quantity++;
            i.price = product.price;
            i.availability = product.availability;
            i.arrivalMonths = product.arrivalMonths;
          } else items.push(product);
          write(items);
          set("Added · View cart");
        }}
      >
        {preorder ? "Pre-order Now" : available ? "Add to cart" : "Out of Stock"}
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
    else for (const group of ["regular","preorder"] as const) {
      if (localStorage.getItem("ref_"+group) === reference) {
        const remaining = read().filter(i => (i.availability === "Available for Pre-order" ? "preorder" : "regular") !== group);
        localStorage.setItem("cart",JSON.stringify(remaining));
        localStorage.removeItem("ref_"+group);
        localStorage.setItem("ref",crypto.randomUUID());
      }
    }
  }, [reference]);
  return null;
}
function Submit() {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending}>{pending ? "Reserving…" : "Place order"}</button>
  );
}
export default function Basket({ pay = false, customerName, group }: { pay?: boolean; customerName?: string; group?: "preorder" | "regular" }) {
  const [allItems, set] = useState<Item[] | null>(null);
  useEffect(() => {
    Promise.resolve().then(() => {
      const key = group ? "ref_"+group : "ref";
      if (!localStorage.getItem(key)) localStorage.setItem(key,crypto.randomUUID());
      set(read());
    });
  }, [group]);
  const items = group ? allItems?.filter(i=>(i.availability === "Available for Pre-order" ? "preorder" : "regular")===group) : allItems;
  if (!items) return <p>Loading cart…</p>;
  if (!items.length)
    return <Link href="/">Your cart is empty. Browse products →</Link>;
  const preorder = items.some(i => i.availability === "Available for Pre-order");
  const mixed = preorder && items.some(i => i.availability !== "Available for Pre-order");
  const months = Math.max(0, ...items.filter(i => i.availability === "Available for Pre-order").map(i => i.arrivalMonths ?? 3));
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
          <small>{i.availability === "Available for Pre-order" ? "Pre-order · Estimated "+(i.arrivalMonths ?? 3)+" months" : "Regular product"}</small>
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
      <p>{preorder ? preorderTerms(months) : shippingNotice}</p>
      {mixed && <p role="alert">Regular and pre-order products require separate orders. Check out one group now; the other remains in your cart.</p>}
      {mixed ? <div className="share-buttons">
        <Link className="button" href="/checkout?group=regular">Checkout regular products</Link>
        <Link className="button" href="/checkout?group=preorder">Checkout pre-orders</Link>
      </div> : pay ? (
        <form action={checkout}>
          <input type="hidden" name="group" value={group ?? ""}/>
          <input type="hidden" name="items" value={JSON.stringify(items)} />
          <input
            type="hidden"
            name="reference"
            value={localStorage.getItem(group ? "ref_"+group : "ref") || ""}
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
          {preorder && <>
            <input type="hidden" name="termsVersion" value={preorderTermsVersion}/>
            <input type="hidden" name="arrivalMonths" value={months}/>
            <label><input type="checkbox" name="preorderAgreement" value="yes" required/> I acknowledge: {preorderTerms(months)}</label>
          </>}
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
